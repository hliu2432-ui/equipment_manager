-- 点检待办表（CloudBase PostgreSQL）
create table if not exists public.todos (
  id bigserial primary key,
  title text not null,
  status text not null default 'pending' check (status in ('pending', 'done')),
  due_date date,
  created_at timestamptz not null default now()
);

create index if not exists todos_status_due_date_idx
  on public.todos (status, due_date);

-- 云开发 PostgreSQL：请在控制台的数据权限中给对应角色开放
-- select / insert / update / delete。
