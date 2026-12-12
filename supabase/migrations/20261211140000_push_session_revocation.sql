-- A tombstone makes revocation win over a delayed registration from the same
-- authenticated session, including when its HTTP request arrives after logout.
alter table public.alert_push_devices add column session_id uuid;
create table public.alert_push_revoked_sessions (
  user_id uuid not null references auth.users(id) on delete cascade,
  device_id uuid not null,
  session_id uuid not null,
  revoked_at timestamptz not null default now(),
  primary key (user_id, device_id, session_id)
);
alter table public.alert_push_revoked_sessions enable row level security;
revoke all on public.alert_push_revoked_sessions from public, anon, authenticated, service_role;
grant select, insert on public.alert_push_revoked_sessions to service_role;

create or replace function public.refresh_push_registration_version() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (new.user_id, new.device_id, new.expo_token, new.enabled, new.session_id)
      is distinct from (old.user_id, old.device_id, old.expo_token, old.enabled, old.session_id) then
    new.registration_version := pg_catalog.gen_random_uuid();
  else
    new.registration_version := old.registration_version;
  end if;
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

create function public.register_alert_push_device(p_user uuid, p_device uuid, p_session uuid, p_token text)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  if p_user is null or p_device is null or p_session is null or p_token is null then raise exception 'Invalid registration' using errcode = '22023'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user::text || ':' || p_device::text, 9771));
  if exists (select 1 from public.alert_push_revoked_sessions where user_id = p_user and device_id = p_device and session_id = p_session) then return false; end if;
  insert into public.alert_push_devices (user_id, device_id, session_id, expo_token, enabled)
    values (p_user, p_device, p_session, p_token, true)
    on conflict (user_id, device_id) do update set session_id = excluded.session_id, expo_token = excluded.expo_token, enabled = true;
  return true;
end;
$$;
create function public.revoke_alert_push_device(p_user uuid, p_device uuid, p_session uuid)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  if p_user is null or p_device is null or p_session is null then raise exception 'Invalid revocation' using errcode = '22023'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user::text || ':' || p_device::text, 9771));
  insert into public.alert_push_revoked_sessions(user_id, device_id, session_id) values (p_user, p_device, p_session) on conflict do nothing;
  delete from public.alert_push_devices where user_id = p_user and device_id = p_device and session_id = p_session;
  return true;
end;
$$;
revoke all on function public.register_alert_push_device(uuid, uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.revoke_alert_push_device(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.register_alert_push_device(uuid, uuid, uuid, text) to service_role;
grant execute on function public.revoke_alert_push_device(uuid, uuid, uuid) to service_role;
