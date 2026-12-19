-- Hermes 每日检修日报（CloudBase PostgreSQL）
create table if not exists public.daily_reports (
  id bigserial primary key,
  report_date date not null,
  content text not null,
  created_at timestamptz not null default now()
);

create index if not exists daily_reports_report_date_idx
  on public.daily_reports (report_date);

-- 云开发 PostgreSQL：请在控制台的数据权限中给对应角色开放
-- select / insert / update / delete。
