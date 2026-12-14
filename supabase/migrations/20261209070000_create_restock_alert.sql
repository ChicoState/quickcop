-- Serialize observations and restock creation for the same product, so the
-- initial stock snapshot cannot race with an observation being inserted.
create function public.lock_observation_product() returns trigger
language plpgsql security definer set search_path = '' as $$
declare product_id uuid;
begin
  select f.product_id into product_id from public.alert_store_offers f where f.id = new.offer_id;
  if product_id is not null then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(product_id::text, 9578));
  end if;
  new.received_at := pg_catalog.clock_timestamp();
  return new;
end;
$$;
revoke all on function public.lock_observation_product() from public, anon, authenticated;
create trigger lock_observation_product before insert on public.alert_observations
for each row execute function public.lock_observation_product();

create function public.create_restock_alert(
  p_user_id uuid, p_product_id uuid, p_store_ids uuid[], p_channels text[], p_confirm_in_stock boolean
) returns public.product_alerts
language plpgsql security invoker set search_path = '' as $$
declare
  new_alert public.product_alerts;
  in_stock boolean;
begin
  if p_confirm_in_stock is null then raise exception 'Invalid confirmation' using errcode = '22023'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_product_id::text, 9578));
  if p_store_ids is not null then
    if cardinality(p_store_ids) < 1 or cardinality(p_store_ids) > 100
       or array_position(p_store_ids, null) is not null
       or (select count(distinct x) from unnest(p_store_ids) x) <> cardinality(p_store_ids)
       or exists (
         select 1 from unnest(p_store_ids) selected(store_id)
         where not exists (select 1 from public.alert_store_offers f where f.product_id = p_product_id and f.store_id = selected.store_id)
            or exists (select 1 from public.alert_store_blacklist b where b.user_id = p_user_id and b.store_id = selected.store_id)
       ) then
      raise exception 'Invalid selected stores' using errcode = '22023';
    end if;
  end if;
  -- Several offers for one product/store are ambiguous until an exact variant
  -- mapping is established. Refuse rather than silently combine variants.
  if exists (select 1 from public.alert_store_offers f where f.product_id = p_product_id
    and (p_store_ids is null or f.store_id = any(p_store_ids))
    and not exists (select 1 from public.alert_store_blacklist b where b.user_id = p_user_id and b.store_id = f.store_id)
    group by f.store_id having count(*) > 1) then
    raise exception 'Ambiguous product store mapping' using errcode = '22023';
  end if;
  select exists (
    select 1 from public.alert_store_offers f
    cross join lateral (select stock_status, observed_at from public.alert_observations o where o.offer_id = f.id order by observed_at desc, id desc limit 1) latest
    where f.product_id = p_product_id and (p_store_ids is null or f.store_id = any(p_store_ids))
      and not exists (select 1 from public.alert_store_blacklist b where b.user_id = p_user_id and b.store_id = f.store_id)
      and latest.stock_status = 'in_stock'
      and latest.observed_at between pg_catalog.clock_timestamp() - interval '15 minutes' and pg_catalog.clock_timestamp()
  ) into in_stock;
  if in_stock and not p_confirm_in_stock then
    raise exception 'Confirmation required for currently in-stock product' using errcode = 'P0001';
  end if;
  insert into public.product_alerts (user_id, product_id, alert_type, any_store, channels, created_at)
    values (p_user_id, p_product_id, 'restock', p_store_ids is null, p_channels, pg_catalog.clock_timestamp()) returning * into new_alert;
  if p_store_ids is not null then
    insert into public.product_alert_stores (alert_id, store_id) select new_alert.id, x from unnest(p_store_ids) x;
  end if;
  insert into public.alert_restock_states (alert_id, store_id, stock_status, observed_at)
    select new_alert.id, f.store_id, latest.stock_status, latest.observed_at
    from public.alert_store_offers f
    cross join lateral (select stock_status, observed_at from public.alert_observations o where o.offer_id = f.id order by observed_at desc, id desc limit 1) latest
    where f.product_id = p_product_id and (p_store_ids is null or f.store_id = any(p_store_ids))
      and not exists (select 1 from public.alert_store_blacklist b where b.user_id = p_user_id and b.store_id = f.store_id)
      and latest.stock_status in ('in_stock', 'out_of_stock')
      and latest.observed_at between pg_catalog.clock_timestamp() - interval '15 minutes' and pg_catalog.clock_timestamp();
  return new_alert;
end;
$$;
revoke all on function public.create_restock_alert(uuid, uuid, uuid[], text[], boolean) from public, anon, authenticated;
grant execute on function public.create_restock_alert(uuid, uuid, uuid[], text[], boolean) to service_role;
