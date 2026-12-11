create table public.watched_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  source_url text not null check (octet_length(source_url) between 1 and 2048),
  name text not null check (char_length(name) between 1 and 500),
  store text not null check (char_length(store) between 1 and 253),
  current_price text not null check (char_length(current_price) between 1 and 64),
  target_price text not null check (char_length(target_price) between 1 and 32),
  alert_enabled boolean not null default true,
  image_url text check (octet_length(image_url) <= 2048),
  created_at timestamptz not null default now(),
  unique (user_id, source_url)
);

create index watched_items_user_id_id_idx on public.watched_items (user_id, id);

alter table public.watched_items enable row level security;
revoke all on public.watched_items from anon, authenticated;
grant select, insert, update, delete on public.watched_items to authenticated;

create policy "users can manage their own watched items"
on public.watched_items
for all
to authenticated
using (
  user_id = (select auth.uid())
  and coalesce((select auth.jwt()) ->> 'is_anonymous', 'false') = 'false'
)
with check (
  user_id = (select auth.uid())
  and coalesce((select auth.jwt()) ->> 'is_anonymous', 'false') = 'false'
);
