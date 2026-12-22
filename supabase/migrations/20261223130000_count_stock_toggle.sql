-- ShopLi: Count stock on or off
-- Run AFTER 20261223120000_review_fixes.sql, the whole file once, in the Supabase SQL Editor.
-- It is one transaction: if anything fails, nothing changes. No product, sale or stock number is edited.
-- Every store starts with counting ON, so nothing changes until the owner turns it off.
--
-- 1. Stores get a "Count stock" setting. Only the owner can change it (the existing stores_update rule).
-- 2. While it is off, a sale is never blocked by stock and never lowers it.
-- 3. Each sale remembers whether it lowered the stock, so voiding it puts back the right amount.

begin;

-- 1. The setting ---------------------------------------------------------------------------------

alter table public.stores add column count_stock boolean not null default true;
grant select (count_stock), update (count_stock) on public.stores to authenticated;

-- Every sale so far did lower the stock, so true is right for them too.
alter table public.sales add column stock_counted boolean not null default true;

-- 2. checkout ------------------------------------------------------------------------------------

-- Same as before except the stock check in step 3, stock_counted in step 6, and step 7.
create or replace function public.checkout(
  p_store_id uuid,
  p_items jsonb,
  p_discount numeric default 0,
  p_payment_method public.payment_method default 'cash',
  p_amount_tendered numeric default null,
  p_customer_id uuid default null,
  p_client_ref uuid default null,
  p_sold_at timestamptz default null)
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
  v_prior public.sales%rowtype;
  v_when timestamptz := now();
  v_price numeric(12,2);
  r record;
begin
  if v_uid is null then raise exception 'Not signed in' using errcode = '28000'; end if;

  -- 1. the caller must be a member of the store
  select role into v_role from public.store_members where store_id = p_store_id and user_id = v_uid;
  if v_role is null then raise exception 'Not a member of this store' using errcode = '42501'; end if;

  -- 1a. lock the store row (receipt counter) first, so two copies of the same sale wait for each other
  select * into v_store from public.stores where id = p_store_id for update;

  -- 1b. the same sale sent twice (a retry after a dropped connection) returns the first one instead of selling again
  if p_client_ref is not null then
    select * into v_prior from public.sales where store_id = p_store_id and client_ref = p_client_ref;
    if v_prior.id is not null then
      return jsonb_build_object(
        'sale_id', v_prior.id,
        'receipt_no', v_prior.receipt_no,
        'receipt_label', 'SL-' || lpad(v_prior.receipt_no::text, 6, '0'),
        'subtotal', v_prior.subtotal, 'discount', v_prior.discount, 'tax', v_prior.tax, 'total', v_prior.total,
        'amount_tendered', v_prior.amount_tendered, 'change', v_prior.change_due,
        'already_recorded', true);
    end if;
  end if;

  -- 1c. a sale made without a signal keeps the time it was made. A phone clock that runs ahead counts as "now".
  if p_sold_at is not null then
    if p_sold_at < now() - interval '30 days' then
      raise exception 'This sale is more than 30 days old, so it cannot be uploaded' using errcode = '22023';
    end if;
    v_when := least(p_sold_at, now());
  end if;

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
    if p_sold_at is not null and v_el ->> 'unit_price' is not null
       and (v_el ->> 'unit_price') !~ '^[0-9]{1,10}(\.[0-9]{1,2})?$' then
      raise exception 'The price charged is not a valid price' using errcode = '22023';
    end if;
  end loop;

  -- 3. lock the product rows in id order
  select count(distinct (e ->> 'product_id')::uuid) into v_distinct from jsonb_array_elements(p_items) e;

  for r in
    select p.id, p.name, p.selling_price, p.cost_price, p.stock, p.is_archived, p.unit, q.qty, q.charged
    from public.products p
    join (
      select (e ->> 'product_id')::uuid as pid, sum((e ->> 'quantity')::numeric) as qty,
             case when p_sold_at is not null then max((e ->> 'unit_price')::numeric) end as charged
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
    if v_store.count_stock and r.qty > r.stock then
      raise exception 'Not enough stock for "%": % left, % requested', r.name, r.stock, r.qty
        using errcode = '22023';
    end if;
    -- Online sales always use the price in the database. An offline sale may use the price the phone
    -- charged, but only if the product really had that price at some point in the last 30 days.
    v_price := r.selling_price;
    if r.charged is not null and r.charged <> r.selling_price then
      if not exists (
        select 1 from public.price_history h
        where h.product_id = r.id and h.price_type = 'selling'
          and h.created_at >= now() - interval '30 days'
          and r.charged in (h.old_price, h.new_price)
      ) then
        raise exception 'The price charged for "%" was not its price in the last 30 days', r.name using errcode = '22023';
      end if;
      v_price := r.charged;
    end if;
    v_subtotal := v_subtotal + round(v_price * r.qty, 2);
    v_lines := v_lines || jsonb_build_object(
      'product_id', r.id, 'name', r.name, 'qty', r.qty,
      'unit_price', v_price, 'unit_cost', r.cost_price,
      'line_total', round(v_price * r.qty, 2));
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
                            payment_method, amount_tendered, change_due, client_ref, created_at, uploaded_at, stock_counted)
  values (p_store_id, v_receipt, p_customer_id, v_uid, v_subtotal, v_discount, v_tax, v_total,
          p_payment_method, v_tendered, v_change, p_client_ref,
          v_when, case when p_sold_at is not null then now() end, v_store.count_stock)
  returning id into v_sale;

  insert into public.sale_items (sale_id, store_id, product_id, product_name, quantity, unit_price, unit_cost, line_total)
  select v_sale, p_store_id, (l ->> 'product_id')::uuid, l ->> 'name', (l ->> 'qty')::numeric,
         (l ->> 'unit_price')::numeric, (l ->> 'unit_cost')::numeric, (l ->> 'line_total')::numeric
  from jsonb_array_elements(v_lines) l;

  -- 7. lower stock, unless the store has turned counting off.
  --    The products trigger writes the stock_history rows with reason 'sale'.
  if v_store.count_stock then
    perform set_config('shopli.stock_reason', 'sale', true);
    update public.products p
       set stock = p.stock - (l ->> 'qty')::numeric
      from jsonb_array_elements(v_lines) l
     where p.id = (l ->> 'product_id')::uuid;
    perform set_config('shopli.stock_reason', '', true);
  end if;

  -- 8. utang: charge the tab
  if p_payment_method = 'utang' then
    insert into public.customer_tab_entries (store_id, customer_id, amount, sale_id, recorded_by, created_at)
    values (p_store_id, p_customer_id, v_total, v_sale, v_uid, v_when);
  end if;

  return jsonb_build_object(
    'sale_id', v_sale,
    'receipt_no', v_receipt,
    'receipt_label', 'SL-' || lpad(v_receipt::text, 6, '0'),
    'subtotal', v_subtotal, 'discount', v_discount, 'tax', v_tax, 'total', v_total,
    'amount_tendered', v_tendered, 'change', v_change);
end;
$$;

-- 3. void_sale -----------------------------------------------------------------------------------

-- Same as before except that stock only comes back if the sale took it.
create or replace function public.void_sale(p_sale_id uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_sale public.sales%rowtype;
  v_manager boolean;
  v_balance numeric(12,2);
  v_refund numeric(12,2) := 0;
begin
  select * into v_sale from public.sales where id = p_sale_id for update;
  if v_sale.id is null or not private.is_member(v_sale.store_id) then
    raise exception 'Sale not found' using errcode = '22023';
  end if;
  v_manager := private.is_member(v_sale.store_id, array['owner', 'co_manager']::public.member_role[]);
  if not v_manager then
    if v_sale.cashier_id is distinct from v_uid then
      raise exception 'You can only void your own sales' using errcode = '42501';
    end if;
    if v_sale.created_at < now() - interval '15 minutes' then
      raise exception 'Sales older than 15 minutes can only be voided by the owner or a co-manager'
        using errcode = '42501';
    end if;
  end if;
  if v_sale.voided_at is not null then
    raise exception 'This sale was already voided' using errcode = '22023';
  end if;

  -- put the stock back, but only if this sale took it (counting may have been off at the time).
  -- The products trigger writes stock_history rows with reason 'void'.
  if v_sale.stock_counted then
    perform set_config('shopli.stock_reason', 'void', true);
    update public.products p
       set stock = p.stock + i.qty
      from (select product_id, sum(quantity) as qty
              from public.sale_items where sale_id = v_sale.id group by product_id) i
     where p.id = i.product_id and p.store_id = v_sale.store_id;
    perform set_config('shopli.stock_reason', '', true);
  end if;

  -- utang: take the amount off the tab (never below zero, in case part was already paid off)
  if v_sale.payment_method = 'utang' and v_sale.customer_id is not null then
    select credit_balance into v_balance from public.customers
     where id = v_sale.customer_id and store_id = v_sale.store_id for update;
    v_refund := least(v_sale.total, coalesce(v_balance, 0));
    if v_refund > 0 then
      insert into public.customer_tab_entries (store_id, customer_id, amount, sale_id, recorded_by)
      values (v_sale.store_id, v_sale.customer_id, -v_refund, v_sale.id, v_uid);
    end if;
  end if;

  update public.sales set voided_at = now(), voided_by = v_uid where id = v_sale.id;

  return jsonb_build_object('sale_id', v_sale.id, 'voided', true, 'tab_reduced_by', v_refund);
end;
$$;

commit;
