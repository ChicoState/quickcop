create table public.product_watches (
  user_id uuid not null references auth.users(id) on delete cascade,
  product_slug text not null references public.products(slug) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, product_slug)
);
create index product_watches_product_idx on public.product_watches (product_slug);

alter table public.product_watches enable row level security;
create policy "users read their own product watches"
  on public.product_watches for select to authenticated using (auth.uid() = user_id);
revoke all on public.product_watches from anon, authenticated;
grant select on public.product_watches to authenticated;
grant select, insert, delete on public.product_watches to service_role;

create table public.product_stock_checks (
  product_slug text primary key references public.products(slug) on delete cascade,
  available boolean,
  last_known_available boolean,
  price text not null default '',
  image_url text,
  checked_at timestamptz,
  next_check_at timestamptz not null,
  claim_id uuid
);
alter table public.product_stock_checks enable row level security;
revoke all on public.product_stock_checks from anon, authenticated;
grant select, insert, update on public.product_stock_checks to service_role;

create function public.claim_watched_product_checks()
returns table (slug text, name text, store text, shopify_url text, claim_id uuid)
language sql
set search_path = ''
as $$
  with due as (
    select p.slug
    from public.products p
    left join public.product_stock_checks s on s.product_slug = p.slug
    where (s.next_check_at is null or s.next_check_at <= now())
      and exists (
        select 1 from public.product_watches w where w.product_slug = p.slug
      )
    order by s.next_check_at nulls first, p.slug
    limit 50
  ), claimed as (
    insert into public.product_stock_checks as s (product_slug, next_check_at, claim_id)
      select due.slug, now() + interval '10 seconds', gen_random_uuid()
      from due
      order by due.slug
    on conflict (product_slug) do update
      set next_check_at = excluded.next_check_at, claim_id = excluded.claim_id
      where s.next_check_at <= now()
    returning s.product_slug, s.claim_id
  )
  select p.slug, p.name, p.store, p.shopify_url, claimed.claim_id
  from claimed
  join public.products p on p.slug = claimed.product_slug;
$$;

create function public.complete_watched_product_check(
  p_slug text,
  p_claim uuid,
  p_available boolean,
  p_price text,
  p_image_url text
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  was_available boolean;
begin
  select last_known_available into was_available
  from public.product_stock_checks
  where product_slug = p_slug and claim_id = p_claim
  for update;
  if not found then
    return;
  end if;

  update public.product_stock_checks
  set available = p_available,
      last_known_available = coalesce(p_available, last_known_available),
      price = coalesce(nullif(p_price, ''), price),
      image_url = coalesce(p_image_url, image_url),
      checked_at = now(),
      claim_id = null
  where product_slug = p_slug;

  if was_available is false and p_available is true then
    insert into public.notifications
      (user_id, kind, name, retailer, previous_price, current_price, target_price)
    select w.user_id, 'restock', p.name, p.store, '', p_price, ''
    from public.product_watches w
    join public.products p on p.slug = w.product_slug
    where w.product_slug = p_slug;
  end if;
end;
$$;

revoke all on function public.claim_watched_product_checks() from public, anon, authenticated;
revoke all on function public.complete_watched_product_check(text, uuid, boolean, text, text) from public, anon, authenticated;
grant execute on function public.claim_watched_product_checks() to service_role;
grant execute on function public.complete_watched_product_check(text, uuid, boolean, text, text) to service_role;
