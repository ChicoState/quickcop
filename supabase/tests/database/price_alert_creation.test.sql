begin;
select plan(9);

insert into auth.users (id, raw_user_meta_data) values
  ('11000000-0000-0000-0000-000000000001', '{"username":"price_test_one"}');
insert into public.products (id, slug, name, store, shopify_url) values
  ('31000000-0000-0000-0000-000000000001', 'price-alert-test', 'Test product', 'Store', 'https://example.com/product.js');
insert into public.alert_stores (id, name) values
  ('21000000-0000-0000-0000-000000000001', 'Blacklisted test store'),
  ('21000000-0000-0000-0000-000000000002', 'Eligible test store');
insert into public.alert_store_offers (id, product_id, store_id, source_variant_id) values
  ('41000000-0000-0000-0000-000000000001', '31000000-0000-0000-0000-000000000001', '21000000-0000-0000-0000-000000000001', 'a'),
  ('41000000-0000-0000-0000-000000000002', '31000000-0000-0000-0000-000000000001', '21000000-0000-0000-0000-000000000002', 'b');
insert into public.alert_store_blacklist (user_id, store_id) values
  ('11000000-0000-0000-0000-000000000001', '21000000-0000-0000-0000-000000000001');
update public.alert_store_offers set source_url = 'https://example.com/product.js';
insert into public.alert_observations (offer_id, source_event_id, observed_at, stock_status, price_minor, currency) values
  ('41000000-0000-0000-0000-000000000001', 'a1', now(), 'in_stock', 1000, 'USD'),
  ('41000000-0000-0000-0000-000000000002', 'b1', now(), 'in_stock', 2000, 'USD');

select ok(not has_function_privilege('authenticated', 'public.create_price_alert(uuid,uuid,smallint,text[])', 'execute'),
  'clients cannot impersonate another user via the creation function');
select ok(not has_function_privilege('authenticated', 'public.eligible_alert_stores(uuid,uuid)', 'execute'),
  'clients cannot query another user’s eligible stores');
set local role service_role;
select is((select count(*) from public.eligible_alert_stores('11000000-0000-0000-0000-000000000001', '31000000-0000-0000-0000-000000000001')), 1::bigint,
  'blacklisted store is excluded from eligible choices');
select is((select name from public.eligible_alert_stores('11000000-0000-0000-0000-000000000001', '31000000-0000-0000-0000-000000000001')), 'Eligible test store'::text,
  'the eligible store is returned');
select is((public.create_price_alert('11000000-0000-0000-0000-000000000001', '31000000-0000-0000-0000-000000000001', 20::smallint, array['push'])).baseline_minor,
  2000::bigint, 'baseline uses the lowest non-blacklisted fresh in-stock offer');
reset role;
insert into public.alert_observations (offer_id, source_event_id, observed_at, stock_status) values
  ('41000000-0000-0000-0000-000000000002', 'b2', now() + interval '1 second', 'unknown');
set local role service_role;
select is((public.create_price_alert('11000000-0000-0000-0000-000000000001', '31000000-0000-0000-0000-000000000001', 20::smallint, array['email'])).baseline_minor,
  null::bigint, 'newer unknown stock does not reuse an old price');
select throws_ok($$select public.create_price_alert('11000000-0000-0000-0000-000000000001', '31000000-0000-0000-0000-000000000001', 20::smallint, array[]::text[])$$,
  '23514', null, 'at least one delivery channel is required');
reset role;
select is((select count(*) from public.product_alerts where user_id = '11000000-0000-0000-0000-000000000001'), 2::bigint,
  'invalid creation does not persist an alert');
select is((select count(*) from public.alert_observation_outbox), 3::bigint,
  'creating alerts does not alter observation processing work');
select * from finish();
rollback;
