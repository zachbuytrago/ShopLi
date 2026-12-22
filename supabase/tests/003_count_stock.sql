-- ShopLi tests for the Count stock switch: who can change it, selling and voiding while it is off, and turning it back on.
-- Run in the Supabase SQL editor AFTER 20261223130000_count_stock_toggle.sql.
-- Everything happens inside one transaction that is rolled back at the end, so no data is left behind.
-- Success looks like: ERROR: TESTS PASSED: <n> checks   (the "error" is the deliberate rollback).
-- Any failure shows: ERROR: TEST_FAIL: <what went wrong>
create or replace function pg_temp.act_as(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;

-- Runs p_sql and checks that it fails with an error containing p_expected.
create or replace function pg_temp.must_fail(p_sql text, p_expected text, p_name text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlerrm not ilike '%' || p_expected || '%' then
      raise exception 'TEST_FAIL: %: wrong error: %', p_name, sqlerrm;
    end if;
    return;
  end;
  raise exception 'TEST_FAIL: %: expected an error but none was raised', p_name;
end $$;

create or replace function pg_temp.ok(p_true boolean, p_name text) returns void language plpgsql as $$
begin
  if not coalesce(p_true, false) then raise exception 'TEST_FAIL: %', p_name; end if;
end $$;

do $test$
declare
  n int := 0;
  u_owner uuid := gen_random_uuid(); u_mgr uuid := gen_random_uuid(); u_cash uuid := gen_random_uuid();
  s_a uuid; code text; p_soap uuid; p_rice uuid; c_ana uuid; ref uuid := gen_random_uuid();
  counted jsonb; uncounted jsonb; res jsonb; history int;
begin
  insert into auth.users (id, email, raw_user_meta_data) values
    (u_owner, 'owner3@test.local', '{}'), (u_mgr, 'mgr3@test.local', '{}'), (u_cash, 'cash3@test.local', '{}');
  perform pg_temp.act_as(u_owner);
  s_a := public.create_store('Test Store 3'); code := public.get_invite_code(s_a);
  insert into public.products (store_id, name, cost_price, selling_price, stock)
    values (s_a, 'Soap', 15, 20, 10) returning id into p_soap;
  insert into public.products (store_id, name, cost_price, selling_price, stock, unit)
    values (s_a, 'Rice', 40, 50, 1, 'kg') returning id into p_rice;
  insert into public.customers (store_id, name) values (s_a, 'Ana') returning id into c_ana;
  perform pg_temp.act_as(u_mgr); perform public.join_store(code);
  perform pg_temp.act_as(u_cash); perform public.join_store(code);
  perform pg_temp.act_as(u_owner);
  update public.store_members set role = 'co_manager' where store_id = s_a and user_id = u_mgr;

  -- On by default: nothing changes
  perform pg_temp.ok((select count_stock from public.stores where id = s_a), 'a new store counts stock'); n := n + 1;
  counted := public.checkout(s_a, jsonb_build_array(jsonb_build_object('product_id', p_soap, 'quantity', 4)), 0, 'cash', 100);
  perform pg_temp.ok((select stock from public.products where id = p_soap) = 6, 'counting on: a sale lowers stock'); n := n + 1;
  perform pg_temp.ok((select stock_counted from public.sales where id = (counted->>'sale_id')::uuid), 'counting on: the sale says it was counted'); n := n + 1;
  perform pg_temp.must_fail(format('select public.checkout(%L, %L, 0, ''cash'', 1000)', s_a,
    jsonb_build_array(jsonb_build_object('product_id', p_soap, 'quantity', 7))), 'Not enough stock', 'counting on: overselling is blocked'); n := n + 1;

  -- Only the owner can switch it (row security hides the row from others, so their update changes nothing)
  perform pg_temp.act_as(u_cash);
  update public.stores set count_stock = false where id = s_a;
  perform pg_temp.ok((select count_stock from public.stores where id = s_a), 'a cashier cannot turn counting off'); n := n + 1;
  perform pg_temp.act_as(u_mgr);
  update public.stores set count_stock = false where id = s_a;
  perform pg_temp.ok((select count_stock from public.stores where id = s_a), 'a co-manager cannot turn counting off'); n := n + 1;
  perform pg_temp.act_as(u_owner);
  update public.stores set count_stock = false where id = s_a;
  perform pg_temp.ok((select not count_stock from public.stores where id = s_a), 'the owner can turn counting off'); n := n + 1;
  history := (select count(*) from public.stock_history where product_id in (p_soap, p_rice));

  -- Off: sales go through and leave the stock alone
  perform pg_temp.act_as(u_cash);
  perform pg_temp.ok((select not count_stock from public.stores where id = s_a), 'a cashier can see that counting is off'); n := n + 1;
  uncounted := public.checkout(s_a, jsonb_build_array(jsonb_build_object('product_id', p_soap, 'quantity', 50),
    jsonb_build_object('product_id', p_rice, 'quantity', 2.5)), 0, 'cash', 2000);
  perform pg_temp.ok((uncounted->>'total')::numeric = 1125, 'counting off: more than the stock can be sold'); n := n + 1;
  perform pg_temp.ok((select stock from public.products where id = p_soap) = 6
    and (select stock from public.products where id = p_rice) = 1, 'counting off: stock stays the same'); n := n + 1;
  perform pg_temp.ok((select not stock_counted from public.sales where id = (uncounted->>'sale_id')::uuid), 'counting off: the sale says it was not counted'); n := n + 1;
  perform pg_temp.ok((select count(*) from public.sale_items where sale_id = (uncounted->>'sale_id')::uuid) = 2, 'counting off: the receipt still lists the items'); n := n + 1;
  perform pg_temp.act_as(u_owner);
  perform pg_temp.ok((select count(*) from public.stock_history where product_id in (p_soap, p_rice)) = history,
    'counting off: no stock history is written for the sale'); n := n + 1;

  -- Off: the other rules still hold
  perform pg_temp.must_fail(format('select public.checkout(%L, %L, 0, ''cash'', 100)', s_a,
    jsonb_build_array(jsonb_build_object('product_id', p_soap, 'quantity', 0.5))), 'whole number', 'counting off: half a piece is still rejected'); n := n + 1;
  perform pg_temp.must_fail(format('select public.checkout(%L, %L, 0, ''cash'', 5)', s_a,
    jsonb_build_array(jsonb_build_object('product_id', p_soap, 'quantity', 1))), 'less than the total', 'counting off: too little cash is still rejected'); n := n + 1;
  res := public.checkout(s_a, jsonb_build_array(jsonb_build_object('product_id', p_soap, 'quantity', 9, 'unit_price', 20)),
    0, 'utang', 0, c_ana, ref, now() - interval '1 day');
  perform pg_temp.ok((select credit_balance from public.customers where id = c_ana) = 180, 'counting off: an offline utang sale still goes on the tab'); n := n + 1;
  perform pg_temp.ok((public.checkout(s_a, jsonb_build_array(jsonb_build_object('product_id', p_soap, 'quantity', 9, 'unit_price', 20)),
    0, 'utang', 0, c_ana, ref, now() - interval '1 day')->>'already_recorded')::boolean, 'counting off: the same sale is still recorded once'); n := n + 1;

  -- Flags work while counting is off
  perform pg_temp.act_as(u_cash);
  perform public.set_low_stock_flag(p_soap, true);
  perform pg_temp.ok((select low_stock_flag from public.products where id = p_soap), 'a cashier can flag an item'); n := n + 1;
  perform pg_temp.act_as(u_mgr);
  perform public.set_low_stock_flag(p_soap, false);
  perform pg_temp.ok((select not low_stock_flag from public.products where id = p_soap), 'ticking Bought clears the flag'); n := n + 1;

  -- Voiding while counting is off
  perform public.void_sale((res->>'sale_id')::uuid);
  perform pg_temp.ok((select stock from public.products where id = p_soap) = 6, 'voiding an uncounted sale adds no stock'); n := n + 1;
  perform pg_temp.ok((select credit_balance from public.customers where id = c_ana) = 0, 'voiding an uncounted utang sale still clears the tab'); n := n + 1;
  perform public.void_sale((counted->>'sale_id')::uuid);
  perform pg_temp.ok((select stock from public.products where id = p_soap) = 10, 'voiding an older counted sale puts its stock back'); n := n + 1;

  -- Back on: the old rules return, and the uncounted sale is still remembered as uncounted
  perform pg_temp.act_as(u_owner);
  update public.stores set count_stock = true where id = s_a;
  perform pg_temp.must_fail(format('select public.checkout(%L, %L, 0, ''cash'', 1000)', s_a,
    jsonb_build_array(jsonb_build_object('product_id', p_soap, 'quantity', 11))), 'Not enough stock', 'back on: overselling is blocked again'); n := n + 1;
  perform public.checkout(s_a, jsonb_build_array(jsonb_build_object('product_id', p_soap, 'quantity', 1)), 0, 'cash', 20);
  perform pg_temp.ok((select stock from public.products where id = p_soap) = 9, 'back on: a sale lowers stock again'); n := n + 1;
  perform public.void_sale((uncounted->>'sale_id')::uuid);
  perform pg_temp.ok((select stock from public.products where id = p_soap) = 9
    and (select stock from public.products where id = p_rice) = 1, 'back on: voiding an uncounted sale adds no stock'); n := n + 1;

  raise exception 'TESTS PASSED: % checks', n;
end;
$test$;
