-- Reconcile hosted public.profiles with repository schema.
-- Additive only: no columns dropped, no data deleted.

alter table public.profiles
  add column if not exists display_name text,
  add column if not exists updated_at timestamptz not null default now();

-- Legacy hosted schemas may still contain an email column, but fresh local
-- databases keep email in Supabase Auth and do not have this column.
do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'profiles'
      and column_name = 'email'
  ) then
    alter table public.profiles
      alter column email drop not null;
  end if;
end
$$;
