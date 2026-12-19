-- ShopLi: sell by weight (kg, g, L) as well as by the piece
-- Review first. Nothing here has been run.
--
-- A product gets a unit. 'pc' (the default) behaves exactly as today: whole numbers only.
-- Any other unit allows up to 3 decimals, so 0.25 kg of rice is possible. The selling price is
-- then the price per 1 unit (per kg). Stock is counted in the same unit.

-- 1. The unit, on products
alter table public.products
  add column unit text not null default 'pc' check (unit in ('pc', 'kg', 'g', 'L', 'mL'));
grant update (unit) on public.products to authenticated;

-- 2. Stock and quantities can now have decimals
alter table public.products alter column stock type numeric(12,3);
alter table public.stock_history alter column change_amount type numeric(12,3);
alter table public.sale_items alter column quantity type numeric(12,3);

-- 3. Restock: quantity can have decimals (the old integer version is replaced)
drop function public.restock(uuid, integer, text, numeric);
create function public.restock(
  p_product_id uuid, p_quantity numeric, p_unit text default 'pieces', p_pack_cost numeric default null)
returns numeric
language plpgsql security definer set search_path = ''
as $$
declare
  v_p public.products%rowtype;
  v_pieces numeric;
begin
  if p_unit not in ('pieces', 'packs') then
    raise exception 'Unit must be pieces or packs' using errcode = '22023';
  end if;
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'Quantity must be more than 0' using errcode = '22023';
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
  if v_p.unit = 'pc' and v_pieces <> trunc(v_pieces) then
    raise exception 'This product is sold by the piece, so use a whole number' using errcode = '22023';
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
revoke all on function public.restock(uuid, numeric, text, numeric) from public, anon;
grant execute on function public.restock(uuid, numeric, text, numeric) to authenticated;

-- 4. Checkout: same as before, but quantities may have decimals for products sold by weight,
--    and each line total is rounded to the cent before the lines are added up.
create or replace function public.checkout(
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
    -- up to 3 decimals (0.25 kg); products sold by the piece are checked for whole numbers further down
    if coalesce(v_el ->> 'quantity', '') !~ '^[0-9]{1,6}(\.[0-9]{1,3})?$' or (v_el ->> 'quantity')::numeric <= 0 then
      raise exception 'Quantity must be more than 0' using errcode = '22023';
    end if;
  end loop;

  -- 3. lock the store row (receipt counter), then the product rows in id order
  select * into v_store from public.stores where id = p_store_id for update;

  select count(distinct (e ->> 'product_id')::uuid) into v_distinct from jsonb_array_elements(p_items) e;

  for r in
    select p.id, p.name, p.selling_price, p.cost_price, p.stock, p.is_archived, p.unit, q.qty
    from public.products p
    join (
      select (e ->> 'product_id')::uuid as pid, sum((e ->> 'quantity')::numeric) as qty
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
    if r.unit = 'pc' and r.qty <> trunc(r.qty) then
      raise exception 'Product "%" is sold by the piece, so the quantity must be a whole number', r.name
        using errcode = '22023';
    end if;
    if r.qty > r.stock then
      raise exception 'Not enough stock for "%": % left, % requested', r.name, r.stock, r.qty
        using errcode = '22023';
    end if;
    v_subtotal := v_subtotal + round(r.selling_price * r.qty, 2);
    v_lines := v_lines || jsonb_build_object(
      'product_id', r.id, 'name', r.name, 'qty', r.qty,
      'unit_price', r.selling_price, 'unit_cost', r.cost_price,
      'line_total', round(r.selling_price * r.qty, 2));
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
  select v_sale, p_store_id, (l ->> 'product_id')::uuid, l ->> 'name', (l ->> 'qty')::numeric,
         (l ->> 'unit_price')::numeric, (l ->> 'unit_cost')::numeric, (l ->> 'line_total')::numeric
  from jsonb_array_elements(v_lines) l;

  -- 7. lower stock; the products trigger writes the stock_history rows with reason 'sale'
  perform set_config('shopli.stock_reason', 'sale', true);
  update public.products p
     set stock = p.stock - (l ->> 'qty')::numeric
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
