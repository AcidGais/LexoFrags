-- =============================================================================
-- LexoFrag x TikTok Shop — migration 001
-- Run ONCE in Supabase SQL Editor, AFTER lexofrag_supabase.sql. Re-runnable.
-- Adds: order/product link columns, token + stock-queue tables (locked down),
--       a trigger that queues stock changes, and the server-only order ingester.
-- Nothing here is callable from the browser (anon/authenticated are revoked).
-- =============================================================================

-- ---------- 1. Link columns --------------------------------------------------
alter table public.orders
  add column if not exists external_order_id text,
  add column if not exists needs_attention   boolean not null default false,
  add column if not exists attention_note    text    not null default '';

create unique index if not exists orders_external_order_id_key
  on public.orders(external_order_id) where external_order_id is not null;

alter table public.products
  add column if not exists tiktok_product_id text,
  add column if not exists tiktok_sku_id     text;

create unique index if not exists products_tiktok_sku_key
  on public.products(tiktok_sku_id) where tiktok_sku_id is not null;

-- ---------- 2. Server-only tables (RLS on, NO policies = browser cannot touch) -
create table if not exists public.tiktok_shops (
  shop_id            text primary key,
  shop_cipher        text not null,
  shop_name          text not null default '',
  region             text not null default '',
  warehouse_id       text,
  access_token       text not null,
  refresh_token      text not null,
  access_expires_at  timestamptz not null,
  refresh_expires_at timestamptz,
  last_reconcile_at  timestamptz not null default now() - interval '1 day',
  updated_at         timestamptz not null default now()
);

create table if not exists public.tiktok_stock_queue (
  sku        text primary key references public.products(sku) on delete cascade,
  queued_at  timestamptz not null default now(),
  last_error text not null default ''
);

alter table public.tiktok_shops       enable row level security;
alter table public.tiktok_stock_queue enable row level security;
revoke all on public.tiktok_shops, public.tiktok_stock_queue from public, anon, authenticated;
grant select, insert, update, delete on public.tiktok_shops, public.tiktok_stock_queue to service_role;

-- ---------- 3. Queue a push whenever a mapped product's stock changes ----------
-- Fires for scans, website orders, cancels AND TikTok orders, because they all
-- update products.stock.
create or replace function public._tiktok_queue_stock() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.tiktok_sku_id is not null and new.stock is distinct from old.stock then
    insert into public.tiktok_stock_queue(sku) values (new.sku)
    on conflict (sku) do update set queued_at = now(), last_error = '';
  end if;
  return new;
end $$;

drop trigger if exists trg_tiktok_queue_stock on public.products;
create trigger trg_tiktok_queue_stock
  after update of stock on public.products
  for each row execute function public._tiktok_queue_stock();

-- ---------- 4. Ingest one TikTok order (called by the Edge Functions only) -----
-- * Idempotent: the same order id + status is a no-op, so webhook retries are safe.
-- * Never rejects a paid TikTok order: if stock is short or a SKU is unknown the
--   order is still saved and flagged needs_attention for the owner to resolve.
-- * Order items store only what was actually deducted, so cancelling restores
--   exactly that (same rule as set_order_status).
create or replace function public.ingest_tiktok_order(
  p_external_id text, p_status text, p_name text, p_phone text, p_address text,
  p_note text, p_total numeric, p_items jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  o public.orders%rowtype; r record;
  v_local text; v_id bigint; v_no text;
  v_stock int; v_take int; v_new int; v_attn text := '';
  v_old_rank int; v_new_rank int;
begin
  if p_external_id is null or btrim(p_external_id) = '' then
    raise exception 'Missing TikTok order id.';
  end if;

  -- TikTok status -> LexoFrag status. UNPAID / unknown -> NULL (ignored).
  v_local := case upper(coalesce(p_status, ''))
    when 'AWAITING_SHIPMENT'    then 'New'
    when 'ON_HOLD'              then 'New'
    when 'AWAITING_COLLECTION'  then 'Packed'
    when 'PARTIALLY_SHIPPING'   then 'Shipped'
    when 'IN_TRANSIT'           then 'Shipped'
    when 'DELIVERED'            then 'Delivered'
    when 'COMPLETED'            then 'Delivered'
    when 'CANCELLED'            then 'Cancelled'
    else null end;

  select * into o from public.orders where external_order_id = p_external_id for update;

  -- ---- existing order: status change only ---------------------------------
  if found then
    if o.status = 'Cancelled' or v_local is null or v_local = o.status then
      return jsonb_build_object('action', 'unchanged', 'order_no', o.order_no);
    end if;
    if v_local <> 'Cancelled' then
      v_old_rank := case o.status when 'New' then 1 when 'Packed' then 2 when 'Shipped' then 3 else 4 end;
      v_new_rank := case v_local  when 'New' then 1 when 'Packed' then 2 when 'Shipped' then 3 else 4 end;
      if v_new_rank <= v_old_rank then   -- out-of-order webhook: never go backwards
        return jsonb_build_object('action', 'unchanged', 'order_no', o.order_no);
      end if;
    else
      for r in select sku, qty from public.order_items where order_id = o.id order by sku loop
        update public.products set stock = stock + r.qty, updated_at = now()
          where sku = r.sku returning stock into v_new;
        insert into public.stock_audit(sku, old_stock, new_stock, diff, actor, reason)
        values (r.sku, v_new - r.qty, v_new, r.qty, 'TikTok Sync', 'TikTok cancelled ' || o.order_no);
      end loop;
    end if;
    update public.orders set status = v_local where id = o.id;
    return jsonb_build_object('action', 'updated', 'order_no', o.order_no, 'status', v_local);
  end if;

  -- ---- new order -----------------------------------------------------------
  if v_local is null or v_local = 'Cancelled' then
    return jsonb_build_object('action', 'ignored', 'status', coalesce(p_status, ''));
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'TikTok order has no items.';
  end if;

  insert into public.orders(customer_name, phone, address, channel, status, notes, total, staff, external_order_id)
  values (left(coalesce(nullif(btrim(p_name), ''), 'TikTok buyer'), 100),
          left(coalesce(p_phone, ''), 30), left(coalesce(p_address, ''), 300),
          'TikTok Shop', v_local, left(coalesce(p_note, ''), 500), 0, 'TikTok Sync', p_external_id)
  returning id, order_no into v_id, v_no;

  for r in
    select upper(btrim(coalesce(i->>'sku', ''))) as sku, (i->>'qty')::int as qty, (i->>'price')::numeric as price
    from jsonb_array_elements(p_items) i order by 1
  loop
    continue when r.qty is null or r.qty < 1;
    select stock into v_stock from public.products where sku = r.sku for update;
    if not found then
      v_attn := v_attn || 'Unknown SKU ' || case when r.sku = '' then '(blank)' else r.sku end || '. ';
      continue;
    end if;
    v_take := least(v_stock, r.qty, 500);
    if v_take < r.qty then
      v_attn := v_attn || 'Short ' || r.sku || ': needed ' || r.qty || ', had ' || v_stock || '. ';
    end if;
    if v_take > 0 then
      update public.products set stock = stock - v_take, updated_at = now() where sku = r.sku;
      insert into public.order_items(order_id, sku, qty, unit_price)
      values (v_id, r.sku, v_take, greatest(coalesce(r.price, 0), 0));
      insert into public.stock_audit(sku, old_stock, new_stock, diff, actor, reason)
      values (r.sku, v_stock, v_stock - v_take, -v_take, 'TikTok Sync', 'TikTok order ' || v_no);
    end if;
  end loop;

  update public.orders
     set total = greatest(coalesce(p_total, 0), 0),
         needs_attention = (v_attn <> ''),
         attention_note = left(v_attn, 500)
   where id = v_id;

  return jsonb_build_object('action', 'created', 'order_no', v_no, 'needs_attention', v_attn <> '');
end $$;

-- ---------- 5. Privileges: server only -----------------------------------------
revoke all on function public._tiktok_queue_stock() from public, anon, authenticated;
revoke all on function public.ingest_tiktok_order(text,text,text,text,text,text,numeric,jsonb)
  from public, anon, authenticated;
grant execute on function public.ingest_tiktok_order(text,text,text,text,text,text,numeric,jsonb) to service_role;

-- ---------- 6. OPTIONAL, run later (see SETUP.md step 9) ------------------------
-- First push of ALL mapped stock to TikTok. Only do this once your LexoFrag
-- stock numbers are REAL (the seed data uses placeholder quantities).
-- insert into public.tiktok_stock_queue(sku)
--   select sku from public.products where tiktok_sku_id is not null
--   on conflict (sku) do update set queued_at = now();
