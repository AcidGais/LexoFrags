-- =============================================================================
-- LexoFrag — secure Supabase schema (run once in SQL Editor on a FRESH project)
-- Model: deny-by-default. Browser can only READ via RLS (staff only).
-- Every write goes through SECURITY DEFINER functions that re-check role,
-- validate input, lock rows, and write the audit trail.
-- =============================================================================

-- ---------- TABLES -----------------------------------------------------------
create table public.profiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  name       text not null check (char_length(trim(name)) between 1 and 80),
  role       text not null check (role in ('Owner','Admin')),
  active     boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.products (
  sku           text primary key check (sku ~ '^[A-Z0-9-]{3,32}$'),
  name          text not null check (char_length(trim(name)) between 1 and 120),
  rack          text not null default '' check (char_length(rack) <= 40),
  stock         integer not null default 0 check (stock >= 0),
  line          text not null default 'Classic Edition' check (char_length(line) <= 40),
  size_ml       integer not null default 10 check (size_ml > 0),
  regular_price numeric(10,2) not null default 0 check (regular_price >= 0),
  sale_price    numeric(10,2) not null default 0 check (sale_price >= 0),
  active        boolean not null default true,
  updated_at    timestamptz not null default now()
);

create table public.orders (
  id            bigint generated always as identity primary key,
  order_no      text generated always as ('ORD-' || lpad(id::text, 5, '0')) stored,
  customer_name text not null check (char_length(trim(customer_name)) between 1 and 100),
  phone         text not null default '' check (char_length(phone) <= 30),
  address       text not null default '' check (char_length(address) <= 300),
  channel       text not null check (channel in ('TikTok Shop','COD','Direct Message','Website')),
  status        text not null default 'New' check (status in ('New','Packed','Shipped','Delivered','Cancelled')),
  notes         text not null default '' check (char_length(notes) <= 500),
  donation      numeric(10,2) not null default 0 check (donation between 0 and 1),
  total         numeric(10,2) not null default 0 check (total >= 0),
  staff         text not null default '',
  created_at    timestamptz not null default now()
);
create unique index orders_order_no_key on public.orders(order_no);
create index orders_status_idx on public.orders(status);

create table public.order_items (
  id         bigint generated always as identity primary key,
  order_id   bigint not null references public.orders(id) on delete cascade,
  sku        text not null references public.products(sku),
  qty        integer not null check (qty between 1 and 500),
  unit_price numeric(10,2) not null check (unit_price >= 0)
);
create index order_items_order_idx on public.order_items(order_id);

create table public.stock_audit (
  id         bigint generated always as identity primary key,
  sku        text not null,
  old_stock  integer not null,
  new_stock  integer not null,
  diff       integer not null,
  actor      text not null,
  actor_id   uuid,
  reason     text not null default '',
  created_at timestamptz not null default now()
);
create index stock_audit_time_idx on public.stock_audit(created_at desc);

-- ---------- ROLE HELPERS (used by RLS + functions) ---------------------------
create function public.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and active);
$$;

create function public.is_owner() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and active and role = 'Owner');
$$;

create function public._actor() returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((select name from public.profiles where id = (select auth.uid())), 'System');
$$;

-- ---------- ROW LEVEL SECURITY (cached per-statement auth/role checks) -------
alter table public.profiles    enable row level security;
alter table public.products    enable row level security;
alter table public.orders      enable row level security;
alter table public.order_items enable row level security;
alter table public.stock_audit enable row level security;

create policy profiles_read on public.profiles    for select to authenticated using (id = (select auth.uid()) or (select public.is_owner()));
create policy products_read on public.products    for select to authenticated using ((select public.is_staff()));
create policy orders_read   on public.orders      for select to authenticated using ((select public.is_staff()));
create policy items_read    on public.order_items for select to authenticated using ((select public.is_staff()));
create policy audit_read    on public.stock_audit for select to authenticated using ((select public.is_staff()));
-- No INSERT/UPDATE/DELETE policies anywhere = browser can never write directly.

-- ---------- PUBLIC / SESSION FUNCTIONS ---------------------------------------
create function public.ping() returns boolean
language sql stable security definer set search_path = '' as $$ select true; $$;

create function public.me() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('email', (select auth.jwt()) ->> 'email', 'name', p.name, 'role', p.role)
  from public.profiles p where p.id = (select auth.uid()) and p.active;
$$;

-- Storefront catalogue: only safe columns (no rack/internal data).
create function public.public_catalog()
returns table (sku text, name text, stock int, line text, size_ml int, regular_price numeric, sale_price numeric)
language sql stable security definer set search_path = '' as $$
  select sku, name, stock, line, size_ml, regular_price, sale_price
  from public.products where active order by sku;
$$;

-- ---------- STOCK ------------------------------------------------------------
create function public.save_stock(p_sku text, p_new_stock int) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_old int;
  v_sku text := upper(trim(coalesce(p_sku, '')));
begin
  if not public.is_staff() then raise exception 'Not authorised.'; end if;
  if v_sku = '' then raise exception 'SKU is required.'; end if;
  if p_new_stock is null or p_new_stock < 0 or p_new_stock > 100000 then
    raise exception 'Stock must be between 0 and 100000.';
  end if;
  select stock into v_old from public.products where sku = v_sku and active for update;
  if not found then raise exception 'SKU not found.'; end if;
  update public.products set stock = p_new_stock, updated_at = now() where sku = v_sku;
  insert into public.stock_audit(sku, old_stock, new_stock, diff, actor, actor_id, reason)
  values (v_sku, v_old, p_new_stock, p_new_stock - v_old, public._actor(), auth.uid(), 'Manual count');
end $$;

create function public.add_product(p_sku text, p_name text, p_rack text, p_stock int, p_line text,
                                   p_size_ml int, p_regular_price numeric, p_sale_price numeric)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_sku  text := upper(trim(coalesce(p_sku, '')));
  v_name text := trim(coalesce(p_name, ''));
begin
  if not public.is_owner() then raise exception 'Owner access required.'; end if;
  if char_length(v_name) not between 1 and 120 then
    raise exception 'Product name must be between 1 and 120 characters.';
  end if;
  if coalesce(p_stock, 0) < 0 or coalesce(p_stock, 0) > 100000 then raise exception 'Invalid stock.'; end if;
  insert into public.products(sku, name, rack, stock, line, size_ml, regular_price, sale_price)
  values (v_sku, v_name, trim(coalesce(p_rack,'')), coalesce(p_stock,0),
          coalesce(p_line,'Classic Edition'), coalesce(p_size_ml,10),
          coalesce(p_regular_price,0), coalesce(p_sale_price,0));
  if coalesce(p_stock,0) > 0 then
    insert into public.stock_audit(sku, old_stock, new_stock, diff, actor, actor_id, reason)
    values (v_sku, 0, p_stock, p_stock, public._actor(), auth.uid(), 'New SKU');
  end if;
exception
  when unique_violation then raise exception 'SKU already exists.';
  when check_violation  then raise exception 'Invalid SKU data (SKU: A-Z, 0-9, dash; prices >= 0).';
end $$;

-- ---------- ORDERS (internal core; not callable from the browser) ------------
create function public._place_order(
  p_name text, p_phone text, p_address text, p_channel text, p_notes text,
  p_donation numeric, p_items jsonb, p_trust_price boolean, p_staff text, p_uid uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_id bigint; v_no text; v_total numeric(10,2) := 0;
  r record; v_stock int; v_price numeric;
  v_max_lines int := case when p_trust_price then 30 else 10 end;
  v_max_qty   int := case when p_trust_price then 500 else 25 end;
begin
  if p_channel not in ('TikTok Shop','COD','Direct Message','Website') then
    raise exception 'Invalid order channel.';
  end if;
  if char_length(trim(coalesce(p_name,''))) not between 1 and 100 then raise exception 'Customer name is required.'; end if;
  if char_length(coalesce(p_phone,'')) > 30 or char_length(coalesce(p_address,'')) > 300
     or char_length(coalesce(p_notes,'')) > 500 then raise exception 'A field is too long.'; end if;
  if coalesce(p_donation,0) < 0 or coalesce(p_donation,0) > 1 then raise exception 'Invalid donation.'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and v_max_lines then
    raise exception 'An order needs 1 to % items.', v_max_lines;
  end if;

  insert into public.orders(customer_name, phone, address, channel, notes, donation, staff)
  values (trim(p_name), trim(coalesce(p_phone,'')), trim(coalesce(p_address,'')), p_channel,
          trim(coalesce(p_notes,'')), coalesce(p_donation,0), p_staff)
  returning id, order_no into v_id, v_no;

  -- sku order = consistent lock order (no deadlocks between concurrent orders)
  for r in
    select upper(trim(coalesce(i->>'sku',''))) as sku, (i->>'qty')::int as qty, (i->>'price')::numeric as price
    from jsonb_array_elements(p_items) i order by 1
  loop
    if r.qty is null or r.qty < 1 or r.qty > v_max_qty then
      raise exception 'Quantity per line must be between 1 and %.', v_max_qty;
    end if;
    select stock, sale_price into v_stock, v_price
      from public.products where sku = r.sku and active for update;
    if not found then raise exception 'SKU % not found.', r.sku; end if;
    if v_stock < r.qty then raise exception 'Not enough stock for % (% left).', r.sku, v_stock; end if;
    if p_trust_price and r.price is not null then
      if r.price < 0 or r.price > 100000 then raise exception 'Invalid price.'; end if;
      v_price := r.price;                    -- owner may discount; public NEVER sets price
    end if;
    update public.products set stock = stock - r.qty, updated_at = now() where sku = r.sku;
    insert into public.order_items(order_id, sku, qty, unit_price) values (v_id, r.sku, r.qty, v_price);
    insert into public.stock_audit(sku, old_stock, new_stock, diff, actor, actor_id, reason)
    values (r.sku, v_stock, v_stock - r.qty, -r.qty, p_staff, p_uid, 'Order ' || v_no);
    v_total := v_total + r.qty * v_price;
  end loop;

  update public.orders set total = v_total + coalesce(p_donation,0) where id = v_id;
  return v_no;
end $$;

create function public.create_order(p_customer_name text, p_phone text, p_address text,
                                    p_channel text, p_notes text, p_items jsonb)
returns text language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_owner() then raise exception 'Owner access required.'; end if;
  return public._place_order(p_customer_name, p_phone, p_address, p_channel, p_notes,
                             0, p_items, true, public._actor(), auth.uid());
end $$;

-- Storefront checkout: price comes from the database, never from the browser.
create function public.place_public_order(p_customer_name text, p_phone text, p_address text,
                                          p_notes text, p_donation numeric, p_items jsonb)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_phone   text := trim(coalesce(p_phone, ''));
  v_address text := trim(coalesce(p_address, ''));
begin
  if char_length(v_phone) not between 7 and 30 or v_phone !~ '^[0-9+() -]+$' then
    raise exception 'Please enter a valid phone number.';
  end if;
  if char_length(v_address) not between 5 and 300 then
    raise exception 'Please enter a valid delivery address.';
  end if;
  -- global throttle so a bot cannot drain stock with junk orders
  if (select count(*) from public.orders
      where channel = 'Website' and status = 'New' and created_at > now() - interval '1 hour') >= 30 then
    raise exception 'We are receiving many orders right now. Please try again shortly.';
  end if;
  return public._place_order(p_customer_name, v_phone, v_address, 'Website', p_notes,
                             p_donation, p_items, false, 'Online Storefront', null);
end $$;

create function public.set_order_status(p_id bigint, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare o public.orders%rowtype; r record; v_new int;
begin
  if not public.is_staff() then raise exception 'Not authorised.'; end if;
  select * into o from public.orders where id = p_id for update;
  if not found then raise exception 'Order not found.'; end if;
  if o.status = 'Cancelled' then raise exception 'Cancelled orders cannot be changed.'; end if;

  if p_status = 'Cancelled' then
    if not public.is_owner() then raise exception 'Owner access required to cancel orders.'; end if;
    if o.status = 'Delivered' then raise exception 'Delivered orders cannot be cancelled.'; end if;
    for r in select sku, qty from public.order_items where order_id = p_id order by sku loop
      update public.products set stock = stock + r.qty, updated_at = now()
        where sku = r.sku returning stock into v_new;
      insert into public.stock_audit(sku, old_stock, new_stock, diff, actor, actor_id, reason)
      values (r.sku, v_new - r.qty, v_new, r.qty, public._actor(), auth.uid(), 'Cancelled ' || o.order_no);
    end loop;
  elsif not ((o.status = 'New' and p_status = 'Packed') or (o.status = 'Packed' and p_status = 'Shipped')
          or (o.status = 'Shipped' and p_status = 'Delivered')) then
    raise exception 'Invalid status change.';
  end if;
  update public.orders set status = p_status where id = p_id;
end $$;

-- ---------- PRIVILEGES (lock everything, then open only what is needed) ------
alter default privileges in schema public revoke all on tables    from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

revoke all on all tables    in schema public from public, anon, authenticated;
revoke all on all sequences in schema public from public, anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;

grant usage on schema public to anon, authenticated;
grant select on public.profiles, public.products, public.orders, public.order_items, public.stock_audit to authenticated;

grant execute on function public.ping(), public.public_catalog(),
  public.place_public_order(text,text,text,text,numeric,jsonb) to anon, authenticated;
grant execute on function public.me(), public.is_staff(), public.is_owner(),
  public.save_stock(text,int),
  public.add_product(text,text,text,int,text,int,numeric,numeric),
  public.create_order(text,text,text,text,text,jsonb),
  public.set_order_status(bigint,text) to authenticated;

-- ---------- SEED: real catalogue --------------------------------------------
insert into public.products(sku,name,rack,stock,line,size_ml,regular_price,sale_price) values
('LF-10C-MIX','Mix Fruit (Classic 10ml)','Rack A1',20,'Classic Edition',10,9.90,4.95),
('LF-10C-VAN','Vanilla Ice (Classic 10ml)','Rack A2',20,'Classic Edition',10,9.90,4.95),
('LF-10C-GUM','Sweet Gummy (Classic 10ml)','Rack A3',20,'Classic Edition',10,9.90,4.95),
('LF-10D-APL','Dark Apple (Deluxe 10ml)','Rack B1',20,'Deluxe Edition',10,12.90,11.40),
('LF-10D-SAK','Snowy Sakura (Deluxe 10ml)','Rack B2',20,'Deluxe Edition',10,12.90,11.40),
('LF-10D-FRO','Frosty Dew (Deluxe 10ml)','Rack B3',20,'Deluxe Edition',10,12.90,11.40),
('LF-50S-SEA','Breezy Sea (Signature 50ml)','Rack C1',10,'Signature',50,26.99,15.34),
('LF-50S-MIX','Mix Fruit (Signature 50ml)','Rack C2',10,'Signature',50,26.99,15.34),
('LF-50S-GUM','Sweet Gummy (Signature 50ml)','Rack C3',10,'Signature',50,26.99,15.34),
('LF-50S-VAN','Vanilla Ice (Signature 50ml)','Rack C4',10,'Signature',50,26.99,15.34),
('LF-50S-FLO','Warm Floral (Signature 50ml)','Rack C5',10,'Signature',50,26.99,15.34),
('LF-50D-APL','Dark Apple (Deluxe 50ml)','Rack D1',10,'Deluxe Edition',50,29.90,28.40),
('LF-50D-SAK','Snowy Sakura (Deluxe 50ml)','Rack D2',10,'Deluxe Edition',50,29.90,28.40),
('LF-50D-FRO','Frosty Dew (Deluxe 50ml)','Rack D3',10,'Deluxe Edition',50,29.90,28.40);

-- ---------- AFTER RUNNING: create your two users ------------------------------
-- 1) Dashboard > Authentication > Users > Add user (tick "Auto Confirm").
-- 2) Copy each user's UUID, then run (replace the UUIDs):
-- insert into public.profiles(id,name,role) values
--   ('OWNER-UUID-HERE','Encik Saif','Owner'),
--   ('STAFF-UUID-HERE','Storeroom Staff','Admin');
