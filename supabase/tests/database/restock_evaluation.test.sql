begin;
select plan(10);
insert into auth.users (id, raw_user_meta_data) values ('13000000-0000-0000-0000-000000000001', '{"username":"restock_test"}');
insert into public.products (id, slug, name, store, shopify_url) values ('33000000-0000-0000-0000-000000000001', 'restock-eval-test', 'Test product', 'Store', 'https://example.com/product.js');
insert into public.alert_stores (id, name) values ('23000000-0000-0000-0000-000000000001', 'Restock selected'), ('23000000-0000-0000-0000-000000000002', 'Restock excluded');
insert into public.alert_store_offers (id, product_id, store_id, source_variant_id) values
  ('43000000-0000-0000-0000-000000000001', '33000000-0000-0000-0000-000000000001', '23000000-0000-0000-0000-000000000001', 'a'),
  ('43000000-0000-0000-0000-000000000002', '33000000-0000-0000-0000-000000000001', '23000000-0000-0000-0000-000000000002', 'b');
insert into public.product_alerts (id, user_id, product_id, alert_type, any_store, channels, created_at) values
  ('53000000-0000-0000-0000-000000000001', '13000000-0000-0000-0000-000000000001', '33000000-0000-0000-0000-000000000001', 'restock', false, array['push'], now() - interval '1 hour');
insert into public.product_alert_stores (alert_id, store_id) values
  ('53000000-0000-0000-0000-000000000001', '23000000-0000-0000-0000-000000000001');
insert into public.alert_observations (offer_id, source_event_id, observed_at, stock_status) values
  ('43000000-0000-0000-0000-000000000001', 'first-in', now() - interval '7 minutes', 'in_stock'),
  ('43000000-0000-0000-0000-000000000001', 'out', now() - interval '6 minutes', 'out_of_stock'),
  ('43000000-0000-0000-0000-000000000001', 'in', now() - interval '5 minutes', 'in_stock'),
  ('43000000-0000-0000-0000-000000000001', 'out-again', now() - interval '4 minutes', 'out_of_stock'),
  ('43000000-0000-0000-0000-000000000001', 'in-again', now() - interval '3 minutes', 'in_stock'),
  ('43000000-0000-0000-0000-000000000002', 'other-out', now() - interval '2 minutes', 'out_of_stock'),
  ('43000000-0000-0000-0000-000000000002', 'other-in', now() - interval '1 minute', 'in_stock');
set local role service_role;
select ok(public.process_next_restock_observation(), 'initial in-stock observation is processed');
select is((select count(*) from public.product_alert_events), 0::bigint, 'already in stock does not trigger');
select public.process_next_restock_observation() from generate_series(1, 6);
select is((select count(*) from public.product_alert_events where kind = 'restock'), 2::bigint, 'both genuine restocks notify with no cooldown');
select is((select count(*) from public.product_alert_events where store_id = '23000000-0000-0000-0000-000000000002'), 0::bigint, 'unselected stores do not trigger');
select is((select count(*) from public.product_alert_deliveries), 2::bigint, 'each restock creates its own channel delivery');
create temporary table restock_claim as select id, lease_token from public.claim_product_alert_deliveries(1, 60);
select is(public.get_alert_delivery_context((select id from restock_claim), (select lease_token from restock_claim))->>'stock', 'in_stock', 'restock remains actionable when current store state is in stock');
reset role;
insert into public.alert_store_offers (id, product_id, store_id, source_variant_id) values ('43000000-0000-0000-0000-000000000003', '33000000-0000-0000-0000-000000000001', '23000000-0000-0000-0000-000000000001', 'alternate');
insert into public.alert_observations (offer_id, source_event_id, observed_at, stock_status) values ('43000000-0000-0000-0000-000000000003', 'latest-out', now() - interval '30 seconds', 'out_of_stock');
set local role service_role;
select is(public.get_alert_delivery_context((select id from restock_claim), (select lease_token from restock_claim))->>'stock', 'unknown', 'newer out-of-stock offer prevents an old restock from being sent');

select is((select count(*) from public.alert_observation_outbox where restock_processed_at is null), 1::bigint, 'restock processing is checkpointed');
reset role;
insert into public.alert_restock_states (alert_id, store_id, stock_status, observed_at) values
  ('53000000-0000-0000-0000-000000000001', '23000000-0000-0000-0000-000000000001', 'out_of_stock', now() - interval '2 hours')
  on conflict (alert_id, store_id) do update set stock_status = excluded.stock_status, observed_at = excluded.observed_at;
insert into public.alert_observations (offer_id, source_event_id, observed_at, stock_status) values
  ('43000000-0000-0000-0000-000000000001', 'stale-in', now() - interval '1 hour', 'in_stock');
set local role service_role;
select public.process_next_restock_observation();
select ok(public.process_next_restock_observation(), 'stale restock work is consumed');
select is((select count(*) from public.product_alert_events where kind = 'restock'), 2::bigint, 'stale stock data does not trigger another event');
reset role;
select * from finish();
rollback;
