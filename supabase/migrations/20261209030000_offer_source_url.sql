-- Each retailer needs its own approved source; existing offers remain disabled
-- for polling until their exact store URL is configured by trusted operators.
alter table public.alert_store_offers add column source_url text;
alter table public.alert_store_offers add constraint alert_offer_source_https
  check (source_url is null or source_url ~ '^https://[^/[:space:]]+(/|$)');
