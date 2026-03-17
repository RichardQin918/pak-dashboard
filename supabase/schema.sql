-- Supabase SQL schema for PakDashboard
-- Run this in your Supabase project's SQL editor or via migrations.

-- 1) ENUMS
create type public.user_role as enum ('admin', 'manufacturer');

create type public.order_status as enum (
  'open',
  'claimed',
  'in_production',
  'completed',
  'cancelled'
);

create type public.payment_status as enum (
  'pending',
  'authorized',
  'captured',
  'refunded',
  'failed'
);


-- 1b) UPDATED-AT TRIGGER FUNCTION
-- Generic trigger to keep an "updated_at" column in sync.
-- Note: trigger functions cannot declare arguments; we ignore any passed args.
create or replace function public.moddatetime()
returns trigger as $$
begin
  new."updated_at" = now();
  return new;
end;
$$ language plpgsql;


-- 2) USERS / PROFILES
-- Uses Supabase auth.users as the auth source.
-- This table holds app-specific profile & role.

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role public.user_role not null default 'manufacturer',
  full_name text,
  company_name text,
  company_website text,
  country text,
  -- for manufacturers: capabilities & categories they serve
  capabilities text[],
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists profiles_role_idx on public.profiles (role);

create trigger profiles_set_updated_at
before update on public.profiles
for each row
execute procedure public.moddatetime(updated_at);


-- 3) PRODUCTS
-- Products / SKUs that need packaging.
-- Owned by an admin (brand owner).

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid not null references public.profiles(id) on delete restrict,
  name text not null,
  brand text not null,
  description text,
  category text,
  -- high level packaging intent, e.g. "coffee bean pouch", "serum bottle"
  packaging_brief text,
  -- optional JSON with structured attributes (size, material, etc.)
  attributes jsonb default '{}'::jsonb,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists products_admin_id_idx on public.products (admin_id);

create trigger products_set_updated_at
before update on public.products
for each row
execute procedure public.moddatetime(updated_at);


-- 4) ORDERS
-- A specific packaging job / order.

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  -- human friendly external id like PKG-001
  external_id text unique,

  product_id uuid references public.products(id) on delete set null,

  created_by_admin_id uuid not null references public.profiles(id) on delete restrict,
  claimed_by_manufacturer_id uuid references public.profiles(id) on delete set null,

  status public.order_status not null default 'open',

  title text not null,
  brand text not null,
  description text not null,

  packaging_type text,
  dimensions text,
  material text,
  finish text,

  quantity integer,
  target_production_date date,

  brief_url text,
  notes_for_manufacturers text,

  -- pricing / quote details (optional)
  currency text default 'USD',
  unit_price numeric(12,2),
  total_price numeric(14,2),

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists orders_created_by_admin_id_idx
  on public.orders (created_by_admin_id);

create index if not exists orders_claimed_by_manufacturer_id_idx
  on public.orders (claimed_by_manufacturer_id);

create index if not exists orders_status_idx
  on public.orders (status);

create trigger orders_set_updated_at
before update on public.orders
for each row
execute procedure public.moddatetime(updated_at);


-- 5) PAYMENTS
-- Tracks payments for each order (could be deposits, milestones, final payments).

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,

  status public.payment_status not null default 'pending',
  amount numeric(14,2) not null,
  currency text not null default 'USD',

  -- integration details (Stripe / other PSP)
  provider text,
  provider_payment_id text,
  provider_client_secret text,

  -- optional breakdown / metadata
  metadata jsonb default '{}'::jsonb,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists payments_order_id_idx on public.payments (order_id);

create trigger payments_set_updated_at
before update on public.payments
for each row
execute procedure public.moddatetime(updated_at);


-- 6) RLS POLICIES

-- Enable RLS
alter table public.profiles enable row level security;
alter table public.products enable row level security;
alter table public.orders enable row level security;
alter table public.payments enable row level security;


-- Helper: policy condition for "current user is this profile row"
-- We’ll use direct expressions below instead of a function for clarity.


-- 5b) AUTO-CREATE PROFILE ON SIGN-UP
-- When a new row is inserted into auth.users, create a matching profile
-- using role/company_name from raw_user_meta_data (set in signUp options).
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, role, company_name, full_name)
  values (
    new.id,
    coalesce(
      (new.raw_user_meta_data->>'role')::public.user_role,
      'manufacturer'
    ),
    nullif(trim(new.raw_user_meta_data->>'company_name'), ''),
    nullif(trim(new.raw_user_meta_data->>'full_name'), '')
  );
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute procedure public.handle_new_user();


-- 5c) RPC: create profile for current user if missing (bypasses RLS, no client INSERT needed)
create or replace function public.ensure_my_profile()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  role_val public.user_role;
  cname text;
  fname text;
begin
  if uid is null then
    return;
  end if;
  select
    coalesce((raw_user_meta_data->>'role')::public.user_role, 'manufacturer'),
    nullif(trim(raw_user_meta_data->>'company_name'), ''),
    nullif(trim(raw_user_meta_data->>'full_name'), '')
  into role_val, cname, fname
  from auth.users
  where id = uid;
  insert into public.profiles (id, role, company_name, full_name)
  values (uid, coalesce(role_val, 'manufacturer'), cname, fname)
  on conflict (id) do nothing;
end;
end;
$$;

-- PROFILES
drop policy if exists "profiles_self_select" on public.profiles;
create policy "profiles_self_select"
  on public.profiles
  for select
  using (auth.uid() = id);

drop policy if exists "profiles_self_insert" on public.profiles;
create policy "profiles_self_insert"
  on public.profiles
  for insert
  with check (auth.uid() = id);

drop policy if exists "profiles_self_update" on public.profiles;
create policy "profiles_self_update"
  on public.profiles
  for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Allow service role / admin dashboard to manage everything by bypassing RLS.


-- PRODUCTS
drop policy if exists "products_admin_own" on public.products;
create policy "products_admin_own"
  on public.products
  for all
  using (
    admin_id = auth.uid()
  )
  with check (
    admin_id = auth.uid()
  );


-- ORDERS
-- Admins: can see and manage orders they created.
drop policy if exists "orders_admin_own" on public.orders;
create policy "orders_admin_own"
  on public.orders
  for all
  using (created_by_admin_id = auth.uid())
  with check (created_by_admin_id = auth.uid());

-- Manufacturers: can see orders they have claimed or are producing.
drop policy if exists "orders_manufacturer_claimed" on public.orders;
create policy "orders_manufacturer_claimed"
  on public.orders
  for select
  using (claimed_by_manufacturer_id = auth.uid());

-- (Optional) Let manufacturers see all open orders to be able to claim them.
drop policy if exists "orders_anyone_see_open" on public.orders;
create policy "orders_anyone_see_open"
  on public.orders
  for select
  using (status = 'open');


-- PAYMENTS
-- Visible to admins who own the order, and manufacturers assigned to it.
drop policy if exists "payments_admin_or_assigned_mfr" on public.payments;
create policy "payments_admin_or_assigned_mfr"
  on public.payments
  for select
  using (
    exists (
      select 1
      from public.orders o
      where o.id = payments.order_id
        and (
          o.created_by_admin_id = auth.uid()
          or o.claimed_by_manufacturer_id = auth.uid()
        )
    )
  );

