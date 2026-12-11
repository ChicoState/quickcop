create or replace function public.finish_product_alert_push_delivery(
  p_id bigint, p_parent_lease uuid, p_child_lease uuid, p_status text,
  p_provider_message_id text, p_error_code text
) returns boolean language plpgsql security invoker set search_path = '' as $$
declare v_device_id uuid; v_device_version uuid;
begin
  if p_status is null or p_status not in ('accepted', 'failed', 'suppressed', 'expired')
    or (p_status = 'accepted' and (p_provider_message_id is null or length(p_provider_message_id) < 1 or length(p_provider_message_id) > 256))
    or (p_status <> 'accepted' and p_provider_message_id is not null)
    or (p_error_code is not null and p_error_code !~ '^[a-z0-9_]{1,80}$') then
    raise exception 'Invalid push delivery result' using errcode = '22023';
  end if;
  perform 1 from public.product_alert_deliveries parent
  join public.product_alert_push_deliveries child on child.delivery_id = parent.id
  where child.id = p_id and parent.status = 'attempting'
    and parent.lease_token = p_parent_lease and parent.lease_until > now()
  for update of parent;
  if not found then return false; end if;
  update public.product_alert_push_deliveries child
  set status = p_status, provider_message_id = p_provider_message_id,
      last_error_code = p_error_code, lease_token = null
  where child.id = p_id and child.status = 'attempting' and child.lease_token = p_child_lease
  returning child.device_id, child.registration_version into v_device_id, v_device_version;
  if not found then return false; end if;
  if p_status = 'failed' and p_error_code = 'device_not_registered' and v_device_id is not null then
    update public.alert_push_devices device set enabled = false
    where device.id = v_device_id and device.registration_version = v_device_version and device.enabled;
  end if;
  return true;
end;
$$;
