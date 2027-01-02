-- 运行数据 / 基础管理（原烧除尘基础管理检查问题清单）专用表（CloudBase PostgreSQL）
-- 需在 CloudBase 控制台为服务端 API Key 角色开放 select/insert/update/delete 权限。

create table if not exists public.run_basic_area (
  id bigserial primary key,
  area_code text not null,
  main_system_code text,
  area_name text not null,
  workshop text,
  inspector text,
  equip_status text,
  remark text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists run_basic_area_area_name_idx
  on public.run_basic_area (area_name);
create index if not exists run_basic_area_area_code_idx
  on public.run_basic_area (area_code);

create table if not exists public.run_basic_check (
  id bigserial primary key,
  area_id bigint not null references public.run_basic_area (id) on delete cascade,
  area_name text,
  issue_content text not null,
  check_date date,
  responsible_person text,
  finish_status text not null default '未完成',
  process_opinion text,
  remark text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists run_basic_check_area_id_idx
  on public.run_basic_check (area_id);
create index if not exists run_basic_check_check_date_idx
  on public.run_basic_check (check_date);
create index if not exists run_basic_check_finish_status_idx
  on public.run_basic_check (finish_status);
create index if not exists run_basic_check_responsible_idx
  on public.run_basic_check (responsible_person);

create table if not exists public.run_basic_attachment (
  id bigserial primary key,
  check_id bigint not null references public.run_basic_check (id) on delete cascade,
  area_id bigint not null references public.run_basic_area (id) on delete cascade,
  attachment_type text not null,
  attachment_url text,
  remark text,
  created_at timestamptz not null default now()
);

create unique index if not exists run_basic_attachment_check_type_key
  on public.run_basic_attachment (check_id, attachment_type);
create index if not exists run_basic_attachment_area_idx
  on public.run_basic_attachment (area_id);
