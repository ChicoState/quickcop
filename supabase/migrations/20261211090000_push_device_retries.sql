alter table public.product_alert_push_deliveries
  add column retry_count integer not null default 0 check (retry_count >= 0),
  add column next_attempt_at timestamptz not null default now();

create or replace function public.claim_product_alert_push_delivery(p_id bigint, p_lease_token uuid)
returns setof public.product_alert_push_deliveries language plpgsql security invoker set search_path = '' as $$
begin
  perform 1 from public.product_alert_deliveries d
  where d.id = p_id and d.channel = 'push' and d.status = 'attempting'
    and d.lease_token = p_lease_token and d.lease_until > now() and d.push_destinations_prepared
  for update;
  if not found then return; end if;
  update public.product_alert_push_deliveries child set status = 'suppressed', last_error_code = 'device_unavailable'
  where child.delivery_id = p_id and child.status = 'queued'
    and not exists (select 1 from public.alert_push_devices device where device.id = child.device_id and device.enabled and device.registration_version = child.registration_version);
  if exists (select 1 from public.product_alert_push_deliveries c where c.delivery_id = p_id and c.status = 'attempting') then return; end if;
  return query with selected as (
    select c.id from public.product_alert_push_deliveries c
    where c.delivery_id = p_id and c.status = 'queued' and c.next_attempt_at <= now()
    order by c.next_attempt_at, c.id for update skip locked limit 1
  ) update public.product_alert_push_deliveries c
    set status = 'attempting', lease_token = pg_catalog.gen_random_uuid(), attempt_count = c.attempt_count + 1
    from selected where c.id = selected.id returning c.*;
end;
$$;

create function public.retry_product_alert_push_delivery(p_id bigint, p_parent_lease uuid, p_child_lease uuid, p_next timestamptz)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare changed integer;
begin
  if p_next is null or p_next <= now() then raise exception 'Invalid retry time' using errcode = '22023'; end if;
  perform 1 from public.product_alert_deliveries parent
  join public.product_alert_push_deliveries child on child.delivery_id = parent.id
  where child.id = p_id and parent.status = 'attempting' and parent.lease_token = p_parent_lease and parent.lease_until > now()
  for update of parent;
  if not found then return false; end if;
  update public.product_alert_push_deliveries
  set status = case when retry_count >= 4 then 'failed' else 'queued' end,
      last_error_code = case when retry_count >= 4 then 'retry_exhausted' else null end,
      next_attempt_at = p_next, retry_count = retry_count + 1, lease_token = null
  where id = p_id and status = 'attempting' and lease_token = p_child_lease;
  get diagnostics changed = row_count;
  return changed = 1;
end;
$$;
revoke all on function public.retry_product_alert_push_delivery(bigint, uuid, uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.retry_product_alert_push_delivery(bigint, uuid, uuid, timestamptz) to service_role;
