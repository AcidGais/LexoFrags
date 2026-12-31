-- LexoFrag order emails + checkout bot check. Run once in the Supabase SQL editor. Safe to re-run.
create extension if not exists pg_cron;
create extension if not exists pg_net;

alter table public.orders add column if not exists email text;
alter table public.orders add column if not exists carrier text;
alter table public.orders add column if not exists tracking_no text;
alter table public.orders add column if not exists paid_at timestamptz;

create table if not exists public.email_outbox (
  id bigint generated always as identity primary key,
  order_id bigint references public.orders(id) on delete cascade,
  kind text not null,
  recipient text not null,
  status text not null default 'pending' check (status in ('pending','sending','sent','failed')),
  attempts int not null default 0,
  next_try timestamptz not null default now(),
  last_error text,
  created_at timestamptz not null default now(),
  unique (order_id, kind, recipient)
);
create table if not exists public.checkout_tickets (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now()
);
create table if not exists public.app_settings (key text primary key, value text not null);
insert into public.app_settings values ('require_captcha','false') on conflict do nothing;
alter table public.email_outbox enable row level security;
alter table public.checkout_tickets enable row level security;
alter table public.app_settings enable row level security;
revoke all on public.email_outbox, public.checkout_tickets, public.app_settings from anon, authenticated;
grant all on public.email_outbox, public.checkout_tickets, public.app_settings to service_role;

create or replace function public.staff_emails() returns setof text
language sql stable security definer set search_path = '' as $$
  select u.email::text from public.profiles p join auth.users u on u.id = p.id
  where p.role in ('Owner','Admin') and u.email is not null
    and coalesce(to_jsonb(p)->>'active','true') <> 'false'
$$;

create or replace function public.queue_email(p_order bigint, p_kind text, p_to text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(trim(p_to),'') = '' then return; end if;
  -- cap per customer address so checkout cannot be used to spam someone
  if p_kind = 'order_received' and (select count(*) from public.email_outbox
      where recipient = lower(trim(p_to)) and kind = p_kind
        and created_at > now() - interval '1 day') >= 5 then return; end if;
  insert into public.email_outbox(order_id, kind, recipient)
  values (p_order, p_kind, lower(trim(p_to))) on conflict do nothing;
end $$;

create or replace function public.orders_email_trigger() returns trigger
language plpgsql security definer set search_path = '' as $$
declare o public.orders%rowtype; s text;
begin
  -- runs at commit, so total, items and email are already saved
  select * into o from public.orders where id = new.id;
  if tg_op = 'INSERT' then
    perform public.queue_email(o.id, 'order_received', o.email);
    for s in select public.staff_emails() loop
      perform public.queue_email(o.id, 'staff_new_order', s);
    end loop;
  else
    if new.status is distinct from old.status and new.status in ('Packed','Shipped','Delivered','Cancelled') then
      perform public.queue_email(o.id, lower(new.status), o.email);
    end if;
    if old.paid_at is null and new.paid_at is not null then
      perform public.queue_email(o.id, 'paid', o.email);
    end if;
  end if;
  return null;
end $$;

drop trigger if exists orders_email on public.orders;
create constraint trigger orders_email after insert or update on public.orders
  deferrable initially deferred for each row execute function public.orders_email_trigger();

create or replace function public.mark_order_paid(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_owner() then raise exception 'Owner access required.'; end if;
  update public.orders set paid_at = now() where id = p_id and paid_at is null and status <> 'Cancelled';
  if not found then raise exception 'Order cannot be marked as paid.'; end if;
end $$;

create or replace function public.claim_emails() returns setof public.email_outbox
language sql security definer set search_path = '' as $$
  update public.email_outbox set status = 'sending', attempts = attempts + 1,
         next_try = now() + attempts * interval '5 minutes' + interval '5 minutes'
  where id in (select id from public.email_outbox
               where status in ('pending','sending') and next_try <= now()
               order by id limit 10 for update skip locked)
  returning *
$$;

-- Bot check: a website order needs a one-time ticket (only once require_captcha = 'true').
create or replace function public.orders_ticket_check() returns trigger
language plpgsql security definer set search_path = '' as $$
declare t text;
begin
  if new.channel <> 'Website' or
     (select value from public.app_settings where key = 'require_captcha') <> 'true' then return new; end if;
  t := nullif(current_setting('request.headers', true), '')::json ->> 'x-checkout-ticket';
  delete from public.checkout_tickets
   where id::text = t and created_at > now() - interval '5 minutes';
  if not found then raise exception 'Security check failed. Please try again.'; end if;
  return new;
end $$;
drop trigger if exists orders_ticket on public.orders;
create trigger orders_ticket before insert on public.orders
  for each row execute function public.orders_ticket_check();

revoke execute on function public.staff_emails(), public.queue_email(bigint,text,text),
  public.orders_email_trigger(), public.claim_emails(), public.orders_ticket_check(),
  public.mark_order_paid(bigint) from public, anon, authenticated;
grant execute on function public.staff_emails(), public.queue_email(bigint,text,text), public.claim_emails() to service_role;
grant execute on function public.mark_order_paid(bigint) to authenticated;
