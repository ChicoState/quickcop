begin;
select plan(67);
insert into auth.users (id, raw_user_meta_data) values
 ('18000000-0000-0000-0000-000000000001', '{"username":"fanout_one"}'),
 ('18000000-0000-0000-0000-000000000002', '{"username":"fanout_two"}');
insert into auth.sessions (id, user_id) values
 ('98000000-0000-0000-0000-000000000001', '18000000-0000-0000-0000-000000000001'),
 ('98000000-0000-0000-0000-000000000002', '18000000-0000-0000-0000-000000000002');
insert into public.products (id, slug, name, store, shopify_url) values
 ('38000000-0000-0000-0000-000000000001', 'fanout-test', 'Product', 'Store', 'https://example.com/product.js');
insert into public.alert_stores (id, name) values ('28000000-0000-0000-0000-000000000001', 'Store');
insert into public.alert_store_offers (id, product_id, store_id, source_variant_id) values
 ('48000000-0000-0000-0000-000000000001', '38000000-0000-0000-0000-000000000001', '28000000-0000-0000-0000-000000000001', 'fanout');
insert into public.product_alerts (id, user_id, product_id, alert_type, threshold_percent, baseline_minor, channels) values
 ('58000000-0000-0000-0000-000000000001', '18000000-0000-0000-0000-000000000001', '38000000-0000-0000-0000-000000000001', 'price_drop', 20, 10000, array['push']);
insert into public.alert_push_devices (id, user_id, device_id, expo_token, enabled) values
 ('68000000-0000-0000-0000-000000000001', '18000000-0000-0000-0000-000000000001', '78000000-0000-0000-0000-000000000001', 'ExpoPushToken[fanout-a]', true),
 ('68000000-0000-0000-0000-000000000002', '18000000-0000-0000-0000-000000000001', '78000000-0000-0000-0000-000000000002', 'ExpoPushToken[fanout-b]', true),
 ('68000000-0000-0000-0000-000000000003', '18000000-0000-0000-0000-000000000001', '78000000-0000-0000-0000-000000000003', 'ExpoPushToken[fanout-disabled]', false),
 ('68000000-0000-0000-0000-000000000004', '18000000-0000-0000-0000-000000000002', '78000000-0000-0000-0000-000000000004', 'ExpoPushToken[fanout-other]', true);
update public.alert_push_devices set session_id = case user_id when '18000000-0000-0000-0000-000000000001' then '98000000-0000-0000-0000-000000000001'::uuid else '98000000-0000-0000-0000-000000000002'::uuid end;
insert into public.alert_observations (offer_id, source_event_id, observed_at, stock_status, price_minor, currency) values
 ('48000000-0000-0000-0000-000000000001', 'fanout', now(), 'in_stock', 8000, 'USD');
insert into public.product_alert_events (alert_id, observation_id, kind, price_minor, baseline_minor)
select '58000000-0000-0000-0000-000000000001', id, 'price_drop', 8000, 10000 from public.alert_observations where source_event_id = 'fanout';
create temporary table parent as select id, lease_token from public.claim_product_alert_deliveries(1, 60);
select ok(not has_table_privilege('authenticated', 'public.product_alert_push_deliveries', 'select'), 'clients cannot read per-device deliveries');
select ok(not has_function_privilege('authenticated', 'public.prepare_product_alert_push_deliveries(bigint,uuid)', 'execute'), 'clients cannot fan out deliveries');
select is(public.prepare_product_alert_push_deliveries((select id from parent), gen_random_uuid()), -1, 'wrong lease is rejected');
select is((select count(*) from public.product_alert_push_deliveries), 0::bigint, 'wrong lease creates nothing');
select is(public.prepare_product_alert_push_deliveries((select id from parent), (select lease_token from parent)), 2, 'only active devices belonging to alert owner are queued');
select is((select count(*) from public.product_alert_push_deliveries), 2::bigint, 'one delivery is queued per eligible device');
select is((select registration_version from public.product_alert_push_deliveries where device_id = '68000000-0000-0000-0000-000000000002'), (select registration_version from public.alert_push_devices where id = '68000000-0000-0000-0000-000000000002'), 'delivery captures the device registration version');
update public.alert_push_devices set expo_token = 'ExpoPushToken[fanout-b]' where id = '68000000-0000-0000-0000-000000000002';
select is((select registration_version from public.product_alert_push_deliveries where device_id = '68000000-0000-0000-0000-000000000002'), (select registration_version from public.alert_push_devices where id = '68000000-0000-0000-0000-000000000002'), 'refreshing the same registration preserves queued deliveries');
update public.alert_push_devices set expo_token = 'ExpoPushToken[fanout-refreshed]' where id = '68000000-0000-0000-0000-000000000002';
select isnt((select registration_version from public.product_alert_push_deliveries where device_id = '68000000-0000-0000-0000-000000000002'), (select registration_version from public.alert_push_devices where id = '68000000-0000-0000-0000-000000000002'), 'refresh changes the registration version even within one transaction');
select is((select count(*) from public.claim_product_alert_push_delivery((select id from parent), gen_random_uuid())), 0::bigint, 'stale parent lease cannot claim a device');
create temporary table child_claim as select * from public.claim_product_alert_push_delivery((select id from parent), (select lease_token from parent));
select is((select device_id from child_claim), '68000000-0000-0000-0000-000000000001'::uuid, 'current lease claims the eligible unchanged device');
select is(public.retry_product_alert_push_delivery((select id from child_claim), (select lease_token from parent), gen_random_uuid(), now() + interval '30 seconds'), false, 'wrong child lease cannot schedule retry');
select is(public.retry_product_alert_push_delivery((select id from child_claim), (select lease_token from parent), (select lease_token from child_claim), now() + interval '30 seconds'), true, 'transient failure schedules a device retry');
select is((select count(*) from public.claim_product_alert_push_delivery((select id from parent), (select lease_token from parent))), 0::bigint, 'device is not retried before its backoff');
update public.product_alert_push_deliveries set next_attempt_at = now() where id = (select id from child_claim);
delete from child_claim;
insert into child_claim select * from public.claim_product_alert_push_delivery((select id from parent), (select lease_token from parent));
select is((select retry_count from child_claim), 1, 'retry count survives the new claim');
select is(public.defer_product_alert_push_delivery((select id from child_claim), (select lease_token from parent), (select lease_token from child_claim), now() + interval '1 hour'), true, 'quiet hours defer a device');
select is((select retry_count from public.product_alert_push_deliveries where id = (select id from child_claim)), 1, 'quiet-hour deferral does not consume retry budget');
update public.product_alert_push_deliveries set next_attempt_at = now() where id = (select id from child_claim);
delete from child_claim;
insert into child_claim select * from public.claim_product_alert_push_delivery((select id from parent), (select lease_token from parent));
select is((select count(*) from child_claim), 1::bigint, 'deferred device is claimable when due');
select is((select status from public.product_alert_push_deliveries where device_id = '68000000-0000-0000-0000-000000000002'), 'suppressed'::text, 'changed registration is suppressed');
select is((select count(*) from public.claim_product_alert_push_delivery((select id from parent), (select lease_token from parent))), 0::bigint, 'an in-flight device is not claimed twice');
select is(public.get_product_alert_push_payload((select id from child_claim), (select lease_token from parent), (select lease_token from child_claim)), null::jsonb, 'push preference is required to access a destination');
update public.notification_preferences set price_change_push = true where user_id = '18000000-0000-0000-0000-000000000001';
grant select on parent, child_claim to service_role;
set local role service_role;
select is(public.get_product_alert_push_payload((select id from child_claim), (select lease_token from parent), gen_random_uuid()), null::jsonb, 'wrong child lease cannot access a destination');
select is(public.get_product_alert_push_payload((select id from child_claim), gen_random_uuid(), (select lease_token from child_claim)), null::jsonb, 'wrong parent lease cannot access a destination');
select is(public.get_product_alert_push_payload((select id from child_claim), (select lease_token from parent), (select lease_token from child_claim))->>'product_name', 'Product'::text, 'current leases can access the eligible product');
select ok(not has_function_privilege('authenticated', 'public.get_product_alert_push_payload(bigint,uuid,uuid)', 'execute'), 'clients cannot access push delivery payloads');
reset role;
update auth.sessions set not_after = now() - interval '1 second' where id = '98000000-0000-0000-0000-000000000001';
select is(public.get_product_alert_push_payload((select id from child_claim), (select lease_token from parent), (select lease_token from child_claim)), null::jsonb, 'expired login session blocks a pending send');
update auth.sessions set not_after = null where id = '98000000-0000-0000-0000-000000000001';
update public.notification_preferences set price_change_push = false where user_id = '18000000-0000-0000-0000-000000000001';
select is(public.get_product_alert_push_payload((select id from child_claim), (select lease_token from parent), (select lease_token from child_claim)), null::jsonb, 'revoked preference blocks a pending send');
update public.notification_preferences set price_change_push = true where user_id = '18000000-0000-0000-0000-000000000001';
update public.alert_push_devices set enabled = false where id = '68000000-0000-0000-0000-000000000001';
select is(public.get_product_alert_push_payload((select id from child_claim), (select lease_token from parent), (select lease_token from child_claim)), null::jsonb, 'disabled device blocks a pending send');
update public.alert_push_devices set enabled = true where id = '68000000-0000-0000-0000-000000000001';
select is(public.get_product_alert_push_payload((select id from child_claim), (select lease_token from parent), (select lease_token from child_claim)), null::jsonb, 're-enabled device does not revive an older registration');
update public.product_alert_push_deliveries set registration_version = (select registration_version from public.alert_push_devices where id = '68000000-0000-0000-0000-000000000001') where id = (select id from child_claim);
update public.product_alert_push_deliveries set status = 'accepted', provider_message_id = 'old-ticket' where device_id = '68000000-0000-0000-0000-000000000002';
select is((select count(*) from public.claim_product_alert_push_receipts(10)), 0::bigint, 'receipts are not polled immediately after acceptance');
update public.product_alert_push_deliveries set receipt_next_check_at = now() - interval '1 second' where provider_message_id = 'old-ticket';
create temporary table receipt_claim as select * from public.claim_product_alert_push_receipts(10);
select is((select count(*) from receipt_claim), 1::bigint, 'a due receipt can be claimed');
select is((select count(*) from public.claim_product_alert_push_receipts(10)), 0::bigint, 'a leased receipt is not claimed concurrently');
select is(public.defer_product_alert_push_receipt((select id from receipt_claim), gen_random_uuid()), false, 'wrong receipt lease cannot defer lookup');
select is(public.defer_product_alert_push_receipt((select id from receipt_claim), (select receipt_lease_token from receipt_claim)), true, 'current receipt lease can defer a pending lookup');
update public.product_alert_push_deliveries set accepted_at = now() - interval '25 hours', receipt_next_check_at = now() - interval '1 second' where provider_message_id = 'old-ticket';
create temporary table expired_receipt_claim as select * from public.claim_product_alert_push_receipts(10);
select is(public.defer_product_alert_push_receipt((select id from expired_receipt_claim), (select receipt_lease_token from expired_receipt_claim)), true, 'old pending receipt can be finalized');
select is((select receipt_status from public.product_alert_push_deliveries where provider_message_id = 'old-ticket'), 'receipt_unavailable'::text, 'missing receipt expires after provider retention');
select is((select count(*) from public.claim_product_alert_push_receipts(10)), 0::bigint, 'unavailable receipts are not polled indefinitely');
update public.product_alert_push_deliveries set receipt_status = null where provider_message_id = 'old-ticket';
select is(public.record_product_alert_push_receipt((select id from public.product_alert_push_deliveries where device_id = '68000000-0000-0000-0000-000000000002'), 'old-ticket', 'device_not_registered'), true, 'old ticket outcome is recorded');
select is((select enabled from public.alert_push_devices where id = '68000000-0000-0000-0000-000000000002'), true, 'old receipt cannot disable a refreshed token');
update public.product_alert_push_deliveries set status = 'attempting', lease_token = '88000000-0000-0000-0000-000000000001' where device_id = '68000000-0000-0000-0000-000000000002';
select is(public.finish_product_alert_push_delivery((select id from public.product_alert_push_deliveries where device_id = '68000000-0000-0000-0000-000000000002'), (select lease_token from parent), '88000000-0000-0000-0000-000000000001', 'failed', null, 'device_not_registered'), true, 'unregistered ticket is recorded');
select is((select enabled from public.alert_push_devices where id = '68000000-0000-0000-0000-000000000002'), true, 'old ticket cannot disable a refreshed token');
insert into public.product_alert_push_deliveries (delivery_id, device_id, device_registered_at, registration_version, status, lease_token)
select (select id from parent), id, updated_at, registration_version, 'attempting', '88000000-0000-0000-0000-000000000002' from public.alert_push_devices where id = '68000000-0000-0000-0000-000000000003';
update public.alert_push_devices set enabled = true where id = '68000000-0000-0000-0000-000000000003';
update public.product_alert_push_deliveries set registration_version = (select registration_version from public.alert_push_devices where id = '68000000-0000-0000-0000-000000000003') where device_id = '68000000-0000-0000-0000-000000000003';
select is(public.finish_product_alert_push_delivery((select id from public.product_alert_push_deliveries where device_id = '68000000-0000-0000-0000-000000000003'), (select lease_token from parent), '88000000-0000-0000-0000-000000000002', 'failed', null, 'device_not_registered'), true, 'current unregistered ticket is recorded');
select is((select enabled from public.alert_push_devices where id = '68000000-0000-0000-0000-000000000003'), false, 'current unregistered ticket disables the device');
delete from public.product_alert_push_deliveries where device_id = '68000000-0000-0000-0000-000000000003';
select is(public.finish_product_alert_push_delivery((select id from child_claim), gen_random_uuid(), (select lease_token from child_claim), 'accepted', 'ticket', null), false, 'wrong parent lease cannot finish a device');
select is(public.finish_product_alert_push_delivery((select id from child_claim), (select lease_token from parent), gen_random_uuid(), 'accepted', 'ticket', null), false, 'wrong device lease cannot finish a device');
select is(public.finish_product_alert_push_delivery((select id from child_claim), (select lease_token from parent), (select lease_token from child_claim), 'accepted', 'ticket', null), true, 'current leases record provider acceptance');
select is((select provider_message_id from public.product_alert_push_deliveries where id = (select id from child_claim)), 'ticket'::text, 'ticket is stored on the device delivery');
grant select on child_claim to service_role;
set local role service_role;
select is(public.record_product_alert_push_receipt((select id from child_claim), 'wrong-ticket', 'device_not_registered'), false, 'receipt must match the stored ticket');
select is(public.record_product_alert_push_receipt((select id from child_claim), 'ticket', 'device_not_registered'), true, 'unregistered receipt is recorded');
select is((select receipt_status from public.product_alert_push_deliveries where id = (select id from child_claim)), 'device_not_registered'::text, 'receipt status is stored separately from acceptance');
select is((select enabled from public.alert_push_devices where id = '68000000-0000-0000-0000-000000000001'), false, 'unregistered device is disabled');
select is(public.record_product_alert_push_receipt((select id from child_claim), 'ticket', 'device_not_registered'), false, 'duplicate receipt is idempotent');
select ok(not has_function_privilege('authenticated', 'public.record_product_alert_push_receipt(bigint,text,text)', 'execute'), 'clients cannot record receipts');
reset role;
select is(public.prepare_product_alert_push_deliveries((select id from parent), (select lease_token from parent)), 0, 'repeated fanout is idempotent');
insert into public.alert_push_devices (user_id, device_id, expo_token) values ('18000000-0000-0000-0000-000000000001', '78000000-0000-0000-0000-000000000005', 'ExpoPushToken[fanout-new]');
select is(public.prepare_product_alert_push_deliveries((select id from parent), (select lease_token from parent)), 0, 'devices added after fanout do not receive an old event');
delete from public.alert_push_devices where id = '68000000-0000-0000-0000-000000000001';
select is((select count(*) from public.product_alert_push_deliveries where device_id is null), 1::bigint, 'removal keeps delivery state without keeping its token');
select is((select count(*) from public.product_alert_push_deliveries), 2::bigint, 'device removal does not discard delivery audit state');
update public.product_alert_push_deliveries set status = 'attempting', lease_token = gen_random_uuid() where id = (select id from child_claim);
update public.product_alert_deliveries set lease_until = now() - interval '1 second' where id = (select id from parent);
select is((select count(*) from public.claim_product_alert_deliveries(1, 60) where id = (select id from parent)), 0::bigint, 'an expired ambiguous parent is not resent');
select is((select status from public.product_alert_push_deliveries where id = (select id from child_claim)), 'failed'::text, 'an in-flight device is held after its parent lease expires');
select is((select last_error_code from public.product_alert_push_deliveries where id = (select id from child_claim)), 'ambiguous_lease_expired'::text, 'ambiguous device outcome is visible');
insert into public.alert_observations (offer_id, source_event_id, observed_at, stock_status, price_minor, currency) values
 ('48000000-0000-0000-0000-000000000001', 'fanout-next', now(), 'in_stock', 7900, 'USD'),
 ('48000000-0000-0000-0000-000000000001', 'fanout-newest', now(), 'in_stock', 7800, 'USD');
insert into public.product_alert_events (alert_id, observation_id, kind, price_minor, baseline_minor)
select '58000000-0000-0000-0000-000000000001', id, 'price_drop', 7900, 10000 from public.alert_observations where source_event_id = 'fanout-next';
create temporary table first_push_parent as select * from public.claim_next_product_alert_push_parent();
select is((select count(*) from first_push_parent), 1::bigint, 'first push parent is claimed');
insert into public.product_alert_events (alert_id, observation_id, kind, price_minor, baseline_minor)
select '58000000-0000-0000-0000-000000000001', id, 'price_drop', 7800, 10000 from public.alert_observations where source_event_id = 'fanout-newest';
select is((select count(*) from public.claim_next_product_alert_push_parent()), 0::bigint, 'a second send for the same alert waits for the first');
select ok(public.prepare_product_alert_push_deliveries((select id from first_push_parent), (select lease_token from first_push_parent)) > 0, 'active devices are prepared for the parent');
create temporary table new_child_claim as select * from public.claim_product_alert_push_delivery((select id from first_push_parent), (select lease_token from first_push_parent));
select is(public.complete_product_alert_push_parent((select id from first_push_parent), (select lease_token from first_push_parent)), false, 'parent cannot complete while a device is in flight');
select public.finish_product_alert_push_delivery((select id from new_child_claim), (select lease_token from first_push_parent), (select lease_token from new_child_claim), 'accepted', 'second-ticket', null);
select is(public.complete_product_alert_push_parent((select id from first_push_parent), (select lease_token from first_push_parent)), true, 'parent is resolved after the device attempt');
select is((select count(*) from public.claim_next_product_alert_push_parent()), 1::bigint, 'next event can proceed after the first finishes');
select ok(not has_function_privilege('authenticated', 'public.claim_next_product_alert_push_parent()', 'execute'), 'clients cannot claim push parents');
select * from finish();
rollback;
