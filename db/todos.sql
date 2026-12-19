-- 点检待办表（CloudBase PostgreSQL）
create table if not exists public.todos (
  id bigserial primary key,
  title text not null,
  status text not null default 'pending' check (status in ('pending', 'done')),
  priority text not null default 'normal' check (priority in ('urgent', 'important', 'normal')),
  assignee text,
  inspector_id bigint,
  task_type text not null default 'single' check (task_type in ('single', 'recurring')),
  cycle text check (cycle in ('daily', 'weekly', 'monthly', 'yearly')),
  due_date date,
  created_at timestamptz not null default now()
);

-- 已有 todos 表时补字段
alter table public.todos add column if not exists assignee text;
alter table public.todos add column if not exists inspector_id bigint;
alter table public.todos add column if not exists priority text not null default 'normal';
alter table public.todos add column if not exists task_type text not null default 'single';
alter table public.todos add column if not exists cycle text;

-- 如果旧约束只允许 daily/weekly/monthly，需要放开 yearly
alter table public.todos drop constraint if exists todos_cycle_check;
alter table public.todos
  add constraint todos_cycle_check
  check (cycle is null or cycle in ('daily', 'weekly', 'monthly', 'yearly'));

create index if not exists todos_status_due_date_idx
  on public.todos (status, due_date);
create index if not exists todos_assignee_idx
  on public.todos (assignee);

-- 云开发 PostgreSQL：请在控制台的数据权限中给对应角色开放
-- select / insert / update / delete。
