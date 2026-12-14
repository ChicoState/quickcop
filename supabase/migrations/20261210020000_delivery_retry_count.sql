-- Claims include quiet-hour deferrals; only classified provider failures use
-- the retry budget. Existing claims are conservatively counted as retries.
alter table public.product_alert_deliveries add column retry_count integer not null default 0 check (retry_count >= 0);
update public.product_alert_deliveries set retry_count = attempt_count where attempt_count > 0;

create function public.finish_product_alert_delivery_v2(
  p_id bigint, p_lease_token uuid, p_status text, p_next_attempt_at timestamptz,
  p_provider_message_id text, p_error_code text, p_is_retry boolean
) returns boolean
language plpgsql security invoker set search_path = '' as $$
declare changed boolean;
begin
  if p_is_retry is null or (p_is_retry and p_status not in ('queued', 'failed')) then
    raise exception 'Invalid retry result' using errcode = '22023';
  end if;
  changed := public.finish_product_alert_delivery(p_id, p_lease_token, p_status, p_next_attempt_at, p_provider_message_id, p_error_code);
  if changed and p_is_retry then
    update public.product_alert_deliveries set retry_count = retry_count + 1 where id = p_id;
  end if;
  return changed;
end;
$$;
revoke all on function public.finish_product_alert_delivery_v2(bigint, uuid, text, timestamptz, text, text, boolean) from public, anon, authenticated;
grant execute on function public.finish_product_alert_delivery_v2(bigint, uuid, text, timestamptz, text, text, boolean) to service_role;
