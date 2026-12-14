-- A durable per-alert guard serializes provider requests across workers.
create table public.product_alert_push_active (
  alert_id uuid primary key references public.product_alerts(id) on delete cascade,
  delivery_id bigint not null unique references public.product_alert_deliveries(id) on delete cascade
);
alter table public.product_alert_push_active enable row level security;
revoke all on public.product_alert_push_active from public, anon, authenticated, service_role;
grant select, insert, delete on public.product_alert_push_active to service_role;

create function public.release_product_alert_push_active() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if old.status = 'attempting' and new.status <> 'attempting' then
    delete from public.product_alert_push_active where delivery_id = new.id;
  end if;
  return new;
end;
$$;
revoke all on function public.release_product_alert_push_active() from public, anon, authenticated;
create trigger release_product_alert_push_active after update of status on public.product_alert_deliveries
for each row execute function public.release_product_alert_push_active();

create function public.claim_next_product_alert_push_parent()
returns setof public.product_alert_deliveries language plpgsql security invoker set search_path = '' as $$
declare item record; inserted integer;
begin
  update public.product_alert_deliveries set status = 'failed', last_error_code = 'ambiguous_lease_expired', lease_until = null, lease_token = null
  where id in (select id from public.product_alert_deliveries where channel = 'push' and status = 'attempting' and lease_until <= now() order by lease_until, id for update skip locked limit 100);
  for item in
    select d.id, e.alert_id from public.product_alert_deliveries d
    join public.product_alert_events e on e.id = d.event_id
    where d.channel = 'push' and d.status = 'queued' and d.next_attempt_at <= now()
    order by d.next_attempt_at, d.id for update of d skip locked limit 100
  loop
    insert into public.product_alert_push_active (alert_id, delivery_id) values (item.alert_id, item.id)
      on conflict do nothing;
    get diagnostics inserted = row_count;
    if inserted = 1 then
      return query update public.product_alert_deliveries d
        set status = 'attempting', attempt_count = d.attempt_count + 1,
            lease_until = now() + interval '60 seconds', lease_token = pg_catalog.gen_random_uuid()
        where d.id = item.id returning d.*;
      return;
    end if;
  end loop;
end;
$$;
revoke all on function public.claim_next_product_alert_push_parent() from public, anon, authenticated;
grant execute on function public.claim_next_product_alert_push_parent() to service_role;
