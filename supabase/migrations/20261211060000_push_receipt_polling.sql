alter table public.product_alert_push_deliveries
  add column accepted_at timestamptz,
  add column receipt_next_check_at timestamptz,
  add column receipt_lease_token uuid,
  add column receipt_lease_until timestamptz;
alter table public.product_alert_push_deliveries drop constraint product_alert_push_deliveries_receipt_status_check;
alter table public.product_alert_push_deliveries add constraint product_alert_push_deliveries_receipt_status_check
  check (receipt_status in ('accepted_by_platform', 'device_not_registered', 'rate_limited', 'invalid_credentials', 'failed', 'receipt_unavailable'));
update public.product_alert_push_deliveries set accepted_at = created_at, receipt_next_check_at = now()
  where status = 'accepted' and receipt_status is null;

create function public.schedule_push_receipt() returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if new.status = 'accepted' and old.status is distinct from 'accepted' then
    new.accepted_at := now();
    new.receipt_next_check_at := now() + interval '15 minutes';
  end if;
  return new;
end;
$$;
revoke all on function public.schedule_push_receipt() from public, anon, authenticated;
create trigger schedule_push_receipt before update of status on public.product_alert_push_deliveries
for each row execute function public.schedule_push_receipt();

create function public.claim_product_alert_push_receipts(p_limit integer)
returns setof public.product_alert_push_deliveries language plpgsql security invoker set search_path = '' as $$
begin
  if p_limit is null or p_limit < 1 or p_limit > 100 then
    raise exception 'Invalid receipt claim limit' using errcode = '22023';
  end if;
  return query with due as (
    select id from public.product_alert_push_deliveries
    where status = 'accepted' and receipt_status is null and provider_message_id is not null
      and receipt_next_check_at <= now() and (receipt_lease_until is null or receipt_lease_until <= now())
    order by receipt_next_check_at, id for update skip locked limit p_limit
  ) update public.product_alert_push_deliveries p
    set receipt_lease_token = pg_catalog.gen_random_uuid(), receipt_lease_until = now() + interval '1 minute'
    from due where p.id = due.id returning p.*;
end;
$$;

create function public.defer_product_alert_push_receipt(p_id bigint, p_lease uuid)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare changed integer;
begin
  update public.product_alert_push_deliveries
  set receipt_status = case when accepted_at <= now() - interval '24 hours' then 'receipt_unavailable' else null end,
      receipt_checked_at = now(), receipt_next_check_at = now() + interval '5 minutes',
      receipt_lease_token = null, receipt_lease_until = null
  where id = p_id and status = 'accepted' and receipt_status is null
    and receipt_lease_token = p_lease and receipt_lease_until > now();
  get diagnostics changed = row_count;
  return changed = 1;
end;
$$;
revoke all on function public.claim_product_alert_push_receipts(integer) from public, anon, authenticated;
revoke all on function public.defer_product_alert_push_receipt(bigint, uuid) from public, anon, authenticated;
grant execute on function public.claim_product_alert_push_receipts(integer) to service_role;
grant execute on function public.defer_product_alert_push_receipt(bigint, uuid) to service_role;
