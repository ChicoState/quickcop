create function public.update_price_alert(p_user_id uuid, p_alert_id uuid, p_threshold_percent smallint, p_channels text[])
returns boolean language plpgsql security invoker set search_path = '' as $$
declare item public.product_alerts;
begin
  if p_threshold_percent is null or p_threshold_percent not between 1 and 100 or p_channels is null
     or cardinality(p_channels) not between 1 and 3 or array_position(p_channels, null) is not null
     or not p_channels <@ array['push', 'email', 'sms']::text[]
     or (select count(distinct x) from unnest(p_channels) x) <> cardinality(p_channels) then
    raise exception 'Invalid price alert settings' using errcode = '22023';
  end if;
  select * into item from public.product_alerts where id = p_alert_id and user_id = p_user_id and alert_type = 'price_drop' for update;
  if not found then return false; end if;
  if item.threshold_percent = p_threshold_percent and item.channels = p_channels then return true; end if;
  update public.product_alerts set threshold_percent = p_threshold_percent, channels = p_channels,
    price_armed = true, last_event_price_minor = null, enabled_since = pg_catalog.clock_timestamp() where id = item.id;
  update public.product_alert_deliveries d set status = 'expired' from public.product_alert_events e where e.id = d.event_id and e.alert_id = item.id and d.status = 'queued';
  return true;
end;
$$;
revoke all on function public.update_price_alert(uuid, uuid, smallint, text[]) from public, anon, authenticated;
grant execute on function public.update_price_alert(uuid, uuid, smallint, text[]) to service_role;
