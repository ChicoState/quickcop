-- The caller must hold an unexpired lease. Verification and consent are not yet
-- implemented, so this function never authorizes sending to any destination.
create or replace function public.get_alert_delivery_context(p_id bigint, p_lease_token uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select pg_catalog.jsonb_build_object(
    'enabled', a.enabled,
    'channel_selected', d.channel = any(a.channels),
    'destination_verified', false,
    'consent_granted', false,
    'kind', e.kind,
    'baseline_minor', a.baseline_minor,
    'threshold_percent', a.threshold_percent,
    'observed_at', current_offer.observed_at,
    'stock', coalesce(current_offer.stock_status, 'unknown'),
    'store_eligible', current_offer.observed_at is not null,
    'current_price_minor', current_offer.price_minor,
    'quiet_time_zone', q.time_zone,
    'quiet_start_minute', case d.channel when 'push' then q.push_start_minute when 'email' then q.email_start_minute else q.sms_start_minute end,
    'quiet_end_minute', case d.channel when 'push' then q.push_end_minute when 'email' then q.email_end_minute else q.sms_end_minute end
  )
  from public.product_alert_deliveries d
  join public.product_alert_events e on e.id = d.event_id
  join public.product_alerts a on a.id = e.alert_id
  left join public.alert_quiet_hours q on q.user_id = a.user_id
  left join lateral (
    select latest.observed_at, latest.stock_status, latest.price_minor
    from public.alert_store_offers f
    cross join lateral (
      select o.id, o.observed_at, o.stock_status, o.price_minor, o.currency
      from public.alert_observations o where o.offer_id = f.id
      order by o.observed_at desc, o.id desc limit 1
    ) latest
    where f.product_id = a.product_id
      and (e.kind = 'price_drop' or f.store_id = e.store_id)
      and (a.any_store or exists (select 1 from public.product_alert_stores s where s.alert_id = a.id and s.store_id = f.store_id))
      and not exists (select 1 from public.alert_store_blacklist b where b.user_id = a.user_id and b.store_id = f.store_id)
      and latest.observed_at between now() - interval '15 minutes' and now()
      and (e.kind <> 'restock' or not exists (
        select 1 from public.alert_store_offers newer_offer
        join public.alert_observations newer on newer.offer_id = newer_offer.id
        where newer_offer.product_id = a.product_id and newer_offer.store_id = e.store_id
          and (newer.observed_at, newer.id) > (latest.observed_at, latest.id)
      ))
      and latest.stock_status = 'in_stock'
      and (e.kind <> 'price_drop' or (latest.currency = 'USD' and latest.price_minor is not null))
    order by case when e.kind = 'price_drop' then latest.price_minor end asc, latest.observed_at desc, f.id
    limit 1
  ) current_offer on true
  where d.id = p_id and d.status = 'attempting' and d.lease_token = p_lease_token and d.lease_until > now();
$$;
revoke all on function public.get_alert_delivery_context(bigint, uuid) from public, anon, authenticated;
grant execute on function public.get_alert_delivery_context(bigint, uuid) to service_role;
