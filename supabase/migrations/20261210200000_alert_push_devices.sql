-- Push destinations are server-managed; clients must go through an authenticated API.
-- Account reassignment requires a separate controlled operation and is not automatic.
create table public.alert_push_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  device_id uuid not null,
  expo_token text not null unique check (
    expo_token ~ '^(ExpoPushToken|ExponentPushToken)\[[A-Za-z0-9_-]{1,255}[A-Za-z0-9_-]?\]$'
  ),
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, device_id)
);

alter table public.alert_push_devices enable row level security;
revoke all on public.alert_push_devices from public, anon, authenticated, service_role;
grant select, insert, update, delete on public.alert_push_devices to service_role;
