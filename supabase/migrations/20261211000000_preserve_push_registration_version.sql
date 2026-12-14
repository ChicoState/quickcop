create or replace function public.refresh_push_registration_version() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (new.user_id, new.device_id, new.expo_token, new.enabled)
      is distinct from (old.user_id, old.device_id, old.expo_token, old.enabled) then
    new.registration_version := pg_catalog.gen_random_uuid();
  else
    new.registration_version := old.registration_version;
  end if;
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;
