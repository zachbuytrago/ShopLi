-- ShopLi: delete products (point 4) and void a sale (point 8)
-- Review first. Nothing here has been run.

-- 1. Delete products (soft delete)
-- A product that was ever sold must stay in old receipts and analytics, so "delete" hides it
-- everywhere instead of erasing the row. Deleted products are always archived too, which frees
-- their barcode for a new product.
alter table public.products
  add column is_deleted boolean not null default false;
alter table public.products
  add constraint products_deleted_is_archived check (not is_deleted or is_archived);
grant update (is_deleted) on public.products to authenticated;
-- (who may update products is unchanged: the existing products_update policy, owner and co-managers)

-- 2. Void a sale
alter table public.sales
  add column voided_at timestamptz,
  add column voided_by uuid references public.profiles (id) on delete set null;
create index sales_voided_by_idx on public.sales (voided_by);

-- Undo a sale: puts the stock back, takes it off the customer's tab if it was utang, and marks
-- the receipt VOIDED (it is kept, never deleted, so the receipt numbers have no gaps).
-- Owner and co-managers can void any sale in their store.
-- A cashier can void only their own sale, and only within 15 minutes of making it.
create function public.void_sale(p_sale_id uuid)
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

  -- put the stock back; the products trigger writes stock_history rows with reason 'void'
  perform set_config('shopli.stock_reason', 'void', true);
  update public.products p
     set stock = p.stock + i.qty
    from (select product_id, sum(quantity) as qty
            from public.sale_items where sale_id = v_sale.id group by product_id) i
   where p.id = i.product_id and p.store_id = v_sale.store_id;
  perform set_config('shopli.stock_reason', '', true);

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
revoke all on function public.void_sale(uuid) from public, anon;
grant execute on function public.void_sale(uuid) to authenticated;
