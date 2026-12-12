alter table public.product_alert_push_deliveries
  add column receipt_status text check (receipt_status in ('accepted_by_platform', 'device_not_registered', 'rate_limited', 'invalid_credentials', 'failed')),
  add column receipt_checked_at timestamptz;

-- A receipt describes the provider handoff, not confirmed device delivery.
-- Match both the ticket and the registration version before invalidation.
create function public.record_product_alert_push_receipt(p_id bigint, p_ticket text, p_status text)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare destination_id uuid; destination_version uuid;
begin
  if p_status is null or p_status not in ('accepted_by_platform', 'device_not_registered', 'rate_limited', 'invalid_credentials', 'failed')
    or p_ticket is null or length(p_ticket) < 1 or length(p_ticket) > 256 then
    raise exception 'Invalid push receipt' using errcode = '22023';
  end if;
  update public.product_alert_push_deliveries
  set receipt_status = p_status, receipt_checked_at = now()
  where id = p_id and status = 'accepted' and provider_message_id = p_ticket and receipt_status is null
  returning device_id, registration_version into destination_id, destination_version;
  if not found then return false; end if;
  if p_status = 'device_not_registered' and destination_id is not null then
    update public.alert_push_devices set enabled = false
    where id = destination_id and registration_version = destination_version and enabled;
  end if;
  return true;
end;
$$;
revoke all on function public.record_product_alert_push_receipt(bigint, text, text) from public, anon, authenticated;
grant execute on function public.record_product_alert_push_receipt(bigint, text, text) to service_role;
