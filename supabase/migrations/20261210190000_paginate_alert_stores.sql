-- Stable keyset pages; one additional row tells the API whether more exist.
create function public.list_alert_stores_page(p_user_id uuid, p_after uuid)
returns table(id uuid, name text, excluded boolean)
language sql stable security invoker set search_path = '' as $$
  select s.id, s.name, exists (select 1 from public.alert_store_blacklist b where b.user_id = p_user_id and b.store_id = s.id)
  from public.alert_stores s
  where (p_after is null or s.id > p_after)
    and (exists (select 1 from public.alert_store_offers f where f.store_id = s.id and f.source_url is not null)
      or exists (select 1 from public.alert_store_blacklist b where b.user_id = p_user_id and b.store_id = s.id))
  order by s.id limit 101;
$$;
revoke all on function public.list_alert_stores_page(uuid, uuid) from public, anon, authenticated;
grant execute on function public.list_alert_stores_page(uuid, uuid) to service_role;
