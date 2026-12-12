-- Server-only lookup; the API supplies the authenticated user id.
create function public.eligible_alert_stores(p_user_id uuid, p_product_id uuid)
returns table(id uuid, name text)
language sql stable security invoker set search_path = '' as $$
  select distinct s.id, s.name
  from public.alert_stores s
  join public.alert_store_offers f on f.store_id = s.id
  where f.product_id = p_product_id
    and f.source_url is not null
    and not exists (select 1 from public.alert_store_blacklist b where b.user_id = p_user_id and b.store_id = s.id)
  order by s.name, s.id limit 100;
$$;
revoke all on function public.eligible_alert_stores(uuid, uuid) from public, anon, authenticated;
grant execute on function public.eligible_alert_stores(uuid, uuid) to service_role;
