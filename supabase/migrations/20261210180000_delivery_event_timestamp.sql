-- Keep accepted, failed, and in-flight attempts for diagnosis. A sender must
-- still serialize in-flight price requests and recheck before contacting a provider.
create or replace function public.enqueue_product_alert_deliveries() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.kind = 'price_drop' then
    perform 1 from public.product_alerts where id = new.alert_id for update;
    update public.product_alert_deliveries d set status = 'expired'
    from public.product_alert_events prior, public.product_alerts a
    where prior.id = d.event_id and prior.alert_id = new.alert_id
      and prior.kind = 'price_drop' and prior.id < new.id
      and a.id = new.alert_id and d.channel = any(a.channels)
      and d.status = 'queued';
  end if;
  insert into public.product_alert_deliveries (event_id, channel, created_at)
  select new.id, selected.channel, pg_catalog.clock_timestamp()
  from public.product_alerts a
  cross join lateral (select distinct unnest(a.channels) as channel) selected
  where a.id = new.alert_id;
  return new;
end;
$$;

