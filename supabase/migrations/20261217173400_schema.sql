-- ShopLi schema: tables, constraints and indexes.
-- Every business row carries store_id; people reach a store through store_members.
-- Money is numeric(12,2). Rounding is half-up (numeric round() rounds half away from zero).

create schema if not exists private;

create type public.member_role as enum ('owner', 'co_manager', 'cashier');
create type public.payment_method as enum ('cash', 'ewallet', 'card', 'utang');

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (length(btrim(display_name)) > 0),
  created_at timestamptz not null default now()
);

create table public.stores (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) > 0),
  tagline text,
  logo_path text,
  banner_path text,
  address text,
  phone text,
  tax_rate numeric(5,2) not null default 0 check (tax_rate >= 0 and tax_rate <= 100),
  receipt_footer text,
  currency text not null default 'PHP',
  time_zone text not null default 'Asia/Manila',
  invite_code char(6) not null unique check (invite_code ~ '^[0-9]{6}$'),
  next_receipt_no bigint not null default 1 check (next_receipt_no >= 1),
  allow_cashier_utang boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.store_members (
  store_id uuid not null references public.stores (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role public.member_role not null default 'cashier',
  joined_at timestamptz not null default now(),
  primary key (store_id, user_id)
);
create index store_members_user_id_idx on public.store_members (user_id);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores (id) on delete cascade,
  name text not null check (length(btrim(name)) > 0),
  unique (store_id, name),
  unique (store_id, id)
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores (id) on delete cascade,
  name text not null check (length(btrim(name)) > 0),
  barcode text check (barcode is null or length(btrim(barcode)) > 0),
  category_id uuid,
  description text,
  image_path text,
  cost_price numeric(12,2) not null default 0 check (cost_price >= 0),
  selling_price numeric(12,2) not null default 0 check (selling_price >= 0),
  stock integer not null default 0 check (stock >= 0),
  low_stock_level integer not null default 0 check (low_stock_level >= 0),
  low_stock_flag boolean not null default false,
  pieces_per_pack integer check (pieces_per_pack is null or pieces_per_pack > 0),
  pack_cost numeric(12,2) check (pack_cost is null or pack_cost >= 0),
  is_archived boolean not null default false,
  -- price stamp: who last changed a price, and when
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  -- bumped on ANY change; the offline cache syncs by this column
  modified_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (store_id, id),
  foreign key (store_id, category_id) references public.categories (store_id, id)
    on delete set null (category_id)
);
create unique index products_store_barcode_active_uq
  on public.products (store_id, barcode) where is_archived = false and barcode is not null;
create index products_store_modified_idx on public.products (store_id, modified_at);
create index products_store_category_idx on public.products (store_id, category_id);
create index products_updated_by_idx on public.products (updated_by);

create table public.price_history (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null,
  product_id uuid not null,
  price_type text not null check (price_type in ('selling', 'cost')),
  old_price numeric(12,2) not null,
  new_price numeric(12,2) not null,
  changed_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (store_id, product_id) references public.products (store_id, id) on delete cascade
);
create index price_history_product_idx on public.price_history (product_id, created_at desc);
create index price_history_changed_by_idx on public.price_history (changed_by);

create table public.stock_history (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null,
  product_id uuid not null,
  change_amount integer not null check (change_amount <> 0),
  reason text not null check (reason in ('sale', 'restock', 'correction', 'void')),
  changed_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (store_id, product_id) references public.products (store_id, id) on delete cascade
);
create index stock_history_product_idx on public.stock_history (product_id, created_at desc);
create index stock_history_changed_by_idx on public.stock_history (changed_by);

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores (id) on delete cascade,
  name text not null check (length(btrim(name)) > 0),
  phone text,
  notes text,
  credit_balance numeric(12,2) not null default 0 check (credit_balance >= 0),
  created_at timestamptz not null default now(),
  unique (store_id, id)
);
create index customers_store_idx on public.customers (store_id, name);

create table public.sales (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores (id) on delete cascade,
  receipt_no bigint not null,
  customer_id uuid,
  cashier_id uuid references public.profiles (id) on delete set null,
  subtotal numeric(12,2) not null check (subtotal >= 0),
  discount numeric(12,2) not null default 0 check (discount >= 0),
  tax numeric(12,2) not null default 0 check (tax >= 0),
  total numeric(12,2) not null check (total >= 0),
  payment_method public.payment_method not null,
  amount_tendered numeric(12,2) not null default 0 check (amount_tendered >= 0),
  change_due numeric(12,2) not null default 0 check (change_due >= 0),
  created_at timestamptz not null default now(),
  check (discount <= subtotal),
  unique (store_id, receipt_no),
  unique (store_id, id),
  foreign key (store_id, customer_id) references public.customers (store_id, id)
    on delete set null (customer_id)
);
create index sales_store_created_idx on public.sales (store_id, created_at desc);
create index sales_customer_idx on public.sales (customer_id);
create index sales_cashier_idx on public.sales (cashier_id);

create table public.sale_items (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.sales (id) on delete cascade,
  store_id uuid not null,
  product_id uuid not null,
  product_name text not null,
  quantity integer not null check (quantity > 0),
  unit_price numeric(12,2) not null check (unit_price >= 0),
  unit_cost numeric(12,2) not null check (unit_cost >= 0),
  line_total numeric(12,2) not null check (line_total >= 0),
  foreign key (store_id, product_id) references public.products (store_id, id) on delete restrict
);
create index sale_items_sale_idx on public.sale_items (sale_id);
create index sale_items_product_idx on public.sale_items (store_id, product_id);

create table public.customer_tab_entries (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null,
  customer_id uuid not null,
  amount numeric(12,2) not null check (amount <> 0),
  sale_id uuid,
  recorded_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (store_id, customer_id) references public.customers (store_id, id) on delete cascade,
  foreign key (store_id, sale_id) references public.sales (store_id, id) on delete set null (sale_id)
);
create index tab_entries_customer_idx on public.customer_tab_entries (customer_id, created_at desc);
create index tab_entries_sale_idx on public.customer_tab_entries (sale_id);
create index tab_entries_recorded_by_idx on public.customer_tab_entries (recorded_by);

create table public.feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  message text,
  created_at timestamptz not null default now()
);
create index feedback_user_idx on public.feedback (user_id);

-- Failed join-code guesses, so a 6-digit code cannot be brute-forced.
create table private.join_attempts (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  created_at timestamptz not null default now()
);
create index join_attempts_user_idx on private.join_attempts (user_id, created_at);
