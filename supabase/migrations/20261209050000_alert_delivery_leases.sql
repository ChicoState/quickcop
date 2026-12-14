alter table public.product_alert_deliveries add column lease_token uuid;

-- The caller is an internal dispatcher; each claim fences older workers.
create function public.claim_product_alert_deliveries(p_limit integer, p_lease_seconds integer)
returns setof public.product_alert_deliveries
language plpgsql security invoker set search_path = '' as $$
begin
  if p_limit is null or p_lease_seconds is null or p_limit < 1 or p_limit > 100 or p_lease_seconds < 10 or p_lease_seconds > 3600 then
    raise exception 'Invalid claim parameters' using errcode = '22023';
  end if;
  return query
    with selected as (
      select id from public.product_alert_deliveries
      where (status = 'queued' and next_attempt_at <= now())
         or (status = 'attempting' and lease_until <= now())
      order by next_attempt_at, id
      for update skip locked limit p_limit
    )
    update public.product_alert_deliveries d
      set status = 'attempting', attempt_count = d.attempt_count + 1,
          lease_until = now() + pg_catalog.make_interval(secs => p_lease_seconds),
          lease_token = pg_catalog.gen_random_uuid()
      from selected where d.id = selected.id returning d.*;
end;
$$;

create function public.finish_product_alert_delivery(
  p_id bigint, p_lease_token uuid, p_status text, p_next_attempt_at timestamptz,
  p_provider_message_id text, p_error_code text
) returns boolean
language plpgsql security invoker set search_path = '' as $$
declare changed integer;
begin
  if p_status is null or p_status not in ('queued', 'accepted', 'failed', 'suppressed', 'expired')
     or (p_status = 'queued' and (p_next_attempt_at is null or p_next_attempt_at < now())) then
    raise exception 'Invalid delivery result' using errcode = '22023';
  end if;
  update public.product_alert_deliveries
    set status = p_status,
        next_attempt_at = case when p_status = 'queued' then p_next_attempt_at else next_attempt_at end,
        provider_message_id = p_provider_message_id,
        last_error_code = p_error_code,
        lease_until = null, lease_token = null
    where id = p_id and status = 'attempting' and lease_token = p_lease_token
      and lease_until > now();
  get diagnostics changed = row_count;
  return changed = 1;
end;
$$;
revoke all on function public.claim_product_alert_deliveries(integer, integer) from public, anon, authenticated;
revoke all on function public.finish_product_alert_delivery(bigint, uuid, text, timestamptz, text, text) from public, anon, authenticated;
grant execute on function public.claim_product_alert_deliveries(integer, integer) to service_role;
grant execute on function public.finish_product_alert_delivery(bigint, uuid, text, timestamptz, text, text) to service_role;
