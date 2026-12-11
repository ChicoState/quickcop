begin;
select plan(15);
insert into auth.users (id, raw_user_meta_data) values ('18000000-0000-0000-0000-000000000001', '{"username":"store_owner"}'), ('18000000-0000-0000-0000-000000000002', '{"username":"store_other"}');
insert into public.products (id,slug,name,store,shopify_url) values ('38000000-0000-0000-0000-000000000001','store-exclusion','Product','Store','https://example.com/product.js');
insert into public.alert_stores (id,name) values ('28000000-0000-0000-0000-000000000001','Store A'), ('28000000-0000-0000-0000-000000000002','Store B');
insert into public.alert_store_offers (id,product_id,store_id,source_variant_id,source_url) values
 ('48000000-0000-0000-0000-000000000001','38000000-0000-0000-0000-000000000001','28000000-0000-0000-0000-000000000001','a','https://example.com/a'),
 ('48000000-0000-0000-0000-000000000002','38000000-0000-0000-0000-000000000001','28000000-0000-0000-0000-000000000002','b','https://example.com/b');
insert into public.alert_observations (offer_id,source_event_id,observed_at,stock_status,price_minor,currency) values
 ('48000000-0000-0000-0000-000000000001','a',now(),'in_stock',7500,'USD'),
 ('48000000-0000-0000-0000-000000000002','b',now(),'in_stock',9000,'USD');
insert into public.product_alerts(id,user_id,product_id,alert_type,threshold_percent,baseline_minor,channels,created_at) values
 ('58000000-0000-0000-0000-000000000001','18000000-0000-0000-0000-000000000001','38000000-0000-0000-0000-000000000001','price_drop',20,10000,array['push'], now() - interval '1 hour');
insert into public.product_alerts(id,user_id,product_id,alert_type,any_store,channels,created_at) values
 ('58000000-0000-0000-0000-000000000002','18000000-0000-0000-0000-000000000001','38000000-0000-0000-0000-000000000001','restock',true,array['push'], now() - interval '1 hour');
insert into public.alert_store_blacklist(user_id,store_id) values ('18000000-0000-0000-0000-000000000001','28000000-0000-0000-0000-000000000001');
select ok(not has_function_privilege('authenticated','public.set_alert_store_excluded(uuid,uuid,boolean)','execute'),'clients cannot impersonate another user');
set local role service_role;
select is(public.set_alert_store_excluded('18000000-0000-0000-0000-000000000001','28000000-0000-0000-0000-000000000001',false), true, 'owner removes exclusion');
select is((select count(*) from public.product_alert_events),1::bigint,'newly eligible qualifying price creates event');
select is((select price_minor from public.product_alert_events),7500::bigint,'event uses current lowest eligible price');
select is((select stock_status from public.alert_restock_states where alert_id = '58000000-0000-0000-0000-000000000002' and store_id = '28000000-0000-0000-0000-000000000001'), 'in_stock', 'newly included in-stock store is snapshotted');
select is((select count(*) from public.product_alert_events where kind = 'restock'), 0::bigint, 'including an in-stock store does not create a restock event');
select is((select count(*) from public.product_alert_deliveries),1::bigint,'event creates delivery');
create temporary table exclusion_claim as select id, lease_token from public.claim_product_alert_deliveries(1, 60);
select is(public.finish_product_alert_delivery_v2((select id from exclusion_claim), (select lease_token from exclusion_claim), 'queued', now() + interval '1 minute', null, null, true), true, 'new exclusion-triggered event can be retried');
select is((select status from public.product_alert_deliveries where id = (select id from exclusion_claim)), 'queued', 'new event is not mistaken for an older delivery');

select is(public.set_alert_store_excluded('18000000-0000-0000-0000-000000000001','28000000-0000-0000-0000-000000000001',false), true,'same setting is idempotent');
select is((select count(*) from public.product_alert_events),1::bigint,'idempotent request creates no duplicate event');
select is(public.set_alert_store_excluded('18000000-0000-0000-0000-000000000001','28000000-0000-0000-0000-000000000001',true), true, 'owner excludes store');
select is((select price_armed from public.product_alerts where id = '58000000-0000-0000-0000-000000000001'),true,'higher eligible price rearms alert');
select is((select count(*) from public.alert_store_blacklist where user_id = '18000000-0000-0000-0000-000000000002'),0::bigint,'other owner remains unchanged');
select is((select status from public.product_alert_deliveries limit 1),'expired','old queued delivery is expired on exclusion change');
reset role;
select * from finish();
rollback;
