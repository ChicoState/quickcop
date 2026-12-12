begin;

select plan(18);

select ok(not has_table_privilege('anon', 'public.alert_observations', 'select'),
  'anonymous clients cannot read source observations');
select ok(not has_table_privilege('authenticated', 'public.alert_observations', 'insert'),
  'authenticated clients cannot forge source observations');
select ok(not has_table_privilege('authenticated', 'public.alert_store_blacklist', 'insert'),
  'blacklist changes go through the server boundary');
select ok((select relrowsecurity from pg_class where oid = 'public.alert_store_blacklist'::regclass),
  'blacklist has row level security enabled');
select ok(not has_table_privilege('authenticated', 'public.product_alerts', 'insert'),
  'clients cannot set server-managed alert state');
select ok(not has_table_privilege('authenticated', 'public.alert_observation_outbox', 'select'),
  'clients cannot inspect the processing queue');

insert into auth.users (id, raw_user_meta_data) values
  ('10000000-0000-0000-0000-000000000001', '{"username":"alert_test_one"}'),
  ('10000000-0000-0000-0000-000000000002', '{"username":"alert_test_two"}');
insert into public.alert_stores (id, name) values
  ('20000000-0000-0000-0000-000000000001', 'Test store');
insert into public.products (id, slug, name, store, shopify_url) values
  ('30000000-0000-0000-0000-000000000001', 'alert-test', 'Alert test', 'Test store', 'https://example.com/product.js');
insert into public.alert_store_offers (id, product_id, store_id, source_variant_id) values
  ('40000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'variant-1');
set local role service_role;
insert into public.alert_observations (offer_id, source_event_id, observed_at, stock_status, price_minor, currency)
values ('40000000-0000-0000-0000-000000000001', 'event-1', now(), 'in_stock', 1234, 'USD')
on conflict (offer_id, source_event_id) do nothing;
insert into public.alert_observations (offer_id, source_event_id, observed_at, stock_status, price_minor, currency)
values ('40000000-0000-0000-0000-000000000001', 'event-1', now(), 'in_stock', 1234, 'USD')
on conflict (offer_id, source_event_id) do nothing;
select is((select count(*) from public.alert_observations where source_event_id = 'event-1'), 1::bigint,
  'retries with the same source event do not duplicate observations');
select is((select count(*) from public.alert_observation_outbox), 1::bigint,
  'a new observation atomically enqueues one work item');
reset role;
select is((select name from public.products where id = '30000000-0000-0000-0000-000000000001'), 'Alert test'::text,
  'recording an observation leaves the existing product unchanged');
insert into public.alert_store_blacklist (user_id, store_id) values
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001'),
  ('10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001');
select ok(not has_function_privilege('authenticated', 'public.list_alert_stores(uuid)', 'execute'), 'clients cannot impersonate another owner when listing stores');
set local role service_role;
select is((select excluded from public.list_alert_stores('10000000-0000-0000-0000-000000000001') where id = '20000000-0000-0000-0000-000000000001'), true, 'owner sees an excluded store even without an active source');
select is((select excluded from public.list_alert_stores('10000000-0000-0000-0000-000000000003') where id = '20000000-0000-0000-0000-000000000001'), null::boolean, 'another owner does not see a store solely because someone excluded it');
reset role;
insert into public.product_alerts (id, user_id, product_id, alert_type, threshold_percent, channels) values
  ('50000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 'price_drop', 20, array['push']),
  ('50000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000001', 'price_drop', 10, array['email']);
insert into public.product_alert_stores (alert_id, store_id) values
  ('50000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001'),
  ('50000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001');
select throws_ok($$insert into public.product_alerts (user_id, product_id, alert_type, channels) values ('10000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 'price_drop', array['push'])$$,
  '23514', null, 'price alerts require a threshold');

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select is((select count(*) from public.alert_store_blacklist), 1::bigint,
  'user sees only their own blacklist');
select is((select user_id from public.alert_store_blacklist),
  '10000000-0000-0000-0000-000000000001'::uuid,
  'visible blacklist entry belongs to the signed-in user');
select is((select count(*) from public.product_alerts), 1::bigint,
  'user sees only their own alerts');
select is((select id from public.product_alerts), '50000000-0000-0000-0000-000000000001'::uuid,
  'visible alert belongs to the signed-in user');
select is((select count(*) from public.product_alert_stores), 1::bigint,
  'user sees only store selections for their own alerts');

select * from finish();
rollback;
