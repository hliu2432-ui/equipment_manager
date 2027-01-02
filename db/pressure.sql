-- 运行数据 / 压差倾向专用表（CloudBase PostgreSQL）
-- 需在 CloudBase 控制台为服务端 API Key 角色开放 select/insert/update/delete 权限。

create table if not exists public.run_pressure_device (
  id bigserial primary key,
  device_no text not null,
  main_system_code text,
  device_name text not null,
  workshop text,
  inspector text,
  equip_status text,
  remark text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists run_pressure_device_name_idx
  on public.run_pressure_device (device_name);
create index if not exists run_pressure_device_workshop_idx
  on public.run_pressure_device (workshop);

create table if not exists public.run_pressure_chamber (
  id bigserial primary key,
  device_id bigint not null references public.run_pressure_device (id) on delete cascade,
  device_name text,
  chamber_no text not null,
  chamber_name text,
  remark text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists run_pressure_chamber_device_no_key
  on public.run_pressure_chamber (device_id, chamber_no);
create index if not exists run_pressure_chamber_device_idx
  on public.run_pressure_chamber (device_id);

create table if not exists public.run_pressure_monthly (
  id bigserial primary key,
  device_id bigint not null references public.run_pressure_device (id) on delete cascade,
  chamber_id bigint not null references public.run_pressure_chamber (id) on delete cascade,
  device_name text,
  chamber_no text,
  record_month text not null,
  pressure_diff numeric,
  data_status text not null default 'normal',
  remark text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint run_pressure_monthly_month_check
    check (record_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$')
);

create unique index if not exists run_pressure_monthly_device_chamber_month_key
  on public.run_pressure_monthly (device_id, chamber_id, record_month);
create index if not exists run_pressure_monthly_record_month_idx
  on public.run_pressure_monthly (record_month);
create index if not exists run_pressure_monthly_data_status_idx
  on public.run_pressure_monthly (data_status);
