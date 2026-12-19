-- 点检员基础表 + todos.inspector_id 迁移
create table if not exists public.inspectors (
  id bigserial primary key,
  name text not null,
  employee_no text,
  department text,
  created_at timestamptz not null default now()
);

create unique index if not exists inspectors_name_key
  on public.inspectors (name);

-- 从 ledger.inspector 解析「工号-姓名」并去重写入 inspectors
insert into public.inspectors (name, employee_no)
select distinct on (name) name, employee_no
from (
  select
    trim(
      case
        when position('-' in trim(coalesce(inspector, ''))) > 0
          then substring(
            trim(coalesce(inspector, ''))
            from position('-' in trim(coalesce(inspector, ''))) + 1
          )
        else trim(coalesce(inspector, ''))
      end
    ) as name,
    nullif(trim(split_part(trim(coalesce(inspector, '')), '-', 1)), '') as employee_no
  from public.ledger
  where trim(coalesce(inspector, '')) <> ''
) parsed
where name <> ''
order by name, employee_no nulls last
on conflict (name) do nothing;

-- todos 关联点检员
alter table public.todos
  add column if not exists inspector_id bigint;

create index if not exists todos_inspector_id_idx
  on public.todos (inspector_id);

-- 回填已有待办的 inspector_id（按 assignee 姓名匹配）
update public.todos todos
set inspector_id = inspectors.id
from public.inspectors inspectors
where todos.inspector_id is null
  and todos.assignee is not null
  and (
    trim(todos.assignee) = inspectors.name
    or (
      inspectors.employee_no is not null
      and trim(todos.assignee) = inspectors.employee_no || '-' || inspectors.name
    )
  );

-- 云开发 PostgreSQL：请给 inspectors 开放 select / insert，
-- 给 todos 开放 select / insert / update / delete。
