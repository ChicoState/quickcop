-- Separate alert definitions from the existing notification screen records.
create table public.product_alerts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  alert_type text not null check (alert_type in ('price_drop', 'restock')),
  enabled boolean not null default true,
  threshold_percent smallint,
  baseline_minor bigint,
  last_event_price_minor bigint,
  price_armed boolean not null default true,
  any_store boolean not null default true,
  channels text[] not null check (cardinality(channels) > 0 and channels <@ array['push', 'email', 'sms']::text[] and array_position(channels, null) is null),
  created_at timestamptz not null default now(),
  check ((alert_type = 'price_drop' and threshold_percent is not null and threshold_percent between 1 and 100 and any_store)
    or (alert_type = 'restock' and threshold_percent is null and baseline_minor is null and last_event_price_minor is null)),
  check (baseline_minor is null or baseline_minor > 0),
  check (last_event_price_minor is null or last_event_price_minor > 0)
);
create index product_alerts_owner_idx on public.product_alerts(user_id, created_at desc);
create index product_alerts_product_idx on public.product_alerts(product_id) where enabled;

create table public.product_alert_stores (
  alert_id uuid not null references public.product_alerts(id) on delete cascade,
  store_id uuid not null references public.alert_stores(id) on delete cascade,
  primary key (alert_id, store_id)
);
create index product_alert_stores_store_idx on public.product_alert_stores(store_id);

-- Durable work item is written in the same transaction as every new observation.
-- Processing, claim leases, and notification delivery are implemented separately.
create table public.alert_observation_outbox (
  observation_id bigint primary key references public.alert_observations(id) on delete cascade,
  created_at timestamptz not null default now(),
  processed_at timestamptz
);
create index alert_observation_outbox_pending_idx on public.alert_observation_outbox(observation_id) where processed_at is null;

create function public.enqueue_alert_observation() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.alert_observation_outbox (observation_id) values (new.id);
  return new;
end;
$$;
revoke all on function public.enqueue_alert_observation() from public, anon, authenticated;
create trigger enqueue_alert_observation
after insert on public.alert_observations
for each row execute function public.enqueue_alert_observation();

alter table public.product_alerts enable row level security;
alter table public.product_alert_stores enable row level security;
alter table public.alert_observation_outbox enable row level security;
revoke all on public.product_alerts, public.product_alert_stores, public.alert_observation_outbox
  from public, anon, authenticated, service_role;
grant select on public.product_alerts, public.product_alert_stores to authenticated;
grant select, insert, update, delete on public.product_alerts, public.product_alert_stores to service_role;
grant select, update on public.alert_observation_outbox to service_role;
create policy "users read own product alerts" on public.product_alerts
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "users read own alert stores" on public.product_alert_stores
  for select to authenticated using (exists (
    select 1 from public.product_alerts a where a.id = alert_id and a.user_id = (select auth.uid())
  ));
