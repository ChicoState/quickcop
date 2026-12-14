-- Resolve a channel parent only when no device attempt is in flight. Remaining
-- queued devices keep their individual retry schedules and accepted tickets.
create function public.complete_product_alert_push_parent(p_id bigint, p_lease uuid)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare alert_id uuid; next_due timestamptz; final_status text; error_code text;
begin
  select e.alert_id into alert_id from public.product_alert_deliveries d join public.product_alert_events e on e.id = d.event_id where d.id = p_id;
  if alert_id is null then return false; end if;
  perform 1 from public.product_alerts a where a.id = alert_id for update;
  perform 1 from public.product_alert_deliveries d where d.id = p_id and d.channel = 'push'
    and d.status = 'attempting' and d.lease_token = p_lease and d.lease_until > now() and d.push_destinations_prepared for update;
  if not found then return false; end if;
  if exists (select 1 from public.product_alert_push_deliveries c where c.delivery_id = p_id and c.status = 'attempting') then return false; end if;
  select min(next_attempt_at) into next_due from public.product_alert_push_deliveries where delivery_id = p_id and status = 'queued';
  if next_due is not null then
    return public.finish_product_alert_delivery_v2(p_id, p_lease, 'queued', greatest(next_due, now() + interval '1 second'), null, null, false);
  end if;
  if exists (select 1 from public.product_alert_push_deliveries where delivery_id = p_id and status = 'failed') then
    final_status := 'failed'; error_code := 'device_delivery_failed';
  elsif exists (select 1 from public.product_alert_push_deliveries where delivery_id = p_id and status = 'accepted') then
    final_status := 'accepted';
  elsif exists (select 1 from public.product_alert_push_deliveries where delivery_id = p_id and status = 'expired') then
    final_status := 'expired';
  else
    final_status := 'suppressed';
  end if;
  return public.finish_product_alert_delivery_v2(p_id, p_lease, final_status, null, null, error_code, false);
end;
$$;
revoke all on function public.complete_product_alert_push_parent(bigint, uuid) from public, anon, authenticated;
grant execute on function public.complete_product_alert_push_parent(bigint, uuid) to service_role;
