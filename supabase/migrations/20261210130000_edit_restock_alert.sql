create function public.update_restock_alert(p_user_id uuid, p_alert_id uuid, p_store_ids uuid[], p_channels text[])
returns boolean language plpgsql security invoker set search_path = '' as $$
declare item public.product_alerts; changed_at timestamptz;
begin
  if p_channels is null or cardinality(p_channels) not between 1 and 3 or array_position(p_channels, null) is not null
    or not p_channels <@ array['push', 'email', 'sms']::text[]
    or (select count(distinct x) from unnest(p_channels) x) <> cardinality(p_channels)
    or (p_store_ids is not null and (cardinality(p_store_ids) not between 1 and 100
      or array_position(p_store_ids, null) is not null
      or (select count(distinct x) from unnest(p_store_ids) x) <> cardinality(p_store_ids))) then
    raise exception 'Invalid restock alert settings' using errcode = '22023';
  end if;
  select * into item from public.product_alerts where id = p_alert_id and user_id = p_user_id and alert_type = 'restock';
  if not found then return false; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(item.product_id::text, 9578));
  select * into item from public.product_alerts where id = p_alert_id and user_id = p_user_id and alert_type = 'restock' for update;
  if not found then return false; end if;
  if p_store_ids is not null and exists (select 1 from unnest(p_store_ids) selected(store_id)
    where not exists (select 1 from public.alert_store_offers f where f.product_id = item.product_id and f.store_id = selected.store_id)
       or exists (select 1 from public.alert_store_blacklist b where b.user_id = item.user_id and b.store_id = selected.store_id)) then
    raise exception 'Invalid restock alert settings' using errcode = '22023';
  end if;
  if exists (select 1 from public.alert_store_offers f where f.product_id = item.product_id
      and (p_store_ids is null or f.store_id = any(p_store_ids))
      and not exists (select 1 from public.alert_store_blacklist b where b.user_id = item.user_id and b.store_id = f.store_id)
      group by f.store_id having count(*) > 1) then
    raise exception 'Invalid restock alert settings' using errcode = '22023';
  end if;
  changed_at := pg_catalog.clock_timestamp();
  update public.product_alerts set channels = p_channels, any_store = p_store_ids is null, enabled_since = changed_at where id = item.id;
  delete from public.product_alert_stores where alert_id = item.id;
  if p_store_ids is not null then insert into public.product_alert_stores (alert_id, store_id) select item.id, x from unnest(p_store_ids) x; end if;
  delete from public.alert_restock_states where alert_id = item.id;
  insert into public.alert_restock_states (alert_id, store_id, stock_status, observed_at)
  select item.id, f.store_id, latest.stock_status, latest.observed_at
  from public.alert_store_offers f
  cross join lateral (select o.stock_status, o.observed_at from public.alert_observations o where o.offer_id = f.id order by o.observed_at desc, o.id desc limit 1) latest
  where f.product_id = item.product_id and (p_store_ids is null or f.store_id = any(p_store_ids))
    and not exists (select 1 from public.alert_store_blacklist b where b.user_id = item.user_id and b.store_id = f.store_id)
    and latest.stock_status in ('in_stock', 'out_of_stock') and latest.observed_at between changed_at - interval '15 minutes' and changed_at;
  update public.product_alert_deliveries d set status = 'expired' from public.product_alert_events e where e.id = d.event_id and e.alert_id = item.id and d.status = 'queued';
  return true;
end;
$$;
revoke all on function public.update_restock_alert(uuid, uuid, uuid[], text[]) from public, anon, authenticated;
grant execute on function public.update_restock_alert(uuid, uuid, uuid[], text[]) to service_role;
