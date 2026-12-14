alter table public.product_alert_push_deliveries
  add column lease_token uuid,
  add column attempt_count integer not null default 0 check (attempt_count >= 0);

-- A single device may be in flight for a parent at a time. The parent lease
-- fences the claim; this function does not authorize contacting a provider.
create function public.claim_product_alert_push_delivery(p_id bigint, p_lease_token uuid)
returns setof public.product_alert_push_deliveries
language plpgsql security invoker set search_path = '' as $$
begin
  perform 1 from public.product_alert_deliveries d
  where d.id = p_id and d.channel = 'push' and d.status = 'attempting'
    and d.lease_token = p_lease_token and d.lease_until > now()
    and d.push_destinations_prepared
  for update;
  if not found then return; end if;

  update public.product_alert_push_deliveries child
  set status = 'suppressed', last_error_code = 'device_unavailable'
  where child.delivery_id = p_id and child.status = 'queued'
    and not exists (
      select 1 from public.alert_push_devices device
      where device.id = child.device_id and device.enabled
        and device.registration_version = child.registration_version
    );
  if exists (select 1 from public.product_alert_push_deliveries c where c.delivery_id = p_id and c.status = 'attempting') then return; end if;

  return query
    with selected as (
      select c.id from public.product_alert_push_deliveries c
      where c.delivery_id = p_id and c.status = 'queued'
      order by c.id for update skip locked limit 1
    )
    update public.product_alert_push_deliveries c
      set status = 'attempting', lease_token = pg_catalog.gen_random_uuid(), attempt_count = c.attempt_count + 1
      from selected where c.id = selected.id returning c.*;
end;
$$;
revoke all on function public.claim_product_alert_push_delivery(bigint, uuid) from public, anon, authenticated;
grant execute on function public.claim_product_alert_push_delivery(bigint, uuid) to service_role;
