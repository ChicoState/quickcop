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
  insert into public.product_alert_deliveries (event_id, channel)
  select new.id, selected.channel
  from public.product_alerts a
  cross join lateral (select distinct unnest(a.channels) as channel) selected
  where a.id = new.alert_id;
  return new;
end;
$$;

create or replace function public.finish_product_alert_delivery_v2(
  p_id bigint, p_lease_token uuid, p_status text, p_next_attempt_at timestamptz,
  p_provider_message_id text, p_error_code text, p_is_retry boolean
) returns boolean language plpgsql security invoker set search_path = '' as $$
declare changed boolean; alert_id uuid; effective_status text := p_status;
begin
  if p_is_retry is null or (p_is_retry and p_status not in ('queued', 'failed')) or
    (p_status = 'queued' and (p_next_attempt_at is null or p_next_attempt_at < now())) then
    raise exception 'Invalid retry result' using errcode = '22023';
  end if;
  select e.alert_id into alert_id from public.product_alert_deliveries d
    join public.product_alert_events e on e.id = d.event_id where d.id = p_id;
  if alert_id is not null then
    perform 1 from public.product_alerts a where a.id = alert_id for update;
  end if;
  if p_status = 'queued' and exists (
    select 1 from public.product_alert_deliveries d
    join public.product_alert_events old_event on old_event.id = d.event_id
    join public.product_alert_events newer on newer.alert_id = old_event.alert_id
      and newer.kind = 'price_drop' and newer.id > old_event.id
    join public.product_alert_deliveries newer_delivery on newer_delivery.event_id = newer.id and newer_delivery.channel = d.channel
    where d.id = p_id and old_event.kind = 'price_drop'
  ) then effective_status := 'expired'; end if;
  changed := public.finish_product_alert_delivery(p_id, p_lease_token, effective_status, p_next_attempt_at, p_provider_message_id, p_error_code);
  if changed and p_is_retry then
    update public.product_alert_deliveries set retry_count = retry_count + 1 where id = p_id;
  end if;
  return changed;
end;
$$;
