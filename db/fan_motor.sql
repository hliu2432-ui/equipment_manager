-- 运行数据 / 风机电机专用表（CloudBase PostgreSQL）
-- 需在 CloudBase 控制台为对应的服务端 API Key 角色开放 select/insert/update/delete 权限。

create table if not exists public.run_fan_motor_device (
  id bigserial primary key,
  device_no text not null,
  main_system_code text,
  device_name text not null,
  device_category text,
  install_addr text,
  use_dept text,
  inspector text,
  equip_status text,
  remark text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists run_fan_motor_device_device_no_idx
  on public.run_fan_motor_device (device_no);
create index if not exists run_fan_motor_device_system_name_idx
  on public.run_fan_motor_device (main_system_code, device_name);

create table if not exists public.run_fan_motor_monthly (
  id bigserial primary key,
  device_id bigint not null references public.run_fan_motor_device (id) on delete cascade,
  device_name text,
  record_month text not null,
  record_date date,
  dust_total_pressure numeric,
  remark text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint run_fan_motor_monthly_month_check
    check (record_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$')
);

create unique index if not exists run_fan_motor_monthly_device_month_key
  on public.run_fan_motor_monthly (device_id, record_month);
create index if not exists run_fan_motor_monthly_record_month_idx
  on public.run_fan_motor_monthly (record_month);
create index if not exists run_fan_motor_monthly_record_date_idx
  on public.run_fan_motor_monthly (record_date);

create table if not exists public.run_fan_motor_measurement (
  id bigserial primary key,
  monthly_id bigint not null references public.run_fan_motor_monthly (id) on delete cascade,
  device_id bigint not null references public.run_fan_motor_device (id) on delete cascade,
  record_month text not null,
  measure_group text not null,
  position text,
  axis text,
  value numeric,
  unit text,
  created_at timestamptz not null default now(),
  constraint run_fan_motor_measurement_group_check
    check (
      measure_group in (
        'fan_vibration',
        'fan_temperature',
        'motor_vibration',
        'motor_temperature',
        'motor_phase_temperature'
      )
    )
);

create index if not exists run_fan_motor_measurement_monthly_idx
  on public.run_fan_motor_measurement (monthly_id);
create index if not exists run_fan_motor_measurement_device_month_idx
  on public.run_fan_motor_measurement (device_id, record_month);
create index if not exists run_fan_motor_measurement_group_idx
  on public.run_fan_motor_measurement (measure_group, position, axis);
