-- ShopLi tests for: voids, selling by weight, repeated uploads, offline sale time and price,
-- adding a product with a unit, co-managers seeing every sale, and cash or GCash tab payments.
-- Run in the Supabase SQL editor AFTER 20261223120000_review_fixes.sql.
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
  u_other uuid := gen_random_uuid();
  s_a uuid; code text; p_soap uuid; p_rice uuid; c_ana uuid;
  ref uuid := gen_random_uuid(); ref2 uuid := gen_random_uuid();
  res jsonb; res2 jsonb; sale uuid; yesterday timestamptz := now() - interval '1 day'; bal numeric;
begin
  insert into auth.users (id, email, raw_user_meta_data) values
    (u_owner, 'owner2@test.local', '{}'), (u_mgr, 'mgr2@test.local', '{}'),
    (u_cash, 'cash2@test.local', '{}'), (u_other, 'other2@test.local', '{}');
  perform pg_temp.act_as(u_owner);
  s_a := public.create_store('Test Store 2'); code := public.get_invite_code(s_a);
  insert into public.products (store_id, name, cost_price, selling_price, stock)
    values (s_a, 'Soap', 15, 20, 100) returning id into p_soap;
  insert into public.products (store_id, name, cost_price, selling_price, stock, unit)
    values (s_a, 'Rice', 40, 50, 25, 'kg') returning id into p_rice;
  perform pg_temp.ok((select unit from public.products where id = p_rice) = 'kg', 'the owner can add a product sold by weight'); n := n + 1;
  insert into public.customers (store_id, name) values (s_a, 'Ana') returning id into c_ana;
  perform pg_temp.act_as(u_mgr); perform public.join_store(code);
  perform pg_temp.act_as(u_cash); perform public.join_store(code);
  perform pg_temp.act_as(u_owner);
  update public.store_members set role = 'co_manager' where store_id = s_a and user_id = u_mgr;

  -- Selling by weight
  res := public.checkout(s_a, jsonb_build_array(jsonb_build_object('product_id', p_rice, 'quantity', 0.255)), 0, 'cash', 100);
  perform pg_temp.ok((res->>'total')::numeric = 12.75, '0.255 kg at 50 is 12.75'); n := n + 1;
  perform pg_temp.ok((select stock from public.products where id = p_rice) = 24.745, 'weight sale lowers stock by 0.255'); n := n + 1;
  perform pg_temp.must_fail(format('select public.checkout(%L, %L, 0, ''cash'', 100)', s_a,
    jsonb_build_array(jsonb_build_object('product_id', p_soap, 'quantity', 0.5))), 'whole number', 'half a piece is rejected'); n := n + 1;

  -- Normal sales: today's date, the database price, and no upload time
  res := public.checkout(s_a, jsonb_build_array(jsonb_build_object('product_id', p_soap, 'quantity', 1, 'unit_price', 1)), 0, 'cash', 100);
  perform pg_temp.ok((res->>'total')::numeric = 20, 'an online sale ignores the price the app sends'); n := n + 1;
  perform pg_temp.ok((select created_at = now() and uploaded_at is null from public.sales where id = (res->>'sale_id')::uuid),
    'an online sale is dated now'); n := n + 1;

  -- Offline sale: the price went up from 20 to 25 before it was uploaded
  perform public.set_price(p_soap, 20, 25);
  perform pg_temp.act_as(u_cash);
  res := public.checkout(s_a, jsonb_build_array(jsonb_build_object('product_id', p_soap, 'quantity', 2, 'unit_price', 20)),
    0, 'cash', 40, null, ref, yesterday);
  sale := (res->>'sale_id')::uuid;
  perform pg_temp.ok((res->>'total')::numeric = 40 and (res->>'change')::numeric = 0, 'an offline sale keeps the price charged'); n := n + 1;
  perform pg_temp.ok((select created_at = yesterday and uploaded_at = now() from public.sales where id = sale),
    'an offline sale keeps the time it was made'); n := n + 1;
  perform pg_temp.ok((select unit_price = 20 and unit_cost = 15 and line_total = 40 from public.sale_items where sale_id = sale),
    'the receipt line shows the price charged'); n := n + 1;

  -- The same sale uploaded again
  res2 := public.checkout(s_a, jsonb_build_array(jsonb_build_object('product_id', p_soap, 'quantity', 2, 'unit_price', 20)),
    0, 'cash', 40, null, ref, yesterday);
  perform pg_temp.ok((res2->>'already_recorded')::boolean and res2->>'sale_id' = res->>'sale_id'
    and res2->>'receipt_no' = res->>'receipt_no', 'a repeated upload returns the first sale'); n := n + 1;
  perform pg_temp.ok((select stock from public.products where id = p_soap) = 97, 'a repeated upload does not lower stock again'); n := n + 1;

  -- Offline limits
  res := public.checkout(s_a, jsonb_build_array(jsonb_build_object('product_id', p_soap, 'quantity', 1)),
    0, 'cash', 100, null, gen_random_uuid(), yesterday);
  perform pg_temp.ok((res->>'total')::numeric = 25, 'an offline sale without a price uses the current price'); n := n + 1;
  res := public.checkout(s_a, jsonb_build_array(jsonb_build_object('product_id', p_soap, 'quantity', 1, 'unit_price', 25)),
    0, 'cash', 100, null, gen_random_uuid(), now() + interval '3 hours');
  perform pg_temp.ok((select created_at = now() from public.sales where id = (res->>'sale_id')::uuid),
    'a phone clock running ahead counts as now'); n := n + 1;
  perform pg_temp.must_fail(format('select public.checkout(%L, %L, 0, ''cash'', 100, null, null, %L)', s_a,
    jsonb_build_array(jsonb_build_object('product_id', p_soap, 'quantity', 1, 'unit_price', 1)), yesterday),
    'not its price', 'an invented price is rejected'); n := n + 1;
  perform pg_temp.must_fail(format('select public.checkout(%L, %L, 0, ''cash'', 100, null, null, %L)', s_a,
    jsonb_build_array(jsonb_build_object('product_id', p_soap, 'quantity', 1, 'unit_price', 'abc')), yesterday),
    'not a valid price', 'a price that is not a number is rejected'); n := n + 1;
  perform pg_temp.must_fail(format('select public.checkout(%L, %L, 0, ''cash'', 100, null, null, %L)', s_a,
    jsonb_build_array(jsonb_build_object('product_id', p_soap, 'quantity', 1)), now() - interval '31 days'),
    'more than 30 days', 'a sale older than 30 days is rejected'); n := n + 1;
  execute 'reset role';
  update public.price_history set created_at = now() - interval '31 days' where product_id = p_soap;
  perform pg_temp.act_as(u_cash);
  perform pg_temp.must_fail(format('select public.checkout(%L, %L, 0, ''cash'', 100, null, null, %L)', s_a,
    jsonb_build_array(jsonb_build_object('product_id', p_soap, 'quantity', 1, 'unit_price', 20)), yesterday),
    'not its price', 'a price from more than 30 days ago is rejected'); n := n + 1;

  -- Who sees which sales (2 by the owner, 3 by the cashier)
  perform pg_temp.ok((select count(*) from public.sales where store_id = s_a) = 3, 'a cashier sees only their own sales'); n := n + 1;
  perform pg_temp.act_as(u_mgr);
  perform pg_temp.ok((select count(*) from public.sales where store_id = s_a) = 5, 'a co-manager sees every sale'); n := n + 1;
  perform pg_temp.ok((select count(*) from public.sale_items where store_id = s_a) = 5, 'a co-manager sees the items on every sale'); n := n + 1;
  perform pg_temp.act_as(u_other);
  perform pg_temp.ok((select count(*) from public.sales where store_id = s_a) = 0, 'someone outside the store sees no sales'); n := n + 1;

  -- Voids
  perform pg_temp.act_as(u_cash);
  perform pg_temp.must_fail(format('select public.void_sale(%L)', sale), '15 minutes', 'a cashier cannot void an old sale'); n := n + 1;
  perform pg_temp.act_as(u_mgr);
  perform public.void_sale(sale);
  perform pg_temp.ok((select stock from public.products where id = p_soap) = 97, 'a void puts the stock back'); n := n + 1;
  perform pg_temp.ok((select voided_at is not null and voided_by = u_mgr from public.sales where id = sale), 'a void marks the sale'); n := n + 1;
  perform pg_temp.must_fail(format('select public.void_sale(%L)', sale), 'already voided', 'a sale cannot be voided twice'); n := n + 1;

  -- Offline utang, then payments by cash and GCash
  res := public.checkout(s_a, jsonb_build_array(jsonb_build_object('product_id', p_soap, 'quantity', 4, 'unit_price', 25)),
    0, 'utang', 0, c_ana, ref2, yesterday);
  perform pg_temp.ok((select credit_balance from public.customers where id = c_ana) = 100, 'offline utang goes on the tab'); n := n + 1;
  perform pg_temp.ok((select created_at = yesterday from public.customer_tab_entries where sale_id = (res->>'sale_id')::uuid),
    'offline utang keeps its date on the tab'); n := n + 1;
  bal := public.record_tab_payment(c_ana, 10);
  perform pg_temp.ok(bal = 90 and (select count(*) from public.customer_tab_entries
    where customer_id = c_ana and amount = -10 and payment_method = 'cash') = 1, 'a payment is cash unless told otherwise'); n := n + 1;
  bal := public.record_tab_payment(c_ana, 30, 'ewallet');
  perform pg_temp.ok(bal = 60 and (select count(*) from public.customer_tab_entries
    where customer_id = c_ana and amount = -30 and payment_method = 'ewallet') = 1, 'a GCash payment is remembered'); n := n + 1;
  perform pg_temp.must_fail(format('select public.record_tab_payment(%L, 5, ''utang'')', c_ana), 'cash or GCash',
    'a tab cannot be paid with utang'); n := n + 1;
  perform public.void_sale((res->>'sale_id')::uuid);
  perform pg_temp.ok((select credit_balance from public.customers where id = c_ana) = 0,
    'voiding a part-paid utang sale never makes the tab negative'); n := n + 1;
  perform pg_temp.act_as(u_cash);
  perform pg_temp.must_fail(format('select public.record_tab_payment(%L, 5, ''cash'')', c_ana), 'Not allowed',
    'a cashier cannot record payments'); n := n + 1;

  perform set_config('request.jwt.claims', '', true); execute 'set local role anon';
  perform pg_temp.must_fail(format('select public.record_tab_payment(%L, 5, ''cash'')', c_ana), 'permission denied',
    'signed-out users cannot record payments'); n := n + 1;
  perform pg_temp.must_fail(format('select public.checkout(%L, ''[]''::jsonb)', s_a), 'permission denied',
    'signed-out users cannot check out'); n := n + 1;

  raise exception 'TESTS PASSED: % checks', n;
end;
$test$;
