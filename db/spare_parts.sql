-- 备件库存 / 备件履历 / 采购计划（CloudBase PostgreSQL）
-- 实际表已存在；本文件用于登记字段、索引和业务规则。

create table if not exists public.spare_parts (
  id bigserial primary key,
  warehouse_code text,
  warehouse_location text,
  part_no text not null,
  part_name text not null,
  spec text,
  unit text,
  category text,
  opening_qty numeric not null default 0,
  inbound_qty numeric not null default 0,
  outbound_qty numeric not null default 0,
  balance_qty numeric not null default 0,
  safety_stock numeric not null default 0,
  stock_status text not null default '正常',
  install_location text,
  operator text,
  inbound_time text,
  outbound_time text,
  related_device text,
  remark text,
  image_flag text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists spare_parts_part_no_idx
  on public.spare_parts (part_no);
create index if not exists spare_parts_warehouse_location_idx
  on public.spare_parts (warehouse_location);
create index if not exists spare_parts_install_location_idx
  on public.spare_parts (install_location);
create index if not exists spare_parts_stock_status_idx
  on public.spare_parts (stock_status);

create table if not exists public.spare_part_history (
  id bigserial primary key,
  spare_part_id bigint references public.spare_parts (id) on delete set null,
  warehouse_code text,
  warehouse_location text,
  part_no text,
  part_name text,
  spec text,
  unit text,
  change_type text,
  qty numeric,
  install_location text,
  operator text,
  related_device text,
  change_date date,
  remark text,
  created_at timestamptz not null default now()
);

create index if not exists spare_part_history_part_idx
  on public.spare_part_history (spare_part_id);
create index if not exists spare_part_history_install_location_idx
  on public.spare_part_history (install_location);
create index if not exists spare_part_history_change_date_idx
  on public.spare_part_history (change_date);

create table if not exists public.purchase_plan (
  id bigserial primary key,
  quarter text not null,
  part_id bigint references public.spare_parts (id) on delete set null,
  warehouse_code text,
  warehouse_location text,
  part_no text,
  part_name text,
  spec text,
  unit text,
  install_location text,
  balance_qty numeric,
  safety_stock numeric,
  suggest_qty numeric not null default 0,
  unit text,
  required_date date,
  status text not null default '待采购',
  remark text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists purchase_plan_quarter_part_key
  on public.purchase_plan (quarter, part_id);
create index if not exists purchase_plan_quarter_idx
  on public.purchase_plan (quarter);
