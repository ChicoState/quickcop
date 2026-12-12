-- A lease can expire after the provider accepted a request. Without a provider
-- idempotency guarantee, retrying it automatically could send a duplicate.
-- Hold such attempts as failed for investigation, even if a crash happened
-- before the provider call. Known transient failures are explicitly requeued.
create or replace function public.claim_product_alert_deliveries(p_limit integer, p_lease_seconds integer)
returns setof public.product_alert_deliveries
language plpgsql security invoker set search_path = '' as $$
begin
  if p_limit is null or p_lease_seconds is null or p_limit < 1 or p_limit > 100 or p_lease_seconds < 10 or p_lease_seconds > 3600 then
    raise exception 'Invalid claim parameters' using errcode = '22023';
  end if;
  with expired as (
    select id from public.product_alert_deliveries
    where status = 'attempting' and lease_until <= now()
    order by lease_until, id
    for update skip locked limit 100
  )
  update public.product_alert_deliveries d
    set status = 'failed', last_error_code = 'ambiguous_lease_expired',
        lease_until = null, lease_token = null
    from expired where d.id = expired.id;

  return query
    with selected as (
      select id from public.product_alert_deliveries
      where status = 'queued' and next_attempt_at <= now()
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
