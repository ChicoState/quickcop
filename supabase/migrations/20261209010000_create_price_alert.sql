-- The caller is the trusted API, which supplies the authenticated user id.
-- Fifteen minutes is a provisional freshness limit pending source validation.
create function public.create_price_alert(
  p_user_id uuid, p_product_id uuid, p_threshold_percent smallint, p_channels text[]
) returns public.product_alerts
language plpgsql security invoker set search_path = '' as $$
declare
  selected_baseline bigint;
  new_alert public.product_alerts;
begin
  select min(latest.price_minor) into selected_baseline
  from public.alert_store_offers offer
  cross join lateral (
    select stock_status, price_minor, currency, observed_at
    from public.alert_observations o
    where o.offer_id = offer.id
    order by observed_at desc, id desc
    limit 1
  ) latest
  where offer.product_id = p_product_id
    and latest.stock_status = 'in_stock'
    and latest.currency = 'USD'
    and latest.price_minor > 0
    and latest.observed_at between now() - interval '15 minutes' and now()
    and not exists (
      select 1 from public.alert_store_blacklist b
      where b.user_id = p_user_id and b.store_id = offer.store_id
    );

  insert into public.product_alerts
    (user_id, product_id, alert_type, threshold_percent, baseline_minor, channels)
  values (p_user_id, p_product_id, 'price_drop', p_threshold_percent, selected_baseline, p_channels)
  returning * into new_alert;
  return new_alert;
end;
$$;
revoke all on function public.create_price_alert(uuid, uuid, smallint, text[]) from public, anon, authenticated;
grant execute on function public.create_price_alert(uuid, uuid, smallint, text[]) to service_role;
