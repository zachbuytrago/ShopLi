-- ShopLi core-rules tests. Run in the Supabase SQL editor (or `supabase db query -f`).
-- Everything happens inside one transaction that is rolled back at the end, so no data is left behind.
-- Success looks like: ERROR: TESTS PASSED: <n> checks   (the "error" is the deliberate rollback).
-- Any failure shows: ERROR: TEST_FAIL: <what went wrong>
do $test$
declare
  n int := 0;
  u_owner uuid := gen_random_uuid(); u_mgr uuid := gen_random_uuid(); u_cash uuid := gen_random_uuid();
  u_other uuid := gen_random_uuid(); u_brute uuid := gen_random_uuid(); u_late uuid := gen_random_uuid();
  s_a uuid; s_b uuid; code_a text; new_code text;
  p_laptop uuid; p_mouse uuid; p_candy uuid; p_other uuid; p_arch uuid; p_pack uuid; p_dup uuid;
  c_ana uuid; cat_x uuid;
  res jsonb; cnt int; v numeric; t text; rows_changed int; ts timestamptz; who uuid;
begin
  -- users (profiles are created by the sign-up trigger)
  insert into auth.users (id, email, raw_user_meta_data) values
    (u_owner, 'owner@test.local', '{"display_name":"Mama"}'),
    (u_mgr, 'mgr@test.local', '{"display_name":"Kuya Ben"}'),
    (u_cash, 'cash@test.local', '{}'), (u_other, 'other@test.local', '{}'),
    (u_brute, 'brute@test.local', '{}'), (u_late, 'late@test.local', '{}');
  select display_name into t from public.profiles where id = u_owner;
  if t <> 'Mama' then raise exception 'TEST_FAIL: display name from sign-up metadata'; end if; n := n + 1;
  select display_name into t from public.profiles where id = u_cash;
  if t <> 'cash' then raise exception 'TEST_FAIL: display name falls back to email prefix'; end if; n := n + 1;

  perform set_config('request.jwt.claims', json_build_object('sub', u_owner, 'role', 'authenticated')::text, true); execute 'set local role authenticated';
  s_a := public.create_store('Test Store'); code_a := public.get_invite_code(s_a);
  if not coalesce(code_a ~ '^[0-9]{6}$', false) then raise exception 'TEST_FAIL: invite code is 6 digits'; end if; n := n + 1;
  update public.stores set tax_rate = 10 where id = s_a;
  insert into public.categories (store_id, name) values (s_a, 'Electronics') returning id into cat_x;
  insert into public.products (store_id, name, barcode, category_id, cost_price, selling_price, stock, low_stock_level)
    values (s_a, 'Laptop', '111', cat_x, 700, 1000, 10, 2) returning id into p_laptop;
  insert into public.products (store_id, name, barcode, cost_price, selling_price, stock)
    values (s_a, 'Mouse', '222', 10, 25, 3) returning id into p_mouse;
  insert into public.products (store_id, name, cost_price, selling_price, stock)
    values (s_a, 'Candy', 0.5, 1.01, 5) returning id into p_candy;
  insert into public.products (store_id, name, selling_price, stock, is_archived)
    values (s_a, 'Old stock', 5, 5, true) returning id into p_arch;
  insert into public.customers (store_id, name) values (s_a, 'Ana') returning id into c_ana;
  perform set_config('request.jwt.claims', json_build_object('sub', u_cash, 'role', 'authenticated')::text, true); execute 'set local role authenticated';
  perform public.join_store(code_a);
  perform set_config('request.jwt.claims', json_build_object('sub', u_mgr, 'role', 'authenticated')::text, true); execute 'set local role authenticated';
  perform public.join_store(code_a);
  perform set_config('request.jwt.claims', json_build_object('sub', u_owner, 'role', 'authenticated')::text, true); execute 'set local role authenticated';
  update public.store_members set role = 'co_manager' where store_id = s_a and user_id = u_mgr;
  execute 'reset role';
  if not coalesce((select role from public.store_members where store_id = s_a and user_id = u_cash) = 'cashier', false) then raise exception 'TEST_FAIL: joining via code makes a Cashier'; end if; n := n + 1;
  if not coalesce((select role from public.store_members where store_id = s_a and user_id = u_mgr) = 'co_manager', false) then raise exception 'TEST_FAIL: owner can promote a member'; end if; n := n + 1;
  if not coalesce((select count(*) from public.stock_history where product_id = p_laptop and change_amount = 10) = 1, false) then raise exception 'TEST_FAIL: initial stock writes stock history'; end if; n := n + 1;
  perform set_config('request.jwt.claims', json_build_object('sub', u_owner, 'role', 'authenticated')::text, true); execute 'set local role authenticated';
  res := public.checkout(s_a, jsonb_build_array(jsonb_build_object('product_id', p_laptop, 'quantity', 1), jsonb_build_object('product_id', p_mouse, 'quantity', 2)), 50, 'cash', 5000, c_ana);
  if not coalesce((res->>'subtotal')::numeric = 1050 and (res->>'discount')::numeric = 50 and (res->>'tax')::numeric = 100 and (res->>'total')::numeric = 1100, false) then raise exception 'TEST_FAIL: checkout subtotal 1050, discount 50, tax 100, total 1100'; end if; n := n + 1;
  if not coalesce((res->>'change')::numeric = 3900, false) then raise exception 'TEST_FAIL: change = 5000 - 1100'; end if; n := n + 1;
  if not coalesce(res->>'receipt_label' = 'SL-000001', false) then raise exception 'TEST_FAIL: first receipt is SL-000001'; end if; n := n + 1;
  execute 'reset role';
  if not coalesce((select stock from public.products where id = p_laptop) = 9 and (select stock from public.products where id = p_mouse) = 1, false) then raise exception 'TEST_FAIL: checkout lowers stock'; end if; n := n + 1;
  if not coalesce((select count(*) from public.sale_items where sale_id = (res->>'sale_id')::uuid) = 2, false) then raise exception 'TEST_FAIL: one sale item per product'; end if; n := n + 1;
  if not coalesce((select count(*) from public.stock_history where reason = 'sale' and product_id in (p_laptop, p_mouse)) = 2, false) then raise exception 'TEST_FAIL: stock history rows for the sale'; end if; n := n + 1;
  if not coalesce((select customer_id from public.sales where id = (res->>'sale_id')::uuid) = c_ana, false) then raise exception 'TEST_FAIL: sale keeps the customer'; end if; n := n + 1;
  perform set_config('request.jwt.claims', json_build_object('sub', u_owner, 'role', 'authenticated')::text, true); execute 'set local role authenticated';
  res := public.checkout(s_a, jsonb_build_array(jsonb_build_object('product_id', p_laptop, 'quantity', 1, 'price', 1)), 0, 'cash', 5000);
  if not coalesce((res->>'subtotal')::numeric = 1000, false) then raise exception 'TEST_FAIL: client-sent prices are ignored'; end if; n := n + 1;
  if not coalesce(res->>'receipt_label' = 'SL-000002', false) then raise exception 'TEST_FAIL: receipt numbers count up'; end if; n := n + 1;
  begin
    perform public.checkout(s_a, jsonb_build_array(jsonb_build_object('product_id', p_mouse, 'quantity', 4)), 0, 'cash', 5000);
    raise exception 'TEST_FAIL: expected an error but none was raised: overselling is rejected';
  exception when others then
    if sqlerrm like 'TEST_FAIL:%' then raise; end if;
    if sqlerrm not ilike '%Not enough stock%' then raise exception 'TEST_FAIL: overselling is rejected: wrong error: %', sqlerrm; end if;
    n := n + 1;
  end;
  begin
    perform public.checkout(s_a, jsonb_build_array(jsonb_build_object('product_id', p_laptop, 'quantity', 1)), 0, 'cash', 10);
    raise exception 'TEST_FAIL: expected an error but none was raised: short cash is rejected';
  exception when others then
    if sqlerrm like 'TEST_FAIL:%' then raise; end if;
    if sqlerrm not ilike '%Cash received is less%' then raise exception 'TEST_FAIL: short cash is rejected: wrong error: %', sqlerrm; end if;
    n := n + 1;
  end;
  begin
    perform public.checkout(s_a, '[]'::jsonb, 0, 'cash', 5000);
    raise exception 'TEST_FAIL: expected an error but none was raised: empty cart is rejected';
  exception when others then
    if sqlerrm like 'TEST_FAIL:%' then raise; end if;
    if sqlerrm not ilike '%cart is empty%' then raise exception 'TEST_FAIL: empty cart is rejected: wrong error: %', sqlerrm; end if;
    n := n + 1;
  end;
  begin
    perform public.checkout(s_a, jsonb_build_array(jsonb_build_object('product_id', p_laptop, 'quantity', 0)), 0, 'cash', 5000);
    raise exception 'TEST_FAIL: expected an error but none was raised: quantity 0 is rejected';
  exception when others then
    if sqlerrm like 'TEST_FAIL:%' then raise; end if;
    if sqlerrm not ilike '%more than 0%' then raise exception 'TEST_FAIL: quantity 0 is rejected: wrong error: %', sqlerrm; end if;
    n := n + 1;
  end;
  begin
    perform public.checkout(s_a, jsonb_build_array(jsonb_build_object('product_id', p_laptop, 'quantity', -1)), 0, 'cash', 5000);
    raise exception 'TEST_FAIL: expected an error but none was raised: negative quantity is rejected';
  exception when others then
    if sqlerrm like 'TEST_FAIL:%' then raise; end if;
    if sqlerrm not ilike '%more than 0%' then raise exception 'TEST_FAIL: negative quantity is rejected: wrong error: %', sqlerrm; end if;
    n := n + 1;
  end;
  begin
    perform public.checkout(s_a, jsonb_build_array(jsonb_build_object('product_id', p_arch, 'quantity', 1)), 0, 'cash', 5000);
    raise exception 'TEST_FAIL: expected an error but none was raised: archived products cannot be sold';
  exception when others then
    if sqlerrm like 'TEST_FAIL:%' then raise; end if;
    if sqlerrm not ilike '%archived%' then raise exception 'TEST_FAIL: archived products cannot be sold: wrong error: %', sqlerrm; end if;
    n := n + 1;
  end;
  begin
    perform public.checkout(s_a, jsonb_build_array(jsonb_build_object('product_id', gen_random_uuid(), 'quantity', 1)), 0, 'cash', 5000);
    raise exception 'TEST_FAIL: expected an error but none was raised: unknown product is rejected';
  exception when others then
    if sqlerrm like 'TEST_FAIL:%' then raise; end if;
    if sqlerrm not ilike '%not found%' then raise exception 'TEST_FAIL: unknown product is rejected: wrong error: %', sqlerrm; end if;
    n := n + 1;
  end;
  begin
    perform public.checkout(s_a, jsonb_build_array(jsonb_build_object('product_id', p_laptop, 'quantity', 1)), 0, 'utang', 0);
    raise exception 'TEST_FAIL: expected an error but none was raised: utang needs a customer';
  exception when others then
    if sqlerrm like 'TEST_FAIL:%' then raise; end if;
    if sqlerrm not ilike '%Choose a customer%' then raise exception 'TEST_FAIL: utang needs a customer: wrong error: %', sqlerrm; end if;
    n := n + 1;
  end;
  execute 'reset role';
  if not coalesce((select count(*) from public.sales where store_id = s_a) = 2 and (select stock from public.products where id = p_mouse) = 1, false) then raise exception 'TEST_FAIL: failed checkouts change nothing'; end if; n := n + 1;
  perform set_config('request.jwt.claims', json_build_object('sub', u_owner, 'role', 'authenticated')::text, true); execute 'set local role authenticated';
  res := public.checkout(s_a, jsonb_build_array(jsonb_build_object('product_id', p_laptop, 'quantity', 1)), 99999, 'cash', 0);
  if not coalesce((res->>'discount')::numeric = 1000 and (res->>'total')::numeric = 0, false) then raise exception 'TEST_FAIL: discount is capped at the subtotal'; end if; n := n + 1;
  res := public.checkout(s_a, jsonb_build_array(jsonb_build_object('product_id', p_laptop, 'quantity', 1)), -50, 'cash', 5000);
  if not coalesce((res->>'discount')::numeric = 0 and (res->>'tax')::numeric = 100, false) then raise exception 'TEST_FAIL: negative discount becomes 0'; end if; n := n + 1;
  update public.stores set tax_rate = 50 where id = s_a;
  res := public.checkout(s_a, jsonb_build_array(jsonb_build_object('product_id', p_candy, 'quantity', 1)), 0, 'cash', 5);
  if not coalesce((res->>'tax')::numeric = 0.51 and (res->>'total')::numeric = 1.52 and (res->>'change')::numeric = 3.48, false) then raise exception 'TEST_FAIL: tax 0.505 rounds half-up to 0.51'; end if; n := n + 1;
  update public.stores set tax_rate = 10 where id = s_a;
  res := public.checkout(s_a, jsonb_build_array(jsonb_build_object('product_id', p_mouse, 'quantity', 1)), 0, 'card');
  if not coalesce((res->>'amount_tendered')::numeric = (res->>'total')::numeric and (res->>'change')::numeric = 0, false) then raise exception 'TEST_FAIL: card is recorded as paid exactly'; end if; n := n + 1;
  execute 'reset role';
  if not coalesce((select stock from public.products where id = p_mouse) = 0, false) then raise exception 'TEST_FAIL: selling the last piece leaves 0 stock'; end if; n := n + 1;
  perform set_config('request.jwt.claims', json_build_object('sub', u_cash, 'role', 'authenticated')::text, true); execute 'set local role authenticated';
  update public.products set selling_price = 1 where id = p_laptop; get diagnostics rows_changed = row_count;
  if not coalesce(rows_changed = 0, false) then raise exception 'TEST_FAIL: cashier price edit changes no rows'; end if; n := n + 1;
  begin
    insert into public.products (store_id, name, selling_price) values (s_a, 'Sneaky', 1);
    raise exception 'TEST_FAIL: expected an error but none was raised: cashier cannot add products';
  exception when others then
    if sqlerrm like 'TEST_FAIL:%' then raise; end if;
    if sqlerrm not ilike '%row-level security%' then raise exception 'TEST_FAIL: cashier cannot add products: wrong error: %', sqlerrm; end if;
    n := n + 1;
  end;
  begin
    perform public.set_price(p_laptop, 1000, 1);
    raise exception 'TEST_FAIL: expected an error but none was raised: cashier cannot set_price';
  exception when others then
    if sqlerrm like 'TEST_FAIL:%' then raise; end if;
    if sqlerrm not ilike '%Not allowed%' then raise exception 'TEST_FAIL: cashier cannot set_price: wrong error: %', sqlerrm; end if;
    n := n + 1;
  end;
  begin
    perform public.restock(p_laptop, 5);
    raise exception 'TEST_FAIL: expected an error but none was raised: cashier cannot restock';
  exception when others then
    if sqlerrm like 'TEST_FAIL:%' then raise; end if;
    if sqlerrm not ilike '%Not allowed%' then raise exception 'TEST_FAIL: cashier cannot restock: wrong error: %', sqlerrm; end if;
    n := n + 1;
  end;
  update public.products set stock = 999 where id = p_laptop; get diagnostics rows_changed = row_count;
  if not coalesce(rows_changed = 0, false) then raise exception 'TEST_FAIL: cashier cannot edit stock directly'; end if; n := n + 1;
  begin
    perform invite_code from public.stores where id = s_a;
    raise exception 'TEST_FAIL: expected an error but none was raised: cashier cannot read the invite code column';
  exception when others then
    if sqlerrm like 'TEST_FAIL:%' then raise; end if;
    if sqlerrm not ilike '%permission denied%' then raise exception 'TEST_FAIL: cashier cannot read the invite code column: wrong error: %', sqlerrm; end if;
    n := n + 1;
  end;
  begin
    perform public.get_invite_code(s_a);
    raise exception 'TEST_FAIL: expected an error but none was raised: cashier cannot call get_invite_code';
  exception when others then
    if sqlerrm like 'TEST_FAIL:%' then raise; end if;
    if sqlerrm not ilike '%Only the owner%' then raise exception 'TEST_FAIL: cashier cannot call get_invite_code: wrong error: %', sqlerrm; end if;
    n := n + 1;
  end;
  begin
    perform public.regenerate_invite_code(s_a);
    raise exception 'TEST_FAIL: expected an error but none was raised: cashier cannot regenerate the invite code';
  exception when others then
    if sqlerrm like 'TEST_FAIL:%' then raise; end if;
    if sqlerrm not ilike '%Only the owner%' then raise exception 'TEST_FAIL: cashier cannot regenerate the invite code: wrong error: %', sqlerrm; end if;
    n := n + 1;
  end;
  update public.store_members set role = 'owner' where user_id = u_cash; get diagnostics rows_changed = row_count;
  if not coalesce(rows_changed = 0, false) then raise exception 'TEST_FAIL: cashier cannot promote themselves'; end if; n := n + 1;
  update public.stores set tax_rate = 0 where id = s_a; get diagnostics rows_changed = row_count;
  if not coalesce(rows_changed = 0, false) then raise exception 'TEST_FAIL: cashier cannot change store settings'; end if; n := n + 1;
  if not coalesce((select count(*) from public.price_history) = 0, false) then raise exception 'TEST_FAIL: cashier cannot read price history'; end if; n := n + 1;
  if not coalesce((select count(*) from public.sales) = 0, false) then raise exception 'TEST_FAIL: cashier sees none of the owner''s sales'; end if; n := n + 1;
  perform public.set_low_stock_flag(p_laptop, true);
  if not coalesce((select low_stock_flag from public.products where id = p_laptop), false) then raise exception 'TEST_FAIL: cashier can flag low stock'; end if; n := n + 1;
  if not coalesce((select count(*) from public.products where store_id = s_a) >= 3, false) then raise exception 'TEST_FAIL: cashier can read products'; end if; n := n + 1;
  begin
    perform public.checkout(s_a, jsonb_build_array(jsonb_build_object('product_id', p_laptop, 'quantity', 1)), 0, 'utang', 0, c_ana);
    raise exception 'TEST_FAIL: expected an error but none was raised: cashiers cannot sell on utang by default';
  exception when others then
    if sqlerrm like 'TEST_FAIL:%' then raise; end if;
    if sqlerrm not ilike '%Cashiers are not allowed%' then raise exception 'TEST_FAIL: cashiers cannot sell on utang by default: wrong error: %', sqlerrm; end if;
    n := n + 1;
  end;
  res := public.checkout(s_a, jsonb_build_array(jsonb_build_object('product_id', p_laptop, 'quantity', 1)), 0, 'cash', 5000);
  if not coalesce((select count(*) from public.sales) = 1, false) then raise exception 'TEST_FAIL: cashier sees only their own sale'; end if; n := n + 1;
  perform set_config('request.jwt.claims', json_build_object('sub', u_mgr, 'role', 'authenticated')::text, true); execute 'set local role authenticated';
  res := public.set_price(p_laptop, 1000, 1200);
  if not coalesce((res->>'ok')::boolean, false) then raise exception 'TEST_FAIL: co-manager can change a price'; end if; n := n + 1;
  begin
    perform public.get_invite_code(s_a);
    raise exception 'TEST_FAIL: expected an error but none was raised: co-manager cannot see the invite code';
  exception when others then
    if sqlerrm like 'TEST_FAIL:%' then raise; end if;
    if sqlerrm not ilike '%Only the owner%' then raise exception 'TEST_FAIL: co-manager cannot see the invite code: wrong error: %', sqlerrm; end if;
    n := n + 1;
  end;
  if not coalesce((select count(*) from public.sales) >= 1 and exists (select 1 from public.sales where cashier_id = u_owner), false) then raise exception 'TEST_FAIL: co-manager sees other people''s sales in the store'; end if; n := n + 1;
  perform public.restock(p_laptop, 1);
  if not coalesce(not (select low_stock_flag from public.products where id = p_laptop), false) then raise exception 'TEST_FAIL: restock clears the low-stock flag'; end if; n := n + 1;
  update public.store_members set role = 'owner' where user_id = u_mgr; get diagnostics rows_changed = row_count;
  if not coalesce(rows_changed = 0, false) then raise exception 'TEST_FAIL: co-manager cannot promote themselves'; end if; n := n + 1;
  perform set_config('request.jwt.claims', json_build_object('sub', u_owner, 'role', 'authenticated')::text, true); execute 'set local role authenticated';
  select updated_at, updated_by into ts, who from public.products where id = p_laptop;
  if not coalesce(who = u_mgr, false) then raise exception 'TEST_FAIL: price stamp names who changed the price'; end if; n := n + 1;
  res := public.set_price(p_laptop, 1000, 1500);
  if not coalesce((res->>'conflict')::boolean and res->>'updated_by_name' = 'Kuya Ben' and (res->>'current_price')::numeric = 1200, false) then raise exception 'TEST_FAIL: stale price edit is stopped and names who changed it'; end if; n := n + 1;
  res := public.set_price(p_laptop, 1000, 1500, 'selling', true);
  if not coalesce((res->>'ok')::boolean and (select selling_price from public.products where id = p_laptop) = 1500, false) then raise exception 'TEST_FAIL: forced price edit goes through'; end if; n := n + 1;
  if not coalesce((select count(*) from public.price_history where product_id = p_laptop and price_type = 'selling') = 2, false) then raise exception 'TEST_FAIL: every selling-price change writes price history'; end if; n := n + 1;
  perform set_config('request.jwt.claims', json_build_object('sub', u_mgr, 'role', 'authenticated')::text, true); execute 'set local role authenticated';
  res := public.checkout(s_a, jsonb_build_array(jsonb_build_object('product_id', p_laptop, 'quantity', 1)), 0, 'cash', 9999);
  perform set_config('request.jwt.claims', json_build_object('sub', u_owner, 'role', 'authenticated')::text, true); execute 'set local role authenticated';
  select updated_by into who from public.products where id = p_laptop;
  if not coalesce(who = u_owner, false) then raise exception 'TEST_FAIL: a sale by someone else does not overwrite the price stamp'; end if; n := n + 1;
  begin
    update public.products set selling_price = -1 where id = p_laptop;
    raise exception 'TEST_FAIL: expected an error but none was raised: negative price is rejected';
  exception when others then
    if sqlerrm like 'TEST_FAIL:%' then raise; end if;
    if sqlerrm not ilike '%check constraint%' then raise exception 'TEST_FAIL: negative price is rejected: wrong error: %', sqlerrm; end if;
    n := n + 1;
  end;
  begin
    update public.products set stock = -1 where id = p_laptop;
    raise exception 'TEST_FAIL: expected an error but none was raised: negative stock is rejected';
  exception when others then
    if sqlerrm like 'TEST_FAIL:%' then raise; end if;
    if sqlerrm not ilike '%check constraint%' then raise exception 'TEST_FAIL: negative stock is rejected: wrong error: %', sqlerrm; end if;
    n := n + 1;
  end;
  insert into public.products (store_id, name, selling_price, stock, pieces_per_pack, pack_cost)
    values (s_a, 'Gum', 2, 0, 16, 10) returning id into p_pack;
  if not coalesce((select cost_price from public.products where id = p_pack) = 0.63, false) then raise exception 'TEST_FAIL: cost per piece 10/16 = 0.625 rounds half-up to 0.63'; end if; n := n + 1;
  v := public.restock(p_pack, 2, 'packs', 12);
  if not coalesce(v = 32, false) then raise exception 'TEST_FAIL: restocking 2 packs of 16 adds 32 pieces'; end if; n := n + 1;
  if not coalesce((select cost_price from public.products where id = p_pack) = 0.75, false) then raise exception 'TEST_FAIL: new pack cost updates cost per piece (12/16 = 0.75)'; end if; n := n + 1;
  begin
    perform public.restock(p_candy, 1, 'packs');
    raise exception 'TEST_FAIL: expected an error but none was raised: packs need pieces-per-pack';
  exception when others then
    if sqlerrm like 'TEST_FAIL:%' then raise; end if;
    if sqlerrm not ilike '%no pieces-per-pack%' then raise exception 'TEST_FAIL: packs need pieces-per-pack: wrong error: %', sqlerrm; end if;
    n := n + 1;
  end;
  if not coalesce((select count(*) from public.stock_history where product_id = p_pack and reason = 'restock') >= 1, false) then raise exception 'TEST_FAIL: restock writes history with reason restock'; end if; n := n + 1;
  begin
    insert into public.products (store_id, name, barcode, selling_price) values (s_a, 'Dup', '111', 1);
    raise exception 'TEST_FAIL: expected an error but none was raised: barcode is unique among active products';
  exception when others then
    if sqlerrm like 'TEST_FAIL:%' then raise; end if;
    if sqlerrm not ilike '%duplicate key%' then raise exception 'TEST_FAIL: barcode is unique among active products: wrong error: %', sqlerrm; end if;
    n := n + 1;
  end;
  update public.products set is_archived = true where id = p_laptop;
  insert into public.products (store_id, name, barcode, selling_price) values (s_a, 'Laptop v2', '111', 5) returning id into p_dup;
  if not coalesce(p_dup is not null, false) then raise exception 'TEST_FAIL: an archived product frees its barcode'; end if; n := n + 1;
  insert into public.products (store_id, name, category_id, selling_price) values (s_a, 'Cable', cat_x, 3);
  begin
    delete from public.categories where id = cat_x;
    raise exception 'TEST_FAIL: expected an error but none was raised: category with an active product cannot be deleted';
  exception when others then
    if sqlerrm like 'TEST_FAIL:%' then raise; end if;
    if sqlerrm not ilike '%still used%' then raise exception 'TEST_FAIL: category with an active product cannot be deleted: wrong error: %', sqlerrm; end if;
    n := n + 1;
  end;
  update public.products set is_archived = true where category_id = cat_x; delete from public.categories where id = cat_x;
  if not coalesce((select category_id from public.products where id = p_laptop) is null, false) then raise exception 'TEST_FAIL: deleting an unused category keeps archived products'; end if; n := n + 1;
  begin
    delete from public.products where id = p_mouse;
    raise exception 'TEST_FAIL: expected an error but none was raised: products cannot be deleted, only archived';
  exception when others then
    if sqlerrm like 'TEST_FAIL:%' then raise; end if;
    if sqlerrm not ilike '%permission denied%' then raise exception 'TEST_FAIL: products cannot be deleted, only archived: wrong error: %', sqlerrm; end if;
    n := n + 1;
  end;
  update public.stores set allow_cashier_utang = true where id = s_a;
  perform set_config('request.jwt.claims', json_build_object('sub', u_cash, 'role', 'authenticated')::text, true); execute 'set local role authenticated';
  res := public.checkout(s_a, jsonb_build_array(jsonb_build_object('product_id', p_pack, 'quantity', 2)), 0, 'utang', null, c_ana);
  execute 'reset role';
  if not coalesce((select credit_balance from public.customers where id = c_ana) = (res->>'total')::numeric, false) then raise exception 'TEST_FAIL: utang sale raises the tab by the total (cashier allowed once the owner turns it on)'; end if; n := n + 1;
  if not coalesce((select count(*) from public.customer_tab_entries where customer_id = c_ana and sale_id = (res->>'sale_id')::uuid) = 1, false) then raise exception 'TEST_FAIL: utang sale writes a tab entry'; end if; n := n + 1;
  perform set_config('request.jwt.claims', json_build_object('sub', u_cash, 'role', 'authenticated')::text, true); execute 'set local role authenticated';
  begin
    perform public.record_tab_payment(c_ana, 1);
    raise exception 'TEST_FAIL: expected an error but none was raised: cashier cannot record payments';
  exception when others then
    if sqlerrm like 'TEST_FAIL:%' then raise; end if;
    if sqlerrm not ilike '%Not allowed%' then raise exception 'TEST_FAIL: cashier cannot record payments: wrong error: %', sqlerrm; end if;
    n := n + 1;
  end;
  begin
    update public.customers set credit_balance = 0 where id = c_ana;
    raise exception 'TEST_FAIL: expected an error but none was raised: balance cannot be edited directly';
  exception when others then
    if sqlerrm like 'TEST_FAIL:%' then raise; end if;
    if sqlerrm not ilike '%permission denied%' then raise exception 'TEST_FAIL: balance cannot be edited directly: wrong error: %', sqlerrm; end if;
    n := n + 1;
  end;
  perform set_config('request.jwt.claims', json_build_object('sub', u_mgr, 'role', 'authenticated')::text, true); execute 'set local role authenticated';
  begin
    perform public.record_tab_payment(c_ana, 100000);
    raise exception 'TEST_FAIL: expected an error but none was raised: payment cannot exceed the balance';
  exception when others then
    if sqlerrm like 'TEST_FAIL:%' then raise; end if;
    if sqlerrm not ilike '%more than the balance%' then raise exception 'TEST_FAIL: payment cannot exceed the balance: wrong error: %', sqlerrm; end if;
    n := n + 1;
  end;
  v := public.record_tab_payment(c_ana, 1);
  if not coalesce(v = (select credit_balance from public.customers where id = c_ana), false) then raise exception 'TEST_FAIL: partial payment lowers the balance'; end if; n := n + 1;
  begin
    delete from public.customers where id = c_ana;
    raise exception 'TEST_FAIL: expected an error but none was raised: customer with an unpaid tab cannot be removed';
  exception when others then
    if sqlerrm like 'TEST_FAIL:%' then raise; end if;
    if sqlerrm not ilike '%still owes%' then raise exception 'TEST_FAIL: customer with an unpaid tab cannot be removed: wrong error: %', sqlerrm; end if;
    n := n + 1;
  end;
  perform public.record_tab_payment(c_ana, (select credit_balance from public.customers where id = c_ana));
  delete from public.customers where id = c_ana;
  execute 'reset role';
  if not coalesce((select count(*) from public.sales where store_id = s_a and customer_id is null and payment_method = 'utang') = 1, false) then raise exception 'TEST_FAIL: removing a customer keeps the receipt as Walk-in'; end if; n := n + 1;
  perform set_config('request.jwt.claims', json_build_object('sub', u_other, 'role', 'authenticated')::text, true); execute 'set local role authenticated';
  s_b := public.create_store('Other Store');
  insert into public.products (store_id, name, selling_price, stock) values (s_b, 'Secret', 2, 5) returning id into p_other;
  if not coalesce((select count(*) from public.products where store_id = s_a) = 0, false) then raise exception 'TEST_FAIL: another store''s products are invisible'; end if; n := n + 1;
  if not coalesce((select count(*) from public.stores where id = s_a) = 0, false) then raise exception 'TEST_FAIL: another store is invisible'; end if; n := n + 1;
  begin
    perform public.checkout(s_a, jsonb_build_array(jsonb_build_object('product_id', p_pack, 'quantity', 1)), 0, 'cash', 5);
    raise exception 'TEST_FAIL: expected an error but none was raised: cannot check out in a store you do not belong to';
  exception when others then
    if sqlerrm like 'TEST_FAIL:%' then raise; end if;
    if sqlerrm not ilike '%Not a member%' then raise exception 'TEST_FAIL: cannot check out in a store you do not belong to: wrong error: %', sqlerrm; end if;
    n := n + 1;
  end;
  res := public.checkout(s_b, jsonb_build_array(jsonb_build_object('product_id', p_other, 'quantity', 1)), 0, 'cash', 5);
  if not coalesce(res->>'receipt_label' = 'SL-000001', false) then raise exception 'TEST_FAIL: receipt numbers are separate for each store'; end if; n := n + 1;
  perform set_config('request.jwt.claims', json_build_object('sub', u_owner, 'role', 'authenticated')::text, true); execute 'set local role authenticated';
  begin
    perform public.checkout(s_a, jsonb_build_array(jsonb_build_object('product_id', p_other, 'quantity', 1)), 0, 'cash', 5);
    raise exception 'TEST_FAIL: expected an error but none was raised: cannot sell another store''s product';
  exception when others then
    if sqlerrm like 'TEST_FAIL:%' then raise; end if;
    if sqlerrm not ilike '%not found%' then raise exception 'TEST_FAIL: cannot sell another store''s product: wrong error: %', sqlerrm; end if;
    n := n + 1;
  end;
  begin
    insert into public.products (store_id, name, selling_price) values (s_b, 'Planted', 1);
    raise exception 'TEST_FAIL: expected an error but none was raised: cannot write into another store';
  exception when others then
    if sqlerrm like 'TEST_FAIL:%' then raise; end if;
    if sqlerrm not ilike '%row-level security%' then raise exception 'TEST_FAIL: cannot write into another store: wrong error: %', sqlerrm; end if;
    n := n + 1;
  end;
  perform set_config('request.jwt.claims', '', true); execute 'set local role anon';
  begin
    perform count(*) from public.products;
    raise exception 'TEST_FAIL: expected an error but none was raised: signed-out users cannot read products';
  exception when others then
    if sqlerrm like 'TEST_FAIL:%' then raise; end if;
    if sqlerrm not ilike '%permission denied%' then raise exception 'TEST_FAIL: signed-out users cannot read products: wrong error: %', sqlerrm; end if;
    n := n + 1;
  end;
  begin
    perform public.checkout(s_a, '[]'::jsonb);
    raise exception 'TEST_FAIL: expected an error but none was raised: signed-out users cannot call checkout';
  exception when others then
    if sqlerrm like 'TEST_FAIL:%' then raise; end if;
    if sqlerrm not ilike '%permission denied%' then raise exception 'TEST_FAIL: signed-out users cannot call checkout: wrong error: %', sqlerrm; end if;
    n := n + 1;
  end;
  perform set_config('request.jwt.claims', json_build_object('sub', u_owner, 'role', 'authenticated')::text, true); execute 'set local role authenticated';
  begin
    update public.store_members set role = 'cashier' where store_id = s_a and user_id = u_owner;
    raise exception 'TEST_FAIL: expected an error but none was raised: the last owner cannot be demoted';
  exception when others then
    if sqlerrm like 'TEST_FAIL:%' then raise; end if;
    if sqlerrm not ilike '%at least one owner%' then raise exception 'TEST_FAIL: the last owner cannot be demoted: wrong error: %', sqlerrm; end if;
    n := n + 1;
  end;
  begin
    delete from public.store_members where store_id = s_a and user_id = u_owner;
    raise exception 'TEST_FAIL: expected an error but none was raised: the last owner cannot be removed';
  exception when others then
    if sqlerrm like 'TEST_FAIL:%' then raise; end if;
    if sqlerrm not ilike '%at least one owner%' then raise exception 'TEST_FAIL: the last owner cannot be removed: wrong error: %', sqlerrm; end if;
    n := n + 1;
  end;
  new_code := public.regenerate_invite_code(s_a);
  if not coalesce(new_code <> code_a, false) then raise exception 'TEST_FAIL: regenerating changes the code'; end if; n := n + 1;
  perform set_config('request.jwt.claims', json_build_object('sub', u_late, 'role', 'authenticated')::text, true); execute 'set local role authenticated';
  select public.join_store(code_a) into t;
  if not coalesce(t is null, false) then raise exception 'TEST_FAIL: the old invite code stops working'; end if; n := n + 1;
  select public.join_store(new_code) into t;
  if not coalesce(t = s_a::text, false) then raise exception 'TEST_FAIL: the new invite code works'; end if; n := n + 1;
  perform set_config('request.jwt.claims', json_build_object('sub', u_brute, 'role', 'authenticated')::text, true); execute 'set local role authenticated';
  for i in 1..10 loop perform public.join_store('000000'); end loop;
  begin
    perform public.join_store(new_code);
    raise exception 'TEST_FAIL: expected an error but none was raised: 10 wrong codes lock joining for an hour';
  exception when others then
    if sqlerrm like 'TEST_FAIL:%' then raise; end if;
    if sqlerrm not ilike '%Too many wrong codes%' then raise exception 'TEST_FAIL: 10 wrong codes lock joining for an hour: wrong error: %', sqlerrm; end if;
    n := n + 1;
  end;
  raise exception 'TESTS PASSED: % checks', n;
end
$test$;
