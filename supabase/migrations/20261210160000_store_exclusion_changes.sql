create table public.alert_store_exclusion_changes (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  store_id uuid not null references public.alert_stores(id) on delete cascade,
  excluded boolean not null,
  created_at timestamptz not null default pg_catalog.clock_timestamp()
);
alter table public.alert_store_exclusion_changes enable row level security;
revoke all on public.alert_store_exclusion_changes from public, anon, authenticated, service_role;
grant insert on public.alert_store_exclusion_changes to service_role;
grant usage, select on sequence public.alert_store_exclusion_changes_id_seq to service_role;
alter table public.product_alert_events add column exclusion_change_id bigint references public.alert_store_exclusion_changes(id) on delete cascade;
alter table public.product_alert_events drop constraint product_alert_events_alert_id_observation_id_kind_key;
create unique index product_alert_observation_event_key on public.product_alert_events(alert_id, observation_id, kind) where exclusion_change_id is null;
create unique index product_alert_exclusion_event_key on public.product_alert_events(alert_id, exclusion_change_id) where exclusion_change_id is not null;

create function public.set_alert_store_excluded(p_user_id uuid, p_store_id uuid, p_excluded boolean)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare item record; product record; lowest bigint; lowest_observation bigint; changed_at timestamptz; change_id bigint; was_excluded boolean;
begin
  if p_excluded is null then raise exception 'Invalid exclusion' using errcode = '22023'; end if;
  if not exists (select 1 from public.alert_stores where id = p_store_id) then return false; end if;
  -- Evaluators serialize their work globally; hold the same locks while changing eligibility.
  perform pg_catalog.pg_advisory_xact_lock(172429161, 1);
  perform pg_catalog.pg_advisory_xact_lock(172429161, 2);
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id::text, 8371));
  select exists (select 1 from public.alert_store_blacklist where user_id = p_user_id and store_id = p_store_id) into was_excluded;
  if was_excluded = p_excluded then return true; end if;
  for product in select distinct a.product_id from public.product_alerts a join public.alert_store_offers f on f.product_id = a.product_id where a.user_id = p_user_id and f.store_id = p_store_id order by a.product_id loop
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(product.product_id::text, 9578));
  end loop;
  if p_excluded then insert into public.alert_store_blacklist(user_id, store_id) values(p_user_id, p_store_id);
  else delete from public.alert_store_blacklist where user_id = p_user_id and store_id = p_store_id; end if;
  changed_at := pg_catalog.clock_timestamp();
  insert into public.alert_store_exclusion_changes(user_id,store_id,excluded,created_at) values(p_user_id,p_store_id,p_excluded,changed_at) returning id into change_id;
  for item in select a.* from public.product_alerts a where a.user_id = p_user_id and exists (select 1 from public.alert_store_offers f where f.product_id = a.product_id and f.store_id = p_store_id) order by a.id for update loop
    update public.product_alerts set enabled_since = changed_at where id = item.id;
    update public.product_alert_deliveries d set status = 'expired' from public.product_alert_events e where e.id = d.event_id and e.alert_id = item.id and d.status = 'queued';
    if item.alert_type = 'price_drop' and item.enabled then
      select latest.price_minor, latest.id into lowest, lowest_observation
      from public.alert_store_offers f
      cross join lateral (select o.id,o.price_minor,o.stock_status,o.currency,o.observed_at from public.alert_observations o where o.offer_id = f.id order by o.observed_at desc,o.id desc limit 1) latest
      where f.product_id = item.product_id and latest.stock_status = 'in_stock' and latest.currency = 'USD' and latest.price_minor > 0
        and latest.observed_at between changed_at - interval '15 minutes' and changed_at
        and not exists (select 1 from public.alert_store_blacklist b where b.user_id = p_user_id and b.store_id = f.store_id)
      order by latest.price_minor, latest.id limit 1;
      if lowest is not null then
        if item.baseline_minor is null then update public.product_alerts set baseline_minor = lowest where id = item.id;
        elsif lowest::numeric * 100 > item.baseline_minor::numeric * (102 - item.threshold_percent) then update public.product_alerts set price_armed = true where id = item.id;
        elsif lowest::numeric * 100 <= item.baseline_minor::numeric * (100 - item.threshold_percent) and (item.price_armed or item.last_event_price_minor is null or lowest < item.last_event_price_minor) then
          insert into public.product_alert_events(alert_id,observation_id,kind,price_minor,baseline_minor,exclusion_change_id) values(item.id,lowest_observation,'price_drop',lowest,item.baseline_minor,change_id);
          update public.product_alerts set price_armed = false, last_event_price_minor = lowest where id = item.id;
        end if;
      end if;
    elsif item.alert_type = 'restock' then
      delete from public.alert_restock_states where alert_id = item.id;
      insert into public.alert_restock_states(alert_id,store_id,stock_status,observed_at)
      select item.id,f.store_id,latest.stock_status,latest.observed_at from public.alert_store_offers f
      cross join lateral (select o.stock_status,o.observed_at from public.alert_observations o where o.offer_id = f.id order by o.observed_at desc,o.id desc limit 1) latest
      where f.product_id = item.product_id and (item.any_store or exists (select 1 from public.product_alert_stores s where s.alert_id = item.id and s.store_id = f.store_id))
        and not exists (select 1 from public.alert_store_blacklist b where b.user_id = p_user_id and b.store_id = f.store_id)
        and (select count(*) from public.alert_store_offers other where other.product_id = f.product_id and other.store_id = f.store_id) = 1
        and latest.stock_status in ('in_stock','out_of_stock') and latest.observed_at between changed_at - interval '15 minutes' and changed_at;
    end if;
  end loop;
  return true;
end;
$$;
revoke all on function public.set_alert_store_excluded(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.set_alert_store_excluded(uuid, uuid, boolean) to service_role;
