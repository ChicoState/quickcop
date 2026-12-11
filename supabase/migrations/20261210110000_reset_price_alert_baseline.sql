create function public.reset_product_alert_baseline(p_user_id uuid, p_alert_id uuid)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare item public.product_alerts; baseline bigint; changed_at timestamptz;
begin
  select * into item from public.product_alerts where id = p_alert_id and user_id = p_user_id and alert_type = 'price_drop';
  if not found then return null; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(item.product_id::text, 9578));
  select * into item from public.product_alerts where id = p_alert_id and user_id = p_user_id and alert_type = 'price_drop' for update;
  if not found then return null; end if;
  changed_at := pg_catalog.clock_timestamp();
  select min(latest.price_minor) into baseline
  from public.alert_store_offers offer
  cross join lateral (select o.stock_status, o.price_minor, o.currency, o.observed_at from public.alert_observations o where o.offer_id = offer.id order by o.observed_at desc, o.id desc limit 1) latest
  where offer.product_id = item.product_id and latest.stock_status = 'in_stock' and latest.currency = 'USD' and latest.price_minor > 0
    and latest.observed_at between changed_at - interval '15 minutes' and changed_at
    and not exists (select 1 from public.alert_store_blacklist b where b.user_id = item.user_id and b.store_id = offer.store_id);
  update public.product_alerts set baseline_minor = baseline, price_armed = true, last_event_price_minor = null, enabled_since = changed_at where id = item.id;
  update public.product_alert_deliveries d set status = 'expired' from public.product_alert_events e where e.id = d.event_id and e.alert_id = item.id and d.status = 'queued';
  return pg_catalog.jsonb_build_object('baseline_minor', baseline);
end;
$$;
revoke all on function public.reset_product_alert_baseline(uuid, uuid) from public, anon, authenticated;
grant execute on function public.reset_product_alert_baseline(uuid, uuid) to service_role;
