-- 运行数据 / 排放检测（滤袋滤筒月度自查与异常复测）专用表（CloudBase PostgreSQL）
-- 需在 CloudBase 控制台为服务端 API Key 角色开放 select/insert/update/delete 权限。

create table if not exists public.run_emission_device (
  id bigserial primary key,
  device_no text not null,
  main_system_code text,
  device_name text not null,
  work_area text,
  inspector text,
  device_type text,
  self_check_cycle_month numeric,
  self_check_cycle_year numeric,
  equip_status text,
  remark text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists run_emission_device_device_no_idx
  on public.run_emission_device (device_no);
create index if not exists run_emission_device_name_idx
  on public.run_emission_device (device_name);
create index if not exists run_emission_device_work_area_idx
  on public.run_emission_device (work_area);

create table if not exists public.run_emission_monthly (
  id bigserial primary key,
  device_id bigint not null references public.run_emission_device (id) on delete cascade,
  device_name text,
  record_month text not null,
  check_time date,
  check_method text,
  check_result text,
  abnormal_retest_time date,
  abnormal_retest_result text,
  remark text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint run_emission_monthly_month_check
    check (record_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$')
);

create unique index if not exists run_emission_monthly_device_month_key
  on public.run_emission_monthly (device_id, record_month);
create index if not exists run_emission_monthly_record_month_idx
  on public.run_emission_monthly (record_month);
create index if not exists run_emission_monthly_check_result_idx
  on public.run_emission_monthly (check_result);

create table if not exists public.run_emission_retest (
  id bigserial primary key,
  monthly_id bigint not null references public.run_emission_monthly (id) on delete cascade,
  device_id bigint not null references public.run_emission_device (id) on delete cascade,
  record_month text not null,
  retest_time date,
  retest_result text,
  attachment_url text,
  remark text,
  created_at timestamptz not null default now()
);

create index if not exists run_emission_retest_monthly_idx
  on public.run_emission_retest (monthly_id);
create index if not exists run_emission_retest_device_month_idx
  on public.run_emission_retest (device_id, record_month);
create index if not exists run_emission_retest_time_idx
  on public.run_emission_retest (retest_time);
