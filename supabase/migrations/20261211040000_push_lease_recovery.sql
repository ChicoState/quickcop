-- An expired provider attempt is ambiguous and must not be sent again
-- automatically. Keep the device-level outcome visible for investigation.
create function public.recover_push_children_on_ambiguous_parent() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if old.status = 'attempting' and new.status = 'failed'
     and new.last_error_code = 'ambiguous_lease_expired' then
    update public.product_alert_push_deliveries
    set status = 'failed', last_error_code = 'ambiguous_lease_expired', lease_token = null
    where delivery_id = new.id and status = 'attempting';
    update public.product_alert_push_deliveries
    set status = 'expired', last_error_code = 'parent_attempt_expired'
    where delivery_id = new.id and status = 'queued';
  end if;
  return new;
end;
$$;
revoke all on function public.recover_push_children_on_ambiguous_parent() from public, anon, authenticated;
create trigger recover_push_children_on_ambiguous_parent
after update of status on public.product_alert_deliveries
for each row execute function public.recover_push_children_on_ambiguous_parent();
