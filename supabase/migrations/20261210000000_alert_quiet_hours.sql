create function public.is_valid_alert_timezone(value text) returns boolean
language sql stable security invoker set search_path = '' as $$
  select exists (select 1 from pg_catalog.pg_timezone_names where name = value);
$$;
revoke all on function public.is_valid_alert_timezone(text) from public, anon, authenticated;
grant execute on function public.is_valid_alert_timezone(text) to service_role;

create table public.alert_quiet_hours (
  user_id uuid primary key references auth.users(id) on delete cascade,
  time_zone text not null check (public.is_valid_alert_timezone(time_zone)),
  push_start_minute smallint, push_end_minute smallint,
  email_start_minute smallint, email_end_minute smallint,
  sms_start_minute smallint, sms_end_minute smallint,
  check ((push_start_minute is null and push_end_minute is null) or (push_start_minute is not null and push_end_minute is not null and push_start_minute between 0 and 1439 and push_end_minute between 0 and 1439 and push_start_minute <> push_end_minute)),
  check ((email_start_minute is null and email_end_minute is null) or (email_start_minute is not null and email_end_minute is not null and email_start_minute between 0 and 1439 and email_end_minute between 0 and 1439 and email_start_minute <> email_end_minute)),
  check ((sms_start_minute is null and sms_end_minute is null) or (sms_start_minute is not null and sms_end_minute is not null and sms_start_minute between 0 and 1439 and sms_end_minute between 0 and 1439 and sms_start_minute <> sms_end_minute))
);
alter table public.alert_quiet_hours enable row level security;
revoke all on public.alert_quiet_hours from public, anon, authenticated, service_role;
grant select on public.alert_quiet_hours to authenticated;
grant select, insert, update, delete on public.alert_quiet_hours to service_role;
create policy "users read own alert quiet hours" on public.alert_quiet_hours
  for select to authenticated using ((select auth.uid()) = user_id);
