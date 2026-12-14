begin;
select plan(16);
insert into auth.users (id, raw_user_meta_data) values
  ('16000000-0000-0000-0000-000000000001', '{"username":"push_test_one"}'),
  ('16000000-0000-0000-0000-000000000002', '{"username":"push_test_two"}');
select ok(not has_table_privilege('anon', 'public.alert_push_devices', 'select'), 'anonymous clients cannot read push tokens');
select ok(not has_table_privilege('authenticated', 'public.alert_push_devices', 'select'), 'authenticated clients cannot directly read push tokens');
select ok(not has_table_privilege('authenticated', 'public.alert_push_devices', 'insert'), 'clients cannot directly register push tokens');
insert into public.alert_push_devices (user_id, device_id, expo_token) values
  ('16000000-0000-0000-0000-000000000001', '17000000-0000-0000-0000-000000000001', 'ExponentPushToken[test-device]');
select throws_ok($$insert into public.alert_push_devices (user_id, device_id, expo_token) values ('16000000-0000-0000-0000-000000000002', '17000000-0000-0000-0000-000000000002', 'ExponentPushToken[test-device]')$$, '23505', null, 'a token cannot be silently registered to two accounts');
select throws_ok($$insert into public.alert_push_devices (user_id, device_id, expo_token) values ('16000000-0000-0000-0000-000000000001', '17000000-0000-0000-0000-000000000002', 'invalid')$$, '23514', null, 'malformed tokens are rejected');
select throws_ok($$insert into public.alert_push_devices (user_id, device_id, expo_token) values ('16000000-0000-0000-0000-000000000001', '17000000-0000-0000-0000-000000000001', 'ExpoPushToken[another]')$$, '23505', null, 'an account has at most one token per device');
select lives_ok($$insert into public.alert_push_devices (user_id, device_id, expo_token) values ('16000000-0000-0000-0000-000000000002', '17000000-0000-0000-0000-000000000002', 'ExpoPushToken[' || repeat('a', 256) || ']')$$, 'maximum token content length is accepted');
select throws_ok($$insert into public.alert_push_devices (user_id, device_id, expo_token) values ('16000000-0000-0000-0000-000000000002', '17000000-0000-0000-0000-000000000003', 'ExpoPushToken[' || repeat('b', 257) || ']')$$, '23514', null, 'oversized token content is rejected');
select is(public.register_alert_push_device('16000000-0000-0000-0000-000000000001', '17000000-0000-0000-0000-000000000003', '19000000-0000-0000-0000-000000000001', 'ExpoPushToken[session-test]'), true, 'current session can register its device');
select is(public.revoke_alert_push_device('16000000-0000-0000-0000-000000000001', '17000000-0000-0000-0000-000000000003', '19000000-0000-0000-0000-000000000001'), true, 'session can revoke its device');
select is(public.register_alert_push_device('16000000-0000-0000-0000-000000000001', '17000000-0000-0000-0000-000000000003', '19000000-0000-0000-0000-000000000001', 'ExpoPushToken[session-test]'), false, 'a delayed registration cannot undo logout');
select is(public.register_alert_push_device('16000000-0000-0000-0000-000000000001', '17000000-0000-0000-0000-000000000003', '19000000-0000-0000-0000-000000000002', 'ExpoPushToken[session-test]'), true, 'a new session can register');
select is(public.revoke_alert_push_device('16000000-0000-0000-0000-000000000001', '17000000-0000-0000-0000-000000000003', '19000000-0000-0000-0000-000000000001'), true, 'old revocation is idempotent');
select is((select session_id from public.alert_push_devices where device_id = '17000000-0000-0000-0000-000000000003'), '19000000-0000-0000-0000-000000000002'::uuid, 'old logout cannot remove a newer session');
select ok(not has_function_privilege('authenticated', 'public.register_alert_push_device(uuid,uuid,uuid,text)', 'execute'), 'clients cannot bypass the API to register');
delete from auth.users where id = '16000000-0000-0000-0000-000000000001';
select is((select count(*) from public.alert_push_devices where user_id = '16000000-0000-0000-0000-000000000001'), 0::bigint, 'account deletion removes device tokens');
select * from finish();
rollback;
