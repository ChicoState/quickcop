-- Add an explicit product/store relationship without changing the legacy catalog.
create table public.alert_stores (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(trim(name)) > 0)
);

-- Each offer refers to one exact catalog product variant at one store. A source
-- variant identifier must be selected explicitly; never infer matching by name.
create table public.alert_store_offers (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  store_id uuid not null references public.alert_stores(id) on delete restrict,
  source_variant_id text not null check (length(trim(source_variant_id)) > 0),
  unique (product_id, store_id, source_variant_id)
);
create index alert_store_offers_store_idx on public.alert_store_offers(store_id);

-- Immutable source events are server-only. Unknown stock is not a restock.
create table public.alert_observations (
  id bigint generated always as identity primary key,
  offer_id uuid not null references public.alert_store_offers(id) on delete cascade,
  source_event_id text not null check (length(trim(source_event_id)) > 0),
  observed_at timestamptz not null,
  received_at timestamptz not null default now(),
  stock_status text not null check (stock_status in ('unknown', 'in_stock', 'out_of_stock')),
  price_minor bigint check (price_minor > 0),
  currency text check (currency = 'USD'),
  check ((price_minor is null) = (currency is null)),
  unique (offer_id, source_event_id)
);
create index alert_observations_offer_time_idx
  on public.alert_observations (offer_id, observed_at desc, id desc);

create table public.alert_store_blacklist (
  user_id uuid not null references auth.users(id) on delete cascade,
  store_id uuid not null references public.alert_stores(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, store_id)
);
create index alert_store_blacklist_store_idx on public.alert_store_blacklist(store_id);

alter table public.alert_stores enable row level security;
alter table public.alert_store_offers enable row level security;
alter table public.alert_observations enable row level security;
alter table public.alert_store_blacklist enable row level security;

-- Private application tables are accessed through the authenticated API.
-- RLS still isolates rows if the API later uses user-scoped credentials.
revoke all on public.alert_stores, public.alert_store_offers,
  public.alert_observations, public.alert_store_blacklist from anon, authenticated, service_role;
grant select, insert, update, delete on public.alert_stores, public.alert_store_offers,
  public.alert_store_blacklist to service_role;
grant select, insert on public.alert_observations to service_role;
grant usage, select on sequence public.alert_observations_id_seq to service_role;
grant select on public.alert_store_blacklist to authenticated;
create policy "users read their own store blacklist"
  on public.alert_store_blacklist for select to authenticated
  using ((select auth.uid()) = user_id);
