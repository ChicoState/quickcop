begin;
select plan(13);
insert into auth.users (id, raw_user_meta_data) values ('14000000-0000-0000-0000-000000000001', '{"username":"restock_creation"}');
insert into public.products (id, slug, name, store, shopify_url) values ('34000000-0000-0000-0000-000000000001', 'restock-create-test', 'Test product', 'Store', 'https://example.com/product.js');
insert into public.alert_stores (id, name) values ('24000000-0000-0000-0000-000000000001', 'Restock creation store');
insert into public.alert_store_offers (id, product_id, store_id, source_variant_id) values ('44000000-0000-0000-0000-000000000001', '34000000-0000-0000-0000-000000000001', '24000000-0000-0000-0000-000000000001', 'a');
insert into public.alert_observations (offer_id, source_event_id, observed_at, stock_status) values ('44000000-0000-0000-0000-000000000001', 'initial', now() - interval '1 minute', 'in_stock');
select ok(not has_function_privilege('authenticated', 'public.create_restock_alert(uuid,uuid,uuid[],text[],boolean)', 'execute'), 'clients cannot impersonate another user');
set local role service_role;
select throws_ok($$select public.create_restock_alert('14000000-0000-0000-0000-000000000001', '34000000-0000-0000-0000-000000000001', null, array['push'], false)$$,
  'P0001', 'Confirmation required for currently in-stock product', 'confirmation is required when already in stock');
select is((select count(*) from public.product_alerts), 0::bigint, 'unconfirmed alert is not saved');
select is((public.create_restock_alert('14000000-0000-0000-0000-000000000001', '34000000-0000-0000-0000-000000000001', array['24000000-0000-0000-0000-000000000001']::uuid[], array['push'], true)).alert_type,
  'restock'::text, 'confirmed alert is created');
select is((select count(*) from public.alert_restock_states where stock_status = 'in_stock'), 1::bigint, 'current in-stock state is captured');
select is((select count(*) from public.product_alert_events), 0::bigint, 'creation sends no alert');
reset role;
insert into public.alert_observations (offer_id, source_event_id, observed_at, stock_status) values
  ('44000000-0000-0000-0000-000000000001', 'out', now() - interval '30 seconds', 'out_of_stock'),
  ('44000000-0000-0000-0000-000000000001', 'back', now(), 'in_stock');
set local role service_role;
select public.process_next_restock_observation() from generate_series(1, 3);
select is((select count(*) from public.product_alert_events where kind = 'restock'), 1::bigint, 'a later out-of-stock to in-stock transition triggers');
select is((select count(*) from public.product_alert_stores), 1::bigint, 'selected store is saved');
select is(public.update_restock_alert('14000000-0000-0000-0000-000000000002', (select id from public.product_alerts limit 1), null, array['email']), false, 'other users cannot edit restock alert');
select throws_ok(format('select public.update_restock_alert(%L::uuid, %L::uuid, array[]::uuid[], array[%L])', '14000000-0000-0000-0000-000000000001', (select id from public.product_alerts limit 1), 'email'), '22023', 'Invalid restock alert settings', 'empty store selection is rejected');
select is(public.update_restock_alert('14000000-0000-0000-0000-000000000001', (select id from public.product_alerts limit 1), null, array['email']), true, 'owner can edit stores and channels');
select is((select any_store from public.product_alerts limit 1), true, 'all-store selection is saved');
select is((select stock_status from public.alert_restock_states limit 1), 'in_stock', 'editing captures the current in-stock state');
reset role;
select * from finish();
rollback;
