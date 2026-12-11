-- Channel-level work is private to the server; a future dispatcher must
-- recheck destination verification, consent, quiet hours, and current state.
create table public.product_alert_deliveries (
  id bigint generated always as identity primary key,
  event_id bigint not null references public.product_alert_events(id) on delete cascade,
  channel text not null check (channel in ('push', 'email', 'sms')),
  status text not null default 'queued' check (status in ('queued', 'attempting', 'accepted', 'delivered', 'failed', 'suppressed', 'expired')),
  attempt_count integer not null default 0 check (attempt_count >= 0),
  next_attempt_at timestamptz not null default now(),
  lease_until timestamptz,
  provider_message_id text,
  last_error_code text,
  created_at timestamptz not null default now(),
  unique (event_id, channel)
);
create index product_alert_deliveries_due_idx on public.product_alert_deliveries(next_attempt_at, id)
  where status = 'queued';
alter table public.product_alert_deliveries enable row level security;
revoke all on public.product_alert_deliveries from public, anon, authenticated, service_role;
grant select, update on public.product_alert_deliveries to service_role;

create function public.enqueue_product_alert_deliveries() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.product_alert_deliveries (event_id, channel)
  select new.id, selected.channel
  from public.product_alerts a
  cross join lateral (select distinct unnest(a.channels) as channel) selected
  where a.id = new.alert_id;
  return new;
end;
$$;
revoke all on function public.enqueue_product_alert_deliveries() from public, anon, authenticated;
create trigger enqueue_product_alert_deliveries after insert on public.product_alert_events
for each row execute function public.enqueue_product_alert_deliveries();
