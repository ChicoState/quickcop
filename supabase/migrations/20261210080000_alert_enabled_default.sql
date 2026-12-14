-- Creation-time filtering already uses created_at. The initial watermark only
-- matters after an alert has been resumed.
alter table public.product_alerts alter column enabled_since set default '-infinity'::timestamptz;
