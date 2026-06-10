-- SupplyPulse v2 — canonical schema. Run once in Supabase SQL Editor.
create extension if not exists "uuid-ossp";

-- ============ Organizations & membership ============
create table if not exists organizations (
  id uuid primary key default uuid_generate_v4(),
  name text not null,
  created_at timestamptz not null default now()
);

create table if not exists org_members (
  org_id uuid not null references organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('admin','member')) default 'member',
  created_at timestamptz not null default now(),
  primary key (org_id, user_id)
);

create table if not exists org_invites (
  id uuid primary key default uuid_generate_v4(),
  org_id uuid not null references organizations(id) on delete cascade,
  token text not null unique default replace(uuid_generate_v4()::text || uuid_generate_v4()::text, '-', ''),
  role text not null check (role in ('admin','member')) default 'member',
  created_by uuid references auth.users(id),
  expires_at timestamptz not null default now() + interval '14 days',
  created_at timestamptz not null default now()
);

-- Security-definer helpers (avoid recursive RLS on org_members)
create or replace function public.user_org_ids() returns setof uuid
language sql security definer stable set search_path = public as
$$ select org_id from org_members where user_id = auth.uid() $$;

create or replace function public.user_is_org_admin(p_org uuid) returns boolean
language sql security definer stable set search_path = public as
$$ select exists(select 1 from org_members where org_id = p_org and user_id = auth.uid() and role = 'admin') $$;

-- Atomic signup helper: create org + admin membership
create or replace function public.create_organization(p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_org uuid;
begin
  insert into organizations(name) values (p_name) returning id into v_org;
  insert into org_members(org_id, user_id, role) values (v_org, auth.uid(), 'admin');
  return v_org;
end $$;

-- Atomic invite redemption
create or replace function public.redeem_invite(p_token text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_inv org_invites%rowtype;
begin
  select * into v_inv from org_invites where token = p_token and expires_at > now();
  if not found then raise exception 'Invite link is invalid or expired'; end if;
  insert into org_members(org_id, user_id, role) values (v_inv.org_id, auth.uid(), v_inv.role)
    on conflict (org_id, user_id) do nothing;
  return v_inv.org_id;
end $$;

-- ============ Domain tables (all org-scoped) ============
create table if not exists purchase_orders (
  id uuid primary key default uuid_generate_v4(),
  org_id uuid not null references organizations(id) on delete cascade,
  created_by uuid references auth.users(id),
  po_number text not null,
  supplier text not null,
  sku text not null,
  sku_description text default '',
  quantity numeric not null check (quantity > 0),
  order_date date not null,
  requested_delivery_date date not null,
  unit_cost numeric not null default 0,
  freight_cost numeric default 0,
  insurance_cost numeric default 0,
  customs_fees numeric default 0,
  other_fees numeric default 0,
  notes text,
  created_at timestamptz not null default now(),
  unique (org_id, po_number, sku)
);

create table if not exists shipments (
  id uuid primary key default uuid_generate_v4(),
  org_id uuid not null references organizations(id) on delete cascade,
  created_by uuid references auth.users(id),
  po_number text not null,
  sku text not null,
  actual_delivery_date date not null,
  quantity_received numeric not null check (quantity_received >= 0),
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists inventory_items (
  id uuid primary key default uuid_generate_v4(),
  org_id uuid not null references organizations(id) on delete cascade,
  created_by uuid references auth.users(id),
  sku text not null,
  description text default '',
  quantity_on_hand numeric not null default 0,
  reorder_point numeric,
  site text,
  location text,
  notes text,
  updated_at timestamptz not null default now(),
  unique (org_id, sku)
);

create table if not exists historical_sales (
  id uuid primary key default uuid_generate_v4(),
  org_id uuid not null references organizations(id) on delete cascade,
  created_by uuid references auth.users(id),
  sku text not null,
  sale_date date not null,
  quantity_sold numeric not null check (quantity_sold >= 0),
  created_at timestamptz not null default now()
);

create table if not exists supplier_ratings (
  id uuid primary key default uuid_generate_v4(),
  org_id uuid not null references organizations(id) on delete cascade,
  created_by uuid references auth.users(id),
  supplier text not null,
  quality_rating int check (quality_rating between 1 and 5),
  communication_rating int check (communication_rating between 1 and 5),
  updated_at timestamptz not null default now(),
  unique (org_id, supplier)
);

create table if not exists forecasts (
  id uuid primary key default uuid_generate_v4(),
  org_id uuid not null references organizations(id) on delete cascade,
  created_by uuid references auth.users(id),
  sku text not null,
  method text not null,
  parameters jsonb not null default '{}',
  points jsonb not null default '[]',          -- [{period, qty}]
  manual_override jsonb,                       -- same shape, optional
  updated_at timestamptz not null default now(),
  unique (org_id, sku)
);

create table if not exists custom_alert_rules (
  id uuid primary key default uuid_generate_v4(),
  org_id uuid not null references organizations(id) on delete cascade,
  created_by uuid references auth.users(id),
  name text not null,
  rule_type text not null check (rule_type in ('po_delay','stock_level')),
  target_sku text,
  target_supplier text,
  condition text not null check (condition in ('greater_than','less_than')),
  threshold numeric not null,
  severity text not null check (severity in ('info','warning','error')) default 'warning',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists notes (
  id uuid primary key default uuid_generate_v4(),
  org_id uuid not null references organizations(id) on delete cascade,
  created_by uuid references auth.users(id),
  entity_type text not null check (entity_type in ('PO','SKU','Supplier')),
  entity_id text not null,
  body text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists attachments (
  id uuid primary key default uuid_generate_v4(),
  org_id uuid not null references organizations(id) on delete cascade,
  created_by uuid references auth.users(id),
  entity_type text not null check (entity_type in ('PO','SKU','Supplier')),
  entity_id text not null,
  file_name text not null,
  file_type text,
  file_size bigint,
  storage_path text not null,
  created_at timestamptz not null default now()
);

create table if not exists import_history (
  id uuid primary key default uuid_generate_v4(),
  org_id uuid not null references organizations(id) on delete cascade,
  created_by uuid references auth.users(id),
  file_name text not null,
  import_type text not null check (import_type in ('PO','Shipment','Inventory','Sales')),
  record_count int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists activity_log (
  id uuid primary key default uuid_generate_v4(),
  org_id uuid not null references organizations(id) on delete cascade,
  user_id uuid references auth.users(id),
  action text not null,
  entity_type text,
  entity_id text,
  detail text,
  created_at timestamptz not null default now()
);

create table if not exists ai_insights (
  id uuid primary key default uuid_generate_v4(),
  org_id uuid not null references organizations(id) on delete cascade,
  entity_type text not null,
  entity_id text not null,
  input_hash text not null,
  content text not null,
  model text not null,
  created_at timestamptz not null default now(),
  unique (org_id, input_hash)
);

-- ============ Indexes ============
create index if not exists idx_po_org on purchase_orders(org_id);
create index if not exists idx_po_supplier on purchase_orders(org_id, supplier);
create index if not exists idx_po_sku on purchase_orders(org_id, sku);
create index if not exists idx_ship_org on shipments(org_id);
create index if not exists idx_ship_po on shipments(org_id, po_number, sku);
create index if not exists idx_inv_org on inventory_items(org_id);
create index if not exists idx_sales_org_sku on historical_sales(org_id, sku, sale_date);
create index if not exists idx_notes_entity on notes(org_id, entity_type, entity_id);
create index if not exists idx_activity_org on activity_log(org_id, created_at desc);

-- ============ RLS ============
alter table organizations enable row level security;
alter table org_members enable row level security;
alter table org_invites enable row level security;
alter table purchase_orders enable row level security;
alter table shipments enable row level security;
alter table inventory_items enable row level security;
alter table historical_sales enable row level security;
alter table supplier_ratings enable row level security;
alter table forecasts enable row level security;
alter table custom_alert_rules enable row level security;
alter table notes enable row level security;
alter table attachments enable row level security;
alter table import_history enable row level security;
alter table activity_log enable row level security;
alter table ai_insights enable row level security;

create policy org_read on organizations for select using (id in (select user_org_ids()));
create policy org_update on organizations for update using (user_is_org_admin(id));

create policy members_read on org_members for select using (org_id in (select user_org_ids()));
create policy members_admin_write on org_members for all using (user_is_org_admin(org_id));

create policy invites_read on org_invites for select using (user_is_org_admin(org_id));
create policy invites_write on org_invites for all using (user_is_org_admin(org_id));

-- Generic member policies for domain tables
do $$
declare t text;
begin
  foreach t in array array['purchase_orders','shipments','inventory_items','historical_sales',
    'supplier_ratings','forecasts','custom_alert_rules','notes','attachments','import_history',
    'activity_log','ai_insights']
  loop
    execute format('create policy %I_member_select on %I for select using (org_id in (select user_org_ids()))', t, t);
    execute format('create policy %I_member_insert on %I for insert with check (org_id in (select user_org_ids()))', t, t);
    execute format('create policy %I_member_update on %I for update using (org_id in (select user_org_ids()))', t, t);
    execute format('create policy %I_member_delete on %I for delete using (org_id in (select user_org_ids()))', t, t);
  end loop;
end $$;

-- ============ Storage bucket for attachments ============
insert into storage.buckets (id, name, public) values ('attachments','attachments', false)
  on conflict (id) do nothing;
create policy attach_rw on storage.objects for all
  using (bucket_id = 'attachments' and (storage.foldername(name))[1]::uuid in (select user_org_ids()))
  with check (bucket_id = 'attachments' and (storage.foldername(name))[1]::uuid in (select user_org_ids()));
