alter table public.notification_preferences
  add column revision uuid not null default gen_random_uuid();

create function public.refresh_notification_preferences_revision()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.revision := pg_catalog.gen_random_uuid();
  return new;
end;
$$;

create trigger notification_preferences_revision
before update on public.notification_preferences
for each row execute function public.refresh_notification_preferences_revision();
