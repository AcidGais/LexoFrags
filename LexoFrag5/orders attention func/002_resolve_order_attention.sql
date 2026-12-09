-- OPTIONAL: powers the "Mark resolved" button. Run after 001_tiktok_integration.sql. Re-runnable.
-- Any active staff member (Owner or Admin) can clear the flag; the note stays as history.
-- To make it Owner-only, change is_staff() to is_owner().
create or replace function public.resolve_order_attention(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_staff() then raise exception 'Not authorised.'; end if;
  update public.orders set needs_attention = false where id = p_id;
  if not found then raise exception 'Order not found.'; end if;
end $$;

revoke all on function public.resolve_order_attention(bigint) from public, anon, authenticated;
grant execute on function public.resolve_order_attention(bigint) to authenticated;
