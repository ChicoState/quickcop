-- PostgreSQL limits regular-expression repetition bounds to 255.
alter table public.alert_push_devices drop constraint alert_push_devices_expo_token_check;
alter table public.alert_push_devices add constraint alert_push_devices_expo_token_check check (
  expo_token ~ '^(ExpoPushToken|ExponentPushToken)\[[A-Za-z0-9_-]{1,255}[A-Za-z0-9_-]?\]$'
);
