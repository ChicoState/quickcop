-- Expose only an active/not-active answer to the server role, not session rows.
create function public.is_active_push_session(p_user uuid, p_session uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from auth.sessions s where s.id = p_session and s.user_id = p_user and (s.not_after is null or s.not_after > now()));
$$;
revoke all on function public.is_active_push_session(uuid, uuid) from public, anon, authenticated;
grant execute on function public.is_active_push_session(uuid, uuid) to service_role;

-- Server-only lookup, immediately before an attempted send. A null result
-- fails closed; the caller must also evaluate quiet hours and serialize sends.
create or replace function public.get_product_alert_push_payload(p_id bigint, p_parent_lease uuid, p_child_lease uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select pg_catalog.jsonb_build_object(
    'token', device.expo_token,
    'product_name', product.name,
    'context', current_context.value || pg_catalog.jsonb_build_object('destination_verified', true, 'consent_granted', true)
  )
  from public.product_alert_push_deliveries child
  join public.product_alert_deliveries parent on parent.id = child.delivery_id
  join public.product_alert_events event on event.id = parent.event_id
  join public.product_alerts alert on alert.id = event.alert_id
  join public.products product on product.id = alert.product_id
  join public.alert_push_devices device on device.id = child.device_id and device.user_id = alert.user_id
  join public.notification_preferences prefs on prefs.user_id = alert.user_id
  cross join lateral (select public.get_alert_delivery_context(parent.id, p_parent_lease) as value) current_context
  where child.id = p_id and child.status = 'attempting' and child.lease_token = p_child_lease
    and parent.status = 'attempting' and parent.channel = 'push' and parent.lease_token = p_parent_lease and parent.lease_until > now()
    and device.enabled and device.registration_version = child.registration_version and public.is_active_push_session(alert.user_id, device.session_id)
    and alert.enabled and parent.created_at >= alert.enabled_since and 'push' = any(alert.channels)
    and case event.kind when 'price_drop' then prefs.price_change_push when 'restock' then prefs.restock_push else false end
    and (current_context.value->>'store_eligible')::boolean is true
    and current_context.value->>'stock' = 'in_stock'
    and (event.kind <> 'price_drop' or
      (current_context.value->>'current_price_minor')::numeric * 100 <= alert.baseline_minor::numeric * (100 - alert.threshold_percent))
    and not exists (
      select 1 from public.product_alert_events newer
      where event.kind = 'price_drop' and newer.alert_id = event.alert_id and newer.kind = 'price_drop' and newer.id > event.id
    );
$$;
revoke all on function public.get_product_alert_push_payload(bigint, uuid, uuid) from public, anon, authenticated;
grant execute on function public.get_product_alert_push_payload(bigint, uuid, uuid) to service_role;
