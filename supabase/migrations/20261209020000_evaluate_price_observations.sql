-- Price processing has its own checkpoint so later restock processing will not
-- lose observations already consumed for price alerts.
alter table public.alert_observation_outbox add column price_processed_at timestamptz;
create index alert_observation_price_pending_idx on public.alert_observation_outbox (observation_id) where price_processed_at is null;

create table public.product_alert_events (
  id bigint generated always as identity primary key,
  alert_id uuid not null references public.product_alerts(id) on delete cascade,
  observation_id bigint not null references public.alert_observations(id) on delete cascade,
  kind text not null check (kind = 'price_drop'),
  price_minor bigint not null check (price_minor > 0),
  baseline_minor bigint not null check (baseline_minor > 0),
  created_at timestamptz not null default now(),
  unique (alert_id, observation_id, kind)
);
create table public.alert_price_watermarks (
  product_id uuid primary key references public.products(id) on delete cascade,
  observed_at timestamptz not null
);
alter table public.product_alert_events enable row level security;
alter table public.alert_price_watermarks enable row level security;
revoke all on public.product_alert_events, public.alert_price_watermarks from public, anon, authenticated, service_role;
grant select, insert on public.product_alert_events to service_role;
grant usage, select on sequence public.product_alert_events_id_seq to service_role;
grant select, insert, update on public.alert_price_watermarks to service_role;

-- One transaction processes one observation globally, so alert state and its
-- event are committed together. Calls made concurrently simply return false.
create function public.process_next_price_observation() returns boolean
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
        and a.created_at < work.received_at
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
revoke all on function public.process_next_price_observation() from public, anon, authenticated;
grant execute on function public.process_next_price_observation() to service_role;
