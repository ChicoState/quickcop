alter table public.product_alerts add column enabled_since timestamptz;
update public.product_alerts set enabled_since = created_at;
alter table public.product_alerts alter column enabled_since set not null;
alter table public.product_alerts alter column enabled_since set default pg_catalog.clock_timestamp();

create function public.set_product_alert_enabled(p_user_id uuid, p_alert_id uuid, p_enabled boolean)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare item public.product_alerts; changed_at timestamptz;
begin
  if p_enabled is null then raise exception 'Invalid enabled state' using errcode = '22023'; end if;
  select * into item from public.product_alerts where id = p_alert_id and user_id = p_user_id;
  if not found then return false; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(item.product_id::text, 9578));
  select * into item from public.product_alerts where id = p_alert_id and user_id = p_user_id for update;
  if not found then return false; end if;
  if item.enabled = p_enabled then return true; end if;
  changed_at := pg_catalog.clock_timestamp();
  update public.product_alerts set enabled = p_enabled,
    enabled_since = case when p_enabled then changed_at else enabled_since end where id = item.id;
  if not p_enabled then
    update public.product_alert_deliveries d set status = 'expired'
      from public.product_alert_events e where e.id = d.event_id and e.alert_id = item.id and d.status = 'queued';
  elsif item.alert_type = 'restock' then
    delete from public.alert_restock_states where alert_id = item.id;
    insert into public.alert_restock_states (alert_id, store_id, stock_status, observed_at)
    select item.id, f.store_id, latest.stock_status, latest.observed_at
    from public.alert_store_offers f
    cross join lateral (select o.stock_status, o.observed_at from public.alert_observations o where o.offer_id = f.id order by o.observed_at desc, o.id desc limit 1) latest
    where f.product_id = item.product_id
      and (item.any_store or exists (select 1 from public.product_alert_stores s where s.alert_id = item.id and s.store_id = f.store_id))
      and not exists (select 1 from public.alert_store_blacklist b where b.user_id = item.user_id and b.store_id = f.store_id)
      and (select count(*) from public.alert_store_offers x where x.product_id = f.product_id and x.store_id = f.store_id) = 1
      and latest.stock_status in ('in_stock', 'out_of_stock')
      and latest.observed_at between changed_at - interval '15 minutes' and changed_at;
  end if;
  return true;
end;
$$;
revoke all on function public.set_product_alert_enabled(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.set_product_alert_enabled(uuid, uuid, boolean) to service_role;

create or replace function public.process_next_price_observation() returns boolean
language plpgsql security invoker set search_path = '' as $$
declare
  work record;
  item record;
  lowest bigint;
  watermark timestamptz;
begin
  if not pg_catalog.pg_try_advisory_xact_lock(172429161, 1) then return false; end if;
  select o.id, o.observed_at, o.received_at, f.product_id into work
    from public.alert_observation_outbox q
    join public.alert_observations o on o.id = q.observation_id
    join public.alert_store_offers f on f.id = o.offer_id
    where q.price_processed_at is null order by q.observation_id limit 1
    for update of q;
  if not found then return false; end if;

  select observed_at into watermark from public.alert_price_watermarks where product_id = work.product_id;
  if work.observed_at between work.received_at - interval '15 minutes' and work.received_at
     and (watermark is null or work.observed_at >= watermark) then
    insert into public.alert_price_watermarks (product_id, observed_at)
    values (work.product_id, work.observed_at)
    on conflict (product_id) do update set observed_at = excluded.observed_at;

    for item in select * from public.product_alerts a
      where a.product_id = work.product_id and a.alert_type = 'price_drop' and a.enabled
        and a.created_at < work.received_at and a.enabled_since < work.received_at
      for update
    loop
      select min(latest.price_minor) into lowest
      from public.alert_store_offers offer
      cross join lateral (
        select o.stock_status, o.price_minor, o.currency, o.observed_at
        from public.alert_observations o
        where o.offer_id = offer.id and o.id <= work.id and o.observed_at <= work.observed_at
        order by o.observed_at desc, o.id desc limit 1
      ) latest
      where offer.product_id = work.product_id and latest.stock_status = 'in_stock'
        and latest.currency = 'USD' and latest.price_minor > 0
        and latest.observed_at >= work.observed_at - interval '15 minutes'
        and not exists (select 1 from public.alert_store_blacklist b where b.user_id = item.user_id and b.store_id = offer.store_id);

      if lowest is null then continue; end if;
      if item.baseline_minor is null then
        update public.product_alerts set baseline_minor = lowest where id = item.id;
      elsif lowest::numeric * 100 > item.baseline_minor::numeric * (102 - item.threshold_percent) then
        update public.product_alerts set price_armed = true where id = item.id;
      elsif lowest::numeric * 100 <= item.baseline_minor::numeric * (100 - item.threshold_percent)
        and (item.price_armed or item.last_event_price_minor is null or lowest < item.last_event_price_minor) then
        insert into public.product_alert_events (alert_id, observation_id, kind, price_minor, baseline_minor)
          values (item.id, work.id, 'price_drop', lowest, item.baseline_minor);
        update public.product_alerts set price_armed = false, last_event_price_minor = lowest where id = item.id;
      end if;
    end loop;
  end if;
  update public.alert_observation_outbox set price_processed_at = now() where observation_id = work.id;
  return true;
end;
$$;


create or replace function public.process_next_restock_observation() returns boolean
language plpgsql security invoker set search_path = '' as $$
declare
  work record;
  item record;
  previous record;
begin
  if not pg_catalog.pg_try_advisory_xact_lock(172429161, 2) then return false; end if;
  select o.id, o.observed_at, o.received_at, o.stock_status, f.product_id, f.store_id into work
  from public.alert_observation_outbox q
  join public.alert_observations o on o.id = q.observation_id
  join public.alert_store_offers f on f.id = o.offer_id
  where q.restock_processed_at is null order by q.observation_id limit 1 for update of q;
  if not found then return false; end if;
  if work.stock_status <> 'unknown'
     and work.observed_at between work.received_at - interval '15 minutes' and work.received_at then
    for item in select * from public.product_alerts a
      where a.product_id = work.product_id and a.alert_type = 'restock' and a.enabled
        and a.created_at < work.received_at and a.enabled_since < work.received_at
        and (a.any_store or exists (select 1 from public.product_alert_stores s where s.alert_id = a.id and s.store_id = work.store_id))
        and not exists (select 1 from public.alert_store_blacklist b where b.user_id = a.user_id and b.store_id = work.store_id)
      for update
    loop
      select stock_status, observed_at into previous from public.alert_restock_states
        where alert_id = item.id and store_id = work.store_id;
      if previous.observed_at is not null and work.observed_at <= previous.observed_at then continue; end if;
      if previous.stock_status = 'out_of_stock' and work.stock_status = 'in_stock' then
        insert into public.product_alert_events (alert_id, observation_id, kind, store_id)
          values (item.id, work.id, 'restock', work.store_id);
      end if;
      insert into public.alert_restock_states (alert_id, store_id, stock_status, observed_at)
        values (item.id, work.store_id, work.stock_status, work.observed_at)
        on conflict (alert_id, store_id) do update set stock_status = excluded.stock_status, observed_at = excluded.observed_at;
    end loop;
  end if;
  update public.alert_observation_outbox set restock_processed_at = now() where observation_id = work.id;
  return true;
end;
$$;

