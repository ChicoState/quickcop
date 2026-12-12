create function public.defer_product_alert_push_delivery(p_id bigint, p_parent_lease uuid, p_child_lease uuid, p_until timestamptz)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare changed integer;
begin
  if p_until is null or p_until <= now() then raise exception 'Invalid deferral time' using errcode = '22023'; end if;
  perform 1 from public.product_alert_deliveries parent
  join public.product_alert_push_deliveries child on child.delivery_id = parent.id
  where child.id = p_id and parent.status = 'attempting' and parent.lease_token = p_parent_lease and parent.lease_until > now()
  for update of parent;
  if not found then return false; end if;
  update public.product_alert_push_deliveries set status = 'queued', next_attempt_at = p_until, lease_token = null
  where id = p_id and status = 'attempting' and lease_token = p_child_lease;
  get diagnostics changed = row_count;
  return changed = 1;
end;
$$;
revoke all on function public.defer_product_alert_push_delivery(bigint, uuid, uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.defer_product_alert_push_delivery(bigint, uuid, uuid, timestamptz) to service_role;
