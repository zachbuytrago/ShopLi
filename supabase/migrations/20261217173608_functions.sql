-- Database functions. Anything that touches money, stock or membership runs here, in Postgres.
-- All are SECURITY DEFINER with an empty search_path, check the caller's role themselves,
-- and are callable only by signed-in users.

-- 6 random digits, unique among stores.
create function private.generate_invite_code()
returns text
language plpgsql volatile set search_path = ''
as $$
declare
  v_code text;
begin
  loop
    v_code := lpad((floor(random() * 1000000))::int::text, 6, '0');
    exit when not exists (select 1 from public.stores where invite_code = v_code);
  end loop;
  return v_code;
end;
$$;

-- Create a store; the caller becomes its Owner.
create function public.create_store(p_name text, p_tagline text default null)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_store uuid;
begin
  if v_uid is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if p_name is null or length(btrim(p_name)) = 0 then
    raise exception 'Store name is required' using errcode = '22023';
  end if;
  insert into public.stores (name, tagline, invite_code)
  values (btrim(p_name), nullif(btrim(p_tagline), ''), private.generate_invite_code())
  returning id into v_store;
  insert into public.store_members (store_id, user_id, role) values (v_store, v_uid, 'owner');
  return v_store;
end;
$$;

-- Join a store with its 6-digit code, as a Cashier. 10 wrong codes in an hour locks joining for that hour.
create function public.join_store(p_code text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_store uuid;
begin
  if v_uid is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if (select count(*) from private.join_attempts
      where user_id = v_uid and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'Too many wrong codes. Try again in an hour.' using errcode = '53400';
  end if;
  select id into v_store from public.stores where invite_code = btrim(p_code);
  if v_store is null then
    insert into private.join_attempts (user_id) values (v_uid);
    -- Return null (not an error) so the failed-attempt row is kept; the app shows "Invalid code".
    return null;
  end if;
  insert into public.store_members (store_id, user_id, role)
  values (v_store, v_uid, 'cashier')
  on conflict (store_id, user_id) do nothing;
  return v_store;
end;
$$;

-- Owner only: read the current invite code.
create function public.get_invite_code(p_store_id uuid)
returns text
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_code text;
begin
  if not private.is_member(p_store_id, array['owner']::public.member_role[]) then
    raise exception 'Only the owner can see the invite code' using errcode = '42501';
  end if;
  select invite_code into v_code from public.stores where id = p_store_id;
  return v_code;
end;
$$;

-- Owner only: replace the invite code; the old one stops working at once.
create function public.regenerate_invite_code(p_store_id uuid)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_code text;
begin
  if not private.is_member(p_store_id, array['owner']::public.member_role[]) then
    raise exception 'Only the owner can change the invite code' using errcode = '42501';
  end if;
  v_code := private.generate_invite_code();
  update public.stores set invite_code = v_code where id = p_store_id;
  return v_code;
end;
$$;

-- Anyone in the store: mark or unmark an item as running low.
create function public.set_low_stock_flag(p_product_id uuid, p_flag boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_store uuid;
begin
  select store_id into v_store from public.products where id = p_product_id;
  if v_store is null or not private.is_member(v_store) then
    raise exception 'Product not found' using errcode = '42501';
  end if;
  update public.products set low_stock_flag = coalesce(p_flag, false) where id = p_product_id;
end;
$$;

-- Owner / Co-Manager: change one price with a stale-edit check.
-- p_expected is the price the app showed. If someone changed it meanwhile and p_force is false,
-- nothing is written and the result says who changed it, to what and when.
create function public.set_price(
  p_product_id uuid, p_expected numeric, p_new numeric,
  p_price_type text default 'selling', p_force boolean default false)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_p public.products%rowtype;
  v_current numeric(12,2);
  v_who text;
  v_new numeric(12,2) := round(p_new, 2);
begin
  if p_price_type not in ('selling', 'cost') then
    raise exception 'Price type must be selling or cost' using errcode = '22023';
  end if;
  if v_new is null or v_new < 0 then
    raise exception 'Price cannot be negative' using errcode = '23514';
  end if;
  select * into v_p from public.products where id = p_product_id for update;
  if v_p.id is null or not private.is_member(v_p.store_id, array['owner', 'co_manager']::public.member_role[]) then
    raise exception 'Not allowed to change prices' using errcode = '42501';
  end if;
  v_current := case when p_price_type = 'selling' then v_p.selling_price else v_p.cost_price end;
  if not coalesce(p_force, false) and v_current is distinct from round(p_expected, 2) then
    select display_name into v_who from public.profiles where id = v_p.updated_by;
    return jsonb_build_object('ok', false, 'conflict', true, 'current_price', v_current,
      'updated_by_name', v_who, 'updated_at', v_p.updated_at);
  end if;
  if p_price_type = 'selling' then
    update public.products set selling_price = v_new where id = p_product_id;
  else
    update public.products set cost_price = v_new where id = p_product_id;
  end if;
  return jsonb_build_object('ok', true, 'conflict', false, 'current_price', v_new);
end;
$$;

-- Owner / Co-Manager: add received stock, in pieces or in packs. Returns the new stock.
create function public.restock(
  p_product_id uuid, p_quantity integer, p_unit text default 'pieces', p_pack_cost numeric default null)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_p public.products%rowtype;
  v_pieces integer;
begin
  if p_unit not in ('pieces', 'packs') then
    raise exception 'Unit must be pieces or packs' using errcode = '22023';
  end if;
  if p_quantity is null or p_quantity < 1 then
    raise exception 'Quantity must be at least 1' using errcode = '22023';
  end if;
  select * into v_p from public.products where id = p_product_id for update;
  if v_p.id is null or not private.is_member(v_p.store_id, array['owner', 'co_manager']::public.member_role[]) then
    raise exception 'Not allowed to restock' using errcode = '42501';
  end if;
  if v_p.is_archived then
    raise exception 'Archived products cannot be restocked' using errcode = '22023';
  end if;
  if p_unit = 'packs' then
    if v_p.pieces_per_pack is null then
      raise exception 'This product has no pieces-per-pack set' using errcode = '22023';
    end if;
    v_pieces := p_quantity * v_p.pieces_per_pack;
  else
    v_pieces := p_quantity;
  end if;
  perform set_config('shopli.stock_reason', 'restock', true);
  update public.products
     set stock = stock + v_pieces,
         pack_cost = coalesce(p_pack_cost, pack_cost)
   where id = p_product_id
  returning stock into v_pieces;
  perform set_config('shopli.stock_reason', '', true);
  return v_pieces;
end;
$$;

-- Owner / Co-Manager: record a payment against a customer's tab (cannot exceed what is owed).
create function public.record_tab_payment(p_customer_id uuid, p_amount numeric)
returns numeric
language plpgsql security definer set search_path = ''
as $$
declare
  v_c public.customers%rowtype;
  v_amount numeric(12,2) := round(p_amount, 2);
begin
  select * into v_c from public.customers where id = p_customer_id for update;
  if v_c.id is null or not private.is_member(v_c.store_id, array['owner', 'co_manager']::public.member_role[]) then
    raise exception 'Not allowed to record payments' using errcode = '42501';
  end if;
  if v_amount is null or v_amount <= 0 then
    raise exception 'Payment must be more than zero' using errcode = '22023';
  end if;
  if v_amount > v_c.credit_balance then
    raise exception 'Payment is more than the balance owed' using errcode = '22023';
  end if;
  insert into public.customer_tab_entries (store_id, customer_id, amount, recorded_by)
  values (v_c.store_id, v_c.id, -v_amount, (select auth.uid()));
  return v_c.credit_balance - v_amount;
end;
$$;

-- Checkout. The app sends only product ids and quantities; prices, totals and stock come from here.
-- p_items: [{"product_id": "<uuid>", "quantity": 2}, ...]
create function public.checkout(
  p_store_id uuid,
  p_items jsonb,
  p_discount numeric default 0,
  p_payment_method public.payment_method default 'cash',
  p_amount_tendered numeric default null,
  p_customer_id uuid default null)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_role public.member_role;
  v_store public.stores%rowtype;
  v_customer public.customers%rowtype;
  v_el jsonb;
  v_distinct integer;
  v_found integer := 0;
  v_lines jsonb := '[]'::jsonb;
  v_subtotal numeric(12,2) := 0;
  v_discount numeric(12,2);
  v_tax numeric(12,2);
  v_total numeric(12,2);
  v_tendered numeric(12,2);
  v_change numeric(12,2) := 0;
  v_receipt bigint;
  v_sale uuid;
  r record;
begin
  if v_uid is null then raise exception 'Not signed in' using errcode = '28000'; end if;

  -- 1. the caller must be a member of the store
  select role into v_role from public.store_members where store_id = p_store_id and user_id = v_uid;
  if v_role is null then raise exception 'Not a member of this store' using errcode = '42501'; end if;

  -- 2. validate the cart shape
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'The cart is empty' using errcode = '22023';
  end if;
  for v_el in select * from jsonb_array_elements(p_items) loop
    if jsonb_typeof(v_el) <> 'object'
       or coalesce(v_el ->> 'product_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'Each item needs a valid product_id' using errcode = '22023';
    end if;
    if coalesce(v_el ->> 'quantity', '') !~ '^[1-9][0-9]{0,5}$' then
      raise exception 'Quantity must be a whole number of at least 1' using errcode = '22023';
    end if;
  end loop;

  -- 3. lock the store row (receipt counter), then the product rows in id order
  select * into v_store from public.stores where id = p_store_id for update;

  select count(distinct (e ->> 'product_id')::uuid) into v_distinct from jsonb_array_elements(p_items) e;

  for r in
    select p.id, p.name, p.selling_price, p.cost_price, p.stock, p.is_archived, q.qty
    from public.products p
    join (
      select (e ->> 'product_id')::uuid as pid, sum((e ->> 'quantity')::int) as qty
      from jsonb_array_elements(p_items) e group by 1
    ) q on q.pid = p.id
    where p.store_id = p_store_id
    order by p.id
    for update of p
  loop
    v_found := v_found + 1;
    if r.is_archived then
      raise exception 'Product "%" is archived', r.name using errcode = '22023';
    end if;
    if r.qty > r.stock then
      raise exception 'Not enough stock for "%": % left, % requested', r.name, r.stock, r.qty
        using errcode = '22023';
    end if;
    v_subtotal := v_subtotal + r.selling_price * r.qty;
    v_lines := v_lines || jsonb_build_object(
      'product_id', r.id, 'name', r.name, 'qty', r.qty,
      'unit_price', r.selling_price, 'unit_cost', r.cost_price,
      'line_total', r.selling_price * r.qty);
  end loop;
  if v_found <> v_distinct then
    raise exception 'One or more products were not found in this store' using errcode = '22023';
  end if;

  -- 4. totals: discount capped to [0, subtotal]; tax half-up to 2 decimals
  v_discount := least(greatest(round(coalesce(p_discount, 0), 2), 0), v_subtotal);
  v_tax := round((v_subtotal - v_discount) * v_store.tax_rate / 100, 2);
  v_total := v_subtotal - v_discount + v_tax;

  -- 5. customer and payment rules
  if p_customer_id is not null then
    select * into v_customer from public.customers
      where id = p_customer_id and store_id = p_store_id for update;
    if v_customer.id is null then
      raise exception 'Customer not found in this store' using errcode = '22023';
    end if;
  end if;

  if p_payment_method = 'cash' then
    v_tendered := round(p_amount_tendered, 2);
    if v_tendered is null or v_tendered < v_total then
      raise exception 'Cash received is less than the total' using errcode = '22023';
    end if;
    v_change := v_tendered - v_total;
  elsif p_payment_method = 'utang' then
    if v_role = 'cashier' and not v_store.allow_cashier_utang then
      raise exception 'Cashiers are not allowed to sell on utang in this store' using errcode = '42501';
    end if;
    if p_customer_id is null then
      raise exception 'Choose a customer to sell on utang' using errcode = '22023';
    end if;
    if v_total <= 0 then
      raise exception 'Nothing to charge to the tab' using errcode = '22023';
    end if;
    v_tendered := 0;
  else
    v_tendered := v_total; -- card and e-wallet are recorded as paid exactly
  end if;

  -- 6. write the sale, take the next receipt number
  v_receipt := v_store.next_receipt_no;
  update public.stores set next_receipt_no = next_receipt_no + 1 where id = p_store_id;

  insert into public.sales (store_id, receipt_no, customer_id, cashier_id, subtotal, discount, tax, total,
                            payment_method, amount_tendered, change_due)
  values (p_store_id, v_receipt, p_customer_id, v_uid, v_subtotal, v_discount, v_tax, v_total,
          p_payment_method, v_tendered, v_change)
  returning id into v_sale;

  insert into public.sale_items (sale_id, store_id, product_id, product_name, quantity, unit_price, unit_cost, line_total)
  select v_sale, p_store_id, (l ->> 'product_id')::uuid, l ->> 'name', (l ->> 'qty')::int,
         (l ->> 'unit_price')::numeric, (l ->> 'unit_cost')::numeric, (l ->> 'line_total')::numeric
  from jsonb_array_elements(v_lines) l;

  -- 7. lower stock; the products trigger writes the stock_history rows with reason 'sale'
  perform set_config('shopli.stock_reason', 'sale', true);
  update public.products p
     set stock = p.stock - (l ->> 'qty')::int
    from jsonb_array_elements(v_lines) l
   where p.id = (l ->> 'product_id')::uuid;
  perform set_config('shopli.stock_reason', '', true);

  -- 8. utang: charge the tab
  if p_payment_method = 'utang' then
    insert into public.customer_tab_entries (store_id, customer_id, amount, sale_id, recorded_by)
    values (p_store_id, p_customer_id, v_total, v_sale, v_uid);
  end if;

  return jsonb_build_object(
    'sale_id', v_sale,
    'receipt_no', v_receipt,
    'receipt_label', 'SL-' || lpad(v_receipt::text, 6, '0'),
    'subtotal', v_subtotal, 'discount', v_discount, 'tax', v_tax, 'total', v_total,
    'amount_tendered', v_tendered, 'change', v_change);
end;
$$;

-- Callable by signed-in users only.
revoke all on function private.generate_invite_code() from public, anon, authenticated;
revoke all on function public.create_store(text, text) from public, anon;
revoke all on function public.join_store(text) from public, anon;
revoke all on function public.get_invite_code(uuid) from public, anon;
revoke all on function public.regenerate_invite_code(uuid) from public, anon;
revoke all on function public.set_low_stock_flag(uuid, boolean) from public, anon;
revoke all on function public.set_price(uuid, numeric, numeric, text, boolean) from public, anon;
revoke all on function public.restock(uuid, integer, text, numeric) from public, anon;
revoke all on function public.record_tab_payment(uuid, numeric) from public, anon;
revoke all on function public.checkout(uuid, jsonb, numeric, public.payment_method, numeric, uuid) from public, anon;
grant execute on function public.create_store(text, text) to authenticated;
grant execute on function public.join_store(text) to authenticated;
grant execute on function public.get_invite_code(uuid) to authenticated;
grant execute on function public.regenerate_invite_code(uuid) to authenticated;
grant execute on function public.set_low_stock_flag(uuid, boolean) to authenticated;
grant execute on function public.set_price(uuid, numeric, numeric, text, boolean) to authenticated;
grant execute on function public.restock(uuid, integer, text, numeric) to authenticated;
grant execute on function public.record_tab_payment(uuid, numeric) to authenticated;
grant execute on function public.checkout(uuid, jsonb, numeric, public.payment_method, numeric, uuid) to authenticated;
