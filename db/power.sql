-- 运行数据 / 电量统计专用表（CloudBase PostgreSQL）
-- 需在 CloudBase 控制台为服务端 API Key 角色开放 select/insert/update/delete 权限。

create table if not exists public.run_power_device (
  id bigserial primary key,
  device_no text not null,
  main_system_code text,
  device_name text not null,
  factory_department text,
  branch_plant text,
  has_power_meter text not null default '有',
  rated_power_kw numeric,
  equip_status text,
  remark text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists run_power_device_device_name_idx
  on public.run_power_device (device_name);
create index if not exists run_power_device_department_idx
  on public.run_power_device (factory_department, branch_plant);
create index if not exists run_power_device_meter_idx
  on public.run_power_device (has_power_meter);

create table if not exists public.run_power_monthly (
  id bigserial primary key,
  device_id bigint not null references public.run_power_device (id) on delete cascade,
  device_name text,
  record_month text not null,
  running_current numeric,
  meter_reading numeric,
  meter_reading_time date,
  last_stop_hours numeric,
  remark text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint run_power_monthly_month_check
    check (record_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$')
);

create unique index if not exists run_power_monthly_device_month_key
  on public.run_power_monthly (device_id, record_month);
create index if not exists run_power_monthly_record_month_idx
  on public.run_power_monthly (record_month);
create index if not exists run_power_monthly_meter_time_idx
  on public.run_power_monthly (meter_reading_time);
