alter table public.alert_observation_outbox add column restock_processed_at timestamptz;
create index alert_observation_restock_pending_idx on public.alert_observation_outbox(observation_id) where restock_processed_at is null;
alter table public.product_alert_events drop constraint product_alert_events_kind_check;
alter table public.product_alert_events alter column price_minor drop not null;
alter table public.product_alert_events alter column baseline_minor drop not null;
alter table public.product_alert_events add column store_id uuid references public.alert_stores(id) on delete cascade;
alter table public.product_alert_events add constraint product_alert_event_type_check check (
  (kind = 'price_drop' and price_minor is not null and baseline_minor is not null and store_id is null)
  or (kind = 'restock' and price_minor is null and baseline_minor is null and store_id is not null)
);

create table public.alert_restock_states (
  alert_id uuid not null references public.product_alerts(id) on delete cascade,
  store_id uuid not null references public.alert_stores(id) on delete cascade,
  stock_status text not null check (stock_status in ('in_stock', 'out_of_stock')),
  observed_at timestamptz not null,
  primary key (alert_id, store_id)
);
alter table public.alert_restock_states enable row level security;
revoke all on public.alert_restock_states from public, anon, authenticated, service_role;
grant select, insert, update on public.alert_restock_states to service_role;

create function public.process_next_restock_observation() returns boolean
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
        and a.created_at < work.received_at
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
revoke all on function public.process_next_restock_observation() from public, anon, authenticated;
grant execute on function public.process_next_restock_observation() to service_role;
