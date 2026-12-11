begin;
select plan(7);
insert into auth.users (id, raw_user_meta_data) values
  ('15000000-0000-0000-0000-000000000001', '{"username":"quiet_test_one"}'),
  ('15000000-0000-0000-0000-000000000002', '{"username":"quiet_test_two"}');
insert into public.alert_quiet_hours (user_id, time_zone, push_start_minute, push_end_minute) values
  ('15000000-0000-0000-0000-000000000001', 'America/Los_Angeles', 1320, 420),
  ('15000000-0000-0000-0000-000000000002', 'UTC', null, null);
select ok(not has_table_privilege('anon', 'public.alert_quiet_hours', 'select'), 'anonymous clients cannot read quiet hours');
select ok(not has_table_privilege('authenticated', 'public.alert_quiet_hours', 'update'), 'clients cannot directly change quiet hours');
select throws_ok($$update public.alert_quiet_hours set time_zone = 'Not/A_Zone' where user_id = '15000000-0000-0000-0000-000000000001'$$, '23514', null, 'invalid time zones are rejected');
select throws_ok($$update public.alert_quiet_hours set push_end_minute = null where user_id = '15000000-0000-0000-0000-000000000001'$$, '23514', null, 'incomplete time ranges are rejected');
select throws_ok($$update public.alert_quiet_hours set push_end_minute = push_start_minute where user_id = '15000000-0000-0000-0000-000000000001'$$, '23514', null, 'zero-length time ranges are rejected');
set local role authenticated;
select set_config('request.jwt.claim.sub', '15000000-0000-0000-0000-000000000001', true);
select is((select count(*) from public.alert_quiet_hours), 1::bigint, 'user sees only their own settings');
select is((select time_zone from public.alert_quiet_hours), 'America/Los_Angeles'::text, 'visible settings belong to the signed-in user');
reset role;
select * from finish();
rollback;
