-- 风机电机规则定义表（CloudBase PostgreSQL）
-- 首次调用 /api/fan-motor/rules 或导入接口时，会从 lib/ruleRegistry.ts seed 缺失的规则。

create table if not exists public.rule_definitions (
  id bigserial primary key,
  rule_code text not null unique,
  rule_name text not null,
  object_type text not null,
  measure_group text,
  position text,
  axis text,
  operator text not null,
  threshold numeric,
  threshold_max numeric,
  duration_scope text,
  duration_n integer,
  action text not null,
  priority text not null,
  assignee_rule text,
  due_offset_days integer not null default 0,
  dedup_key_template text,
  source_doc text,
  enabled boolean not null default false,
  effective_at timestamptz,
  remark text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists rule_definitions_object_type_idx
  on public.rule_definitions (object_type);
create index if not exists rule_definitions_enabled_idx
  on public.rule_definitions (enabled);
