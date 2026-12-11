-- A random version is distinct even when two registrations occur in the same
-- clock tick. Workers must compare it before sending or invalidating a token.
alter table public.alert_push_devices add column registration_version uuid not null default gen_random_uuid();
create function public.refresh_push_registration_version() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.registration_version := pg_catalog.gen_random_uuid();
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;
revoke all on function public.refresh_push_registration_version() from public, anon, authenticated;
create trigger refresh_push_registration_version before update on public.alert_push_devices
for each row execute function public.refresh_push_registration_version();

alter table public.product_alert_push_deliveries add column registration_version uuid;
update public.product_alert_push_deliveries p set registration_version = coalesce(d.registration_version, pg_catalog.gen_random_uuid())
from (select p2.id, d2.registration_version from public.product_alert_push_deliveries p2 left join public.alert_push_devices d2 on d2.id = p2.device_id) d
where p.id = d.id;
alter table public.product_alert_push_deliveries alter column registration_version set not null;

create or replace function public.prepare_product_alert_push_deliveries(p_id bigint, p_lease_token uuid)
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
  insert into public.product_alert_push_deliveries (delivery_id, device_id, device_registered_at, registration_version)
    select p_id, id, updated_at, registration_version from public.alert_push_devices
    where user_id = owner_id and enabled;
  get diagnostics inserted = row_count;
  update public.product_alert_deliveries set push_destinations_prepared = true where id = p_id;
  return inserted;
end;
$$;
