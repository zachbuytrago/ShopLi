-- Triggers: profile on sign-up, product stamps and history, and data-integrity guards.

-- A profile row for every new auth user; display name comes from sign-up metadata.
create function private.handle_new_user()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(
      nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''),
      nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
      'Member'
    )
  );
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

-- Products: normalise barcode, stamp price changes, bump modified_at, compute tingi cost,
-- and clear the low-stock flag when stock goes up.
create function private.products_before_write()
returns trigger
language plpgsql set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  new.barcode := nullif(btrim(new.barcode), '');
  new.modified_at := now();

  if tg_op = 'INSERT' then
    new.updated_by := v_uid;
    new.updated_at := now();
  else
    if new.store_id is distinct from old.store_id then
      raise exception 'A product cannot move to another store' using errcode = '23514';
    end if;
    if new.selling_price is distinct from old.selling_price
       or new.cost_price is distinct from old.cost_price then
      new.updated_by := v_uid;
      new.updated_at := now();
    else
      new.updated_by := old.updated_by;
      new.updated_at := old.updated_at;
    end if;
    if new.stock > old.stock then
      new.low_stock_flag := false;
    end if;
  end if;

  -- Tingi: cost per piece = pack cost / pieces per pack, rounded half-up to 2 decimals
  if new.pieces_per_pack is not null and new.pack_cost is not null
     and (tg_op = 'INSERT'
          or new.pack_cost is distinct from old.pack_cost
          or new.pieces_per_pack is distinct from old.pieces_per_pack) then
    new.cost_price := round(new.pack_cost / new.pieces_per_pack, 2);
  end if;
  return new;
end;
$$;
create trigger products_before_write before insert or update on public.products
  for each row execute function private.products_before_write();

-- Price history and stock history. Stock reason comes from the shopli.stock_reason setting that
-- checkout() and restock() set for their own transaction; anything else is a 'correction'.
create function private.products_after_write()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_reason text := coalesce(nullif(current_setting('shopli.stock_reason', true), ''), 'correction');
begin
  if tg_op = 'UPDATE' then
    if new.selling_price is distinct from old.selling_price then
      insert into public.price_history (store_id, product_id, price_type, old_price, new_price, changed_by)
      values (new.store_id, new.id, 'selling', old.selling_price, new.selling_price, v_uid);
    end if;
    if new.cost_price is distinct from old.cost_price then
      insert into public.price_history (store_id, product_id, price_type, old_price, new_price, changed_by)
      values (new.store_id, new.id, 'cost', old.cost_price, new.cost_price, v_uid);
    end if;
    if new.stock is distinct from old.stock then
      insert into public.stock_history (store_id, product_id, change_amount, reason, changed_by)
      values (new.store_id, new.id, new.stock - old.stock, v_reason, v_uid);
    end if;
  elsif new.stock > 0 then
    insert into public.stock_history (store_id, product_id, change_amount, reason, changed_by)
    values (new.store_id, new.id, new.stock, v_reason, v_uid);
  end if;
  return null;
end;
$$;
create trigger products_after_write after insert or update on public.products
  for each row execute function private.products_after_write();

-- A tab entry moves the customer's balance, so balance always equals the sum of entries.
create function private.tab_entry_apply()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.customers
     set credit_balance = credit_balance + new.amount
   where id = new.customer_id and store_id = new.store_id;
  return null;
end;
$$;
create trigger tab_entry_apply after insert on public.customer_tab_entries
  for each row execute function private.tab_entry_apply();

-- A category can be deleted only when no active product uses it.
create function private.categories_before_delete()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if exists (
    select 1 from public.products
    where category_id = old.id and store_id = old.store_id and not is_archived
  ) then
    raise exception 'Category is still used by active products' using errcode = '23503';
  end if;
  return old;
end;
$$;
create trigger categories_before_delete before delete on public.categories
  for each row execute function private.categories_before_delete();

-- A customer with an unpaid tab cannot be removed (past receipts keep, shown as Walk-in).
create function private.customers_before_delete()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if old.credit_balance > 0 then
    raise exception 'This customer still owes a balance' using errcode = '23503';
  end if;
  return old;
end;
$$;
create trigger customers_before_delete before delete on public.customers
  for each row execute function private.customers_before_delete();

-- A store always keeps at least one owner.
create function private.members_keep_an_owner()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if old.role = 'owner'
     and (tg_op = 'DELETE' or new.role <> 'owner')
     and not exists (
       select 1 from public.store_members
       where store_id = old.store_id and role = 'owner' and user_id <> old.user_id
     )
     and exists (select 1 from public.stores where id = old.store_id) then
    raise exception 'A store must keep at least one owner' using errcode = '23514';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;
create trigger members_keep_an_owner before update or delete on public.store_members
  for each row execute function private.members_keep_an_owner();
