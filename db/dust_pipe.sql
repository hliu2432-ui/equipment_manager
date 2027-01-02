-- 设备台账 / 除尘管道（CloudBase PostgreSQL）

CREATE TABLE IF NOT EXISTS public.ledger_dust_pipe (
  id bigserial PRIMARY KEY,
  device_no text,
  main_system_code text,
  source_scope text DEFAULT '除尘管道',
  source_sheet text,
  factory_department text,
  branch_plant text,
  system_name text NOT NULL,
  suction_point text NOT NULL,
  pipe_diameter_mm numeric,
  pipe_diameter_raw text,
  has_control_valve boolean,
  has_control_valve_raw text,
  has_flow_detection_hole boolean,
  has_flow_detection_hole_raw text,
  equip_status text DEFAULT '在用',
  related_collector_name text,
  remark text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_dust_pipe_org
  ON public.ledger_dust_pipe (factory_department, branch_plant);
CREATE INDEX IF NOT EXISTS idx_dust_pipe_system
  ON public.ledger_dust_pipe (system_name);
CREATE INDEX IF NOT EXISTS idx_dust_pipe_point
  ON public.ledger_dust_pipe (suction_point);
CREATE INDEX IF NOT EXISTS idx_dust_pipe_diameter
  ON public.ledger_dust_pipe (pipe_diameter_mm);
CREATE INDEX IF NOT EXISTS idx_dust_pipe_flags
  ON public.ledger_dust_pipe (has_control_valve, has_flow_detection_hole);

-- 若表已存在，补齐字段
ALTER TABLE public.ledger_dust_pipe
  ADD COLUMN IF NOT EXISTS device_no text,
  ADD COLUMN IF NOT EXISTS main_system_code text,
  ADD COLUMN IF NOT EXISTS source_scope text DEFAULT '除尘管道',
  ADD COLUMN IF NOT EXISTS source_sheet text,
  ADD COLUMN IF NOT EXISTS factory_department text,
  ADD COLUMN IF NOT EXISTS branch_plant text,
  ADD COLUMN IF NOT EXISTS system_name text,
  ADD COLUMN IF NOT EXISTS suction_point text,
  ADD COLUMN IF NOT EXISTS pipe_diameter_mm numeric,
  ADD COLUMN IF NOT EXISTS pipe_diameter_raw text,
  ADD COLUMN IF NOT EXISTS has_control_valve boolean,
  ADD COLUMN IF NOT EXISTS has_control_valve_raw text,
  ADD COLUMN IF NOT EXISTS has_flow_detection_hole boolean,
  ADD COLUMN IF NOT EXISTS has_flow_detection_hole_raw text,
  ADD COLUMN IF NOT EXISTS equip_status text DEFAULT '在用',
  ADD COLUMN IF NOT EXISTS related_collector_name text,
  ADD COLUMN IF NOT EXISTS remark text,
  ADD COLUMN IF NOT EXISTS created_at timestamptz DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now();
