-- The channel delivery remains the event-level record; each push device has
-- an independent outcome. The device version fences token refreshes.
alter table public.product_alert_deliveries
  add column push_destinations_prepared boolean not null default false;

create table public.product_alert_push_deliveries (
  id bigint generated always as identity primary key,
  delivery_id bigint not null references public.product_alert_deliveries(id) on delete cascade,
  device_id uuid references public.alert_push_devices(id) on delete set null,
  device_registered_at timestamptz not null,
  status text not null default 'queued' check (status in ('queued', 'attempting', 'accepted', 'failed', 'suppressed', 'expired')),
  provider_message_id text,
  last_error_code text,
  created_at timestamptz not null default now(),
  unique (delivery_id, device_id)
);
alter table public.product_alert_push_deliveries enable row level security;
revoke all on public.product_alert_push_deliveries from public, anon, authenticated, service_role;
grant select, insert, update on public.product_alert_push_deliveries to service_role;
grant usage, select on sequence public.product_alert_push_deliveries_id_seq to service_role;

-- Snapshot once under a current parent lease. A newly registered device must
-- not be sent historical events when a parent is retried.
create function public.prepare_product_alert_push_deliveries(p_id bigint, p_lease_token uuid)
returns integer language plpgsql security invoker set search_path = '' as $$
declare owner_id uuid; prepared boolean; inserted integer;
begin
  select a.user_id, d.push_destinations_prepared into owner_id, prepared
  from public.product_alert_deliveries d
  join public.product_alert_events e on e.id = d.event_id
  join public.product_alerts a on a.id = e.alert_id
  where d.id = p_id and d.channel = 'push' and d.status = 'attempting'
    and d.lease_token = p_lease_token and d.lease_until > now()
  for update of d;
  if not found then return -1; end if;
  if prepared then return 0; end if;
  insert into public.product_alert_push_deliveries (delivery_id, device_id, device_registered_at)
    select p_id, id, updated_at from public.alert_push_devices
    where user_id = owner_id and enabled;
  get diagnostics inserted = row_count;
  update public.product_alert_deliveries set push_destinations_prepared = true where id = p_id;
  return inserted;
end;
$$;
revoke all on function public.prepare_product_alert_push_deliveries(bigint, uuid) from public, anon, authenticated;
grant execute on function public.prepare_product_alert_push_deliveries(bigint, uuid) to service_role;
