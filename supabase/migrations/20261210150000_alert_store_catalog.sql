-- Internal only: API passes the authenticated user. Include existing exclusions
-- even when a store no longer has an active offer, so they can be reviewed.
create function public.list_alert_stores(p_user_id uuid)
returns table(id uuid, name text, excluded boolean)
language sql stable security invoker set search_path = '' as $$
  select s.id, s.name, exists (select 1 from public.alert_store_blacklist b where b.user_id = p_user_id and b.store_id = s.id)
  from public.alert_stores s
  where exists (select 1 from public.alert_store_offers f where f.store_id = s.id and f.source_url is not null)
     or exists (select 1 from public.alert_store_blacklist b where b.user_id = p_user_id and b.store_id = s.id)
  order by s.name, s.id limit 100;
$$;
revoke all on function public.list_alert_stores(uuid) from public, anon, authenticated;
grant execute on function public.list_alert_stores(uuid) to service_role;
