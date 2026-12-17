-- Row-Level Security on every table, role helpers, and least-privilege column grants.

grant usage on schema private to authenticated;

-- is_member(store, roles): true when the signed-in user belongs to the store
-- (with one of the given roles, or any role when roles is null).
create function private.is_member(p_store_id uuid, p_roles public.member_role[] default null)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.store_members m
    where m.store_id = p_store_id
      and m.user_id = (select auth.uid())
      and (p_roles is null or m.role = any (p_roles))
  );
$$;

-- True when the signed-in user shares at least one store with the given user.
create function private.shares_store_with(p_user_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.store_members a
    join public.store_members b on b.store_id = a.store_id
    where a.user_id = (select auth.uid()) and b.user_id = p_user_id
  );
$$;

revoke all on function private.is_member(uuid, public.member_role[]) from public, anon;
revoke all on function private.shares_store_with(uuid) from public, anon;
grant execute on function private.is_member(uuid, public.member_role[]) to authenticated;
grant execute on function private.shares_store_with(uuid) to authenticated;

alter table public.profiles enable row level security;
alter table public.stores enable row level security;
alter table public.store_members enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.price_history enable row level security;
alter table public.stock_history enable row level security;
alter table public.customers enable row level security;
alter table public.customer_tab_entries enable row level security;
alter table public.sales enable row level security;
alter table public.sale_items enable row level security;
alter table public.feedback enable row level security;
alter table private.join_attempts enable row level security;

-- profiles: you, and people who share a store with you (for "updated by Mama")
create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid()) or private.shares_store_with(id));
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- stores: members read; only owners edit. Creating a store goes through create_store().
create policy stores_select on public.stores for select to authenticated
  using (private.is_member(id));
create policy stores_update on public.stores for update to authenticated
  using (private.is_member(id, array['owner']::public.member_role[]))
  with check (private.is_member(id, array['owner']::public.member_role[]));

-- store_members: members see the roster; owners change roles; owners remove anyone, anyone may leave.
-- Joining goes through join_store(); the last owner can never be removed (trigger).
create policy members_select on public.store_members for select to authenticated
  using (private.is_member(store_id));
create policy members_update on public.store_members for update to authenticated
  using (private.is_member(store_id, array['owner']::public.member_role[]))
  with check (private.is_member(store_id, array['owner']::public.member_role[]));
create policy members_delete on public.store_members for delete to authenticated
  using (private.is_member(store_id, array['owner']::public.member_role[]) or user_id = (select auth.uid()));

-- categories and products: all members read; owners and co-managers write
create policy categories_select on public.categories for select to authenticated
  using (private.is_member(store_id));
create policy categories_insert on public.categories for insert to authenticated
  with check (private.is_member(store_id, array['owner', 'co_manager']::public.member_role[]));
create policy categories_update on public.categories for update to authenticated
  using (private.is_member(store_id, array['owner', 'co_manager']::public.member_role[]))
  with check (private.is_member(store_id, array['owner', 'co_manager']::public.member_role[]));
create policy categories_delete on public.categories for delete to authenticated
  using (private.is_member(store_id, array['owner', 'co_manager']::public.member_role[]));

create policy products_select on public.products for select to authenticated
  using (private.is_member(store_id));
create policy products_insert on public.products for insert to authenticated
  with check (private.is_member(store_id, array['owner', 'co_manager']::public.member_role[]));
create policy products_update on public.products for update to authenticated
  using (private.is_member(store_id, array['owner', 'co_manager']::public.member_role[]))
  with check (private.is_member(store_id, array['owner', 'co_manager']::public.member_role[]));
-- no delete policy: products are archived, never deleted

-- history: owners and co-managers read; rows are written only by triggers
create policy price_history_select on public.price_history for select to authenticated
  using (private.is_member(store_id, array['owner', 'co_manager']::public.member_role[]));
create policy stock_history_select on public.stock_history for select to authenticated
  using (private.is_member(store_id, array['owner', 'co_manager']::public.member_role[]));

-- customers: all members read (cashiers pick a customer at checkout); owners and co-managers write.
-- credit_balance is never writable by clients.
create policy customers_select on public.customers for select to authenticated
  using (private.is_member(store_id));
create policy customers_insert on public.customers for insert to authenticated
  with check (private.is_member(store_id, array['owner', 'co_manager']::public.member_role[]));
create policy customers_update on public.customers for update to authenticated
  using (private.is_member(store_id, array['owner', 'co_manager']::public.member_role[]))
  with check (private.is_member(store_id, array['owner', 'co_manager']::public.member_role[]));
create policy customers_delete on public.customers for delete to authenticated
  using (private.is_member(store_id, array['owner', 'co_manager']::public.member_role[]));

create policy tab_entries_select on public.customer_tab_entries for select to authenticated
  using (private.is_member(store_id, array['owner', 'co_manager']::public.member_role[]));

-- sales: the owner sees the whole receipt log; everyone else sees only their own sales
create policy sales_select on public.sales for select to authenticated
  using (
    private.is_member(store_id, array['owner']::public.member_role[])
    or (cashier_id = (select auth.uid()) and private.is_member(store_id))
  );
create policy sale_items_select on public.sale_items for select to authenticated
  using (exists (select 1 from public.sales s where s.id = sale_items.sale_id));

-- feedback: write and read your own
create policy feedback_select on public.feedback for select to authenticated
  using (user_id = (select auth.uid()));
create policy feedback_insert on public.feedback for insert to authenticated
  with check (user_id = (select auth.uid()));

-- Least privilege: start from nothing, grant exactly what the policies above can use.
revoke all on all tables in schema public from anon, authenticated;

grant select on public.profiles to authenticated;
grant update (display_name) on public.profiles to authenticated;

-- invite_code and next_receipt_no are not readable: owners get the code via get_invite_code().
-- Because of that, always list columns explicitly when selecting from stores (no select *).
grant select (id, name, tagline, logo_path, banner_path, address, phone, tax_rate, receipt_footer,
              currency, time_zone, allow_cashier_utang, created_at)
  on public.stores to authenticated;
grant update (name, tagline, logo_path, banner_path, address, phone, tax_rate, receipt_footer,
              currency, time_zone, allow_cashier_utang)
  on public.stores to authenticated;

grant select on public.store_members to authenticated;
grant update (role) on public.store_members to authenticated;
grant delete on public.store_members to authenticated;

grant select, delete on public.categories to authenticated;
grant insert (store_id, name), update (name) on public.categories to authenticated;

grant select on public.products to authenticated;
grant insert (store_id, name, barcode, category_id, description, image_path, cost_price, selling_price,
              stock, low_stock_level, low_stock_flag, pieces_per_pack, pack_cost, is_archived)
  on public.products to authenticated;
grant update (name, barcode, category_id, description, image_path, cost_price, selling_price,
              stock, low_stock_level, low_stock_flag, pieces_per_pack, pack_cost, is_archived)
  on public.products to authenticated;

grant select on public.price_history, public.stock_history to authenticated;

grant select, delete on public.customers to authenticated;
grant insert (store_id, name, phone, notes), update (name, phone, notes) on public.customers to authenticated;

grant select on public.customer_tab_entries, public.sales, public.sale_items to authenticated;

grant select on public.feedback to authenticated;
grant insert (user_id, rating, message) on public.feedback to authenticated;
