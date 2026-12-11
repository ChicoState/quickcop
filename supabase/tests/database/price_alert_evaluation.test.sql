begin;
select plan(54);
insert into auth.users (id, raw_user_meta_data) values
  ('12000000-0000-0000-0000-000000000001', '{"username":"price_eval_one"}');
insert into public.products (id, slug, name, store, shopify_url) values
  ('32000000-0000-0000-0000-000000000001', 'price-eval-test', 'Price test', 'Store', 'https://example.com/product.js');
insert into public.alert_stores (id, name) values
  ('22000000-0000-0000-0000-000000000001', 'Price evaluation store');
insert into public.alert_store_offers (id, product_id, store_id, source_variant_id) values
  ('42000000-0000-0000-0000-000000000001', '32000000-0000-0000-0000-000000000001', '22000000-0000-0000-0000-000000000001', 'a');
insert into public.product_alerts (id, user_id, product_id, alert_type, threshold_percent, baseline_minor, channels, created_at) values
  ('52000000-0000-0000-0000-000000000001', '12000000-0000-0000-0000-000000000001', '32000000-0000-0000-0000-000000000001', 'price_drop', 20, 10000, array['push', 'email', 'sms'], now() - interval '1 hour');
insert into public.alert_observations (offer_id, source_event_id, observed_at, stock_status, price_minor, currency) values
  ('42000000-0000-0000-0000-000000000001', 'one', now() - interval '6 minutes', 'in_stock', 8000, 'USD'),
  ('42000000-0000-0000-0000-000000000001', 'two', now() - interval '5 minutes', 'in_stock', 7900, 'USD'),
  ('42000000-0000-0000-0000-000000000001', 'three', now() - interval '4 minutes', 'in_stock', 8200, 'USD'),
  ('42000000-0000-0000-0000-000000000001', 'four', now() - interval '3 minutes', 'in_stock', 8201, 'USD'),
  ('42000000-0000-0000-0000-000000000001', 'five', now() - interval '2 minutes', 'in_stock', 8000, 'USD'),
  ('42000000-0000-0000-0000-000000000001', 'late', now() - interval '7 minutes', 'in_stock', 1000, 'USD');
select ok(not has_function_privilege('authenticated', 'public.process_next_price_observation()', 'execute'), 'clients cannot run the evaluator');
set local role service_role;
select ok(public.process_next_price_observation(), 'first observation is processed');
select is((select count(*) from public.product_alert_events), 1::bigint, 'target crossing creates one event');
select is((select count(*) from public.product_alert_deliveries), 3::bigint, 'each selected channel receives a queued delivery');
select is((select count(*) from public.product_alert_deliveries where status = 'queued'), 3::bigint, 'new deliveries remain queued');
create temporary table claimed_delivery as select id, lease_token from public.claim_product_alert_deliveries(1, 60);
select is((select count(*) from claimed_delivery), 1::bigint, 'one due delivery is claimed');
select ok(not has_function_privilege('authenticated', 'public.get_alert_delivery_context(bigint,uuid)', 'execute'), 'clients cannot read private delivery context');
select is(public.get_alert_delivery_context((select id from claimed_delivery), '00000000-0000-0000-0000-000000000001'::uuid), null::jsonb, 'wrong lease cannot read delivery context');
select is(public.get_alert_delivery_context((select id from claimed_delivery), (select lease_token from claimed_delivery))->>'destination_verified', 'false', 'unimplemented destination verification fails closed');
select is((public.get_alert_delivery_context((select id from claimed_delivery), (select lease_token from claimed_delivery))->>'current_price_minor')::bigint, 8000::bigint, 'delivery context reads current fresh eligible lowest price');

select is(public.finish_product_alert_delivery((select id from claimed_delivery), '00000000-0000-0000-0000-000000000001'::uuid, 'accepted', null, null, null), false, 'incorrect lease cannot update a delivery');
select is(public.finish_product_alert_delivery((select id from claimed_delivery), (select lease_token from claimed_delivery), 'accepted', null, 'test-provider-id', null), true, 'current lease can complete a delivery');
select is((select count(*) from public.product_alert_deliveries where status = 'accepted'), 1::bigint, 'accepted status is stored independently');
create temporary table deferred_delivery as select id, lease_token from public.claim_product_alert_deliveries(1, 60);
select is(public.finish_product_alert_delivery_v2((select id from deferred_delivery), (select lease_token from deferred_delivery), 'queued', now() + interval '1 hour', null, null, false), true, 'quiet-hour deferral is scheduled');
select is((select retry_count from public.product_alert_deliveries where id = (select id from deferred_delivery)), 0, 'deferral does not consume a retry');
select is((select count(*) from public.product_alert_deliveries where id = (select id from deferred_delivery) and status = 'queued' and next_attempt_at > now()), 1::bigint, 'deferred delivery stays queued for later');
update public.product_alert_deliveries set next_attempt_at = now() where id = (select id from deferred_delivery);
create temporary table retried_delivery as select id, lease_token from public.claim_product_alert_deliveries(1, 60);
select is(public.finish_product_alert_delivery_v2((select id from retried_delivery), (select lease_token from deferred_delivery), 'queued', now() + interval '1 minute', null, null, true), false, 'old token cannot add a retry');
select is(public.finish_product_alert_delivery_v2((select id from retried_delivery), (select lease_token from retried_delivery), 'queued', now() + interval '1 minute', null, null, true), true, 'transient failure is scheduled');
select is((select retry_count from public.product_alert_deliveries where id = (select id from retried_delivery)), 1, 'only the current retry increments its budget');
create temporary table expired_delivery as select id, lease_token from public.claim_product_alert_deliveries(1, 60);
update public.product_alert_deliveries set lease_until = now() - interval '1 second' where id = (select id from expired_delivery);
select is((select count(*) from public.claim_product_alert_deliveries(1, 60) where id = (select id from expired_delivery)), 0::bigint, 'ambiguous expired lease is not reclaimed');
select is((select status from public.product_alert_deliveries where id = (select id from expired_delivery)), 'failed', 'expired attempt is held for investigation');
select is((select last_error_code from public.product_alert_deliveries where id = (select id from expired_delivery)), 'ambiguous_lease_expired', 'ambiguous failure is observable');
select ok(public.process_next_price_observation(), 'second observation is processed');
select is((select count(*) from public.product_alert_events), 2::bigint, 'new lower price creates another event');
select is((select status from public.product_alert_deliveries where id = (select id from retried_delivery)), 'expired', 'new price expires older retrying delivery');
select is((select status from public.product_alert_deliveries where id = (select id from claimed_delivery)), 'accepted', 'superseding does not alter an accepted delivery');
select is((select count(*) from public.product_alert_deliveries d join public.product_alert_events e on e.id = d.event_id where e.price_minor = 7900 and d.status = 'queued'), 3::bigint, 'new price queues each selected channel');

create temporary table older_inflight as select id, lease_token from public.claim_product_alert_deliveries(1, 60);
select public.process_next_price_observation() from generate_series(1, 4);
select is(public.finish_product_alert_delivery_v2((select id from older_inflight), (select lease_token from older_inflight), 'queued', now() + interval '1 minute', null, null, true), true, 'in-flight older failure is recorded');
select is((select status from public.product_alert_deliveries where id = (select id from older_inflight)), 'expired', 'older in-flight retry is expired when newer price exists');

select is((select count(*) from public.product_alert_events), 3::bigint, 'price rearm triggers once and stale out-of-order data is ignored');
select is((select count(*) from public.alert_observation_outbox where price_processed_at is null), 0::bigint, 'price work is checkpointed');
select is(public.process_next_price_observation(), false, 'empty queue has no work');
reset role;
insert into public.product_alerts (id, user_id, product_id, alert_type, threshold_percent, channels, created_at) values
  ('52000000-0000-0000-0000-000000000002', '12000000-0000-0000-0000-000000000001', '32000000-0000-0000-0000-000000000001', 'price_drop', 20, array['email'], now() - interval '1 hour');
insert into public.alert_store_blacklist (user_id, store_id) values
  ('12000000-0000-0000-0000-000000000001', '22000000-0000-0000-0000-000000000001');
insert into public.alert_stores (id, name) values
  ('22000000-0000-0000-0000-000000000002', 'Price evaluation eligible store');
insert into public.alert_store_offers (id, product_id, store_id, source_variant_id) values
  ('42000000-0000-0000-0000-000000000002', '32000000-0000-0000-0000-000000000001', '22000000-0000-0000-0000-000000000002', 'b');
insert into public.alert_observations (offer_id, source_event_id, observed_at, stock_status, price_minor, currency) values
  ('42000000-0000-0000-0000-000000000002', 'eligible', now() - interval '1 minute', 'in_stock', 9000, 'USD');
set local role service_role;
select ok(public.process_next_price_observation(), 'eligible observation is processed');
select is((select baseline_minor from public.product_alerts where id = '52000000-0000-0000-0000-000000000002'), 9000::bigint,
  'waiting alert captures its first eligible baseline excluding blacklisted stores');
select is((select count(*) from public.product_alert_events where alert_id = '52000000-0000-0000-0000-000000000002'), 0::bigint,
  'establishing a baseline does not create a price-drop event');
reset role;
select ok(not has_table_privilege('authenticated', 'public.product_alert_deliveries', 'select'), 'clients cannot read delivery queue');
insert into public.products (id, slug, name, store, shopify_url) values
  ('32000000-0000-0000-0000-000000000002', 'stale-price-test', 'Stale test', 'Store', 'https://example.com/product.js');
insert into public.alert_store_offers (id, product_id, store_id, source_variant_id) values
  ('42000000-0000-0000-0000-000000000003', '32000000-0000-0000-0000-000000000002', '22000000-0000-0000-0000-000000000002', 'stale');
insert into public.product_alerts (id, user_id, product_id, alert_type, threshold_percent, baseline_minor, channels, created_at) values
  ('52000000-0000-0000-0000-000000000003', '12000000-0000-0000-0000-000000000001', '32000000-0000-0000-0000-000000000002', 'price_drop', 20, 10000, array['push'], now() - interval '2 hours');
insert into public.alert_observations (offer_id, source_event_id, observed_at, stock_status, price_minor, currency) values
  ('42000000-0000-0000-0000-000000000003', 'stale', now() - interval '1 hour', 'in_stock', 1000, 'USD');
set local role service_role;
select ok(public.process_next_price_observation(), 'stale price work is consumed');
select is((select count(*) from public.product_alert_events where alert_id = '52000000-0000-0000-0000-000000000003'), 0::bigint, 'stale price does not trigger an event');
create temporary table pause_inflight as select id, lease_token from public.claim_product_alert_deliveries(1, 60);
select is(public.set_product_alert_enabled('12000000-0000-0000-0000-000000000002', '52000000-0000-0000-0000-000000000001', false), false, 'another user cannot pause an alert');
select is(public.set_product_alert_enabled('12000000-0000-0000-0000-000000000001', '52000000-0000-0000-0000-000000000001', false), true, 'owner can pause an alert');
select is((select count(*) from public.product_alert_deliveries d join public.product_alert_events e on e.id = d.event_id where e.alert_id = '52000000-0000-0000-0000-000000000001' and d.status = 'queued'), 0::bigint, 'pausing expires pending deliveries');
reset role;
delete from public.alert_store_blacklist where user_id = '12000000-0000-0000-0000-000000000001' and store_id = '22000000-0000-0000-0000-000000000001';
insert into public.alert_observations (offer_id, source_event_id, observed_at, stock_status, price_minor, currency) values
  ('42000000-0000-0000-0000-000000000001', 'while-paused', now(), 'in_stock', 500, 'USD');
set local role service_role;
create temporary table before_resume as select count(*) as n from public.product_alert_events where alert_id = '52000000-0000-0000-0000-000000000001';
select is(public.set_product_alert_enabled('12000000-0000-0000-0000-000000000001', '52000000-0000-0000-0000-000000000001', true), true, 'owner can resume an alert');
select is(public.finish_product_alert_delivery_v2((select id from pause_inflight), (select lease_token from pause_inflight), 'queued', now() + interval '1 minute', null, null, true), true, 'older in-flight result is recorded after resume');
select is((select status from public.product_alert_deliveries where id = (select id from pause_inflight)), 'expired', 'in-flight retry from before pause cannot requeue after resume');
select ok(public.process_next_price_observation(), 'paused observation is consumed after resume');
select is((select count(*) from public.product_alert_events where alert_id = '52000000-0000-0000-0000-000000000001'), (select n from before_resume), 'paused observation cannot trigger after resume');

select is(public.reset_product_alert_baseline('12000000-0000-0000-0000-000000000002', '52000000-0000-0000-0000-000000000001'), null::jsonb, 'another user cannot reset a baseline');
select is((public.reset_product_alert_baseline('12000000-0000-0000-0000-000000000001', '52000000-0000-0000-0000-000000000001')->>'baseline_minor')::bigint, 500::bigint, 'owner resets baseline to current eligible price');
select is((select last_event_price_minor from public.product_alerts where id = '52000000-0000-0000-0000-000000000001'), null::bigint, 'reset clears the previous event price');
select is((select price_armed from public.product_alerts where id = '52000000-0000-0000-0000-000000000001'), true, 'reset rearms the price alert');
select is(public.update_price_alert('12000000-0000-0000-0000-000000000002', '52000000-0000-0000-0000-000000000001', 15::smallint, array['email']), false, 'another user cannot edit a price alert');
select throws_ok($$select public.update_price_alert('12000000-0000-0000-0000-000000000001', '52000000-0000-0000-0000-000000000001', 0::smallint, array['email'])$$, '22023', 'Invalid price alert settings', 'invalid threshold is rejected');
select is(public.update_price_alert('12000000-0000-0000-0000-000000000001', '52000000-0000-0000-0000-000000000001', 15::smallint, array['email']), true, 'owner can edit price alert');
select is((select baseline_minor from public.product_alerts where id = '52000000-0000-0000-0000-000000000001'), 500::bigint, 'editing retains the baseline');
reset role;
select * from finish();
rollback;
