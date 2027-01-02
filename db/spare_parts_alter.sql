-- 备件库存标准表头改造：补充字段与索引
-- 实际 CloudBase 环境中 spare_parts / purchase_plan 已有部分字段；以下语句可重复执行。

ALTER TABLE public.spare_parts
  ADD COLUMN IF NOT EXISTS install_location text,
  ADD COLUMN IF NOT EXISTS operator text,
  ADD COLUMN IF NOT EXISTS inbound_time text,
  ADD COLUMN IF NOT EXISTS outbound_time text,
  ADD COLUMN IF NOT EXISTS related_device text,
  ADD COLUMN IF NOT EXISTS image_flag text;

ALTER TABLE public.purchase_plan
  ADD COLUMN IF NOT EXISTS install_location text,
  ADD COLUMN IF NOT EXISTS warehouse_code text;

-- 标准履历字段补充（warehouse_code / unit）
ALTER TABLE public.spare_part_history
  ADD COLUMN IF NOT EXISTS warehouse_code text,
  ADD COLUMN IF NOT EXISTS unit text;

CREATE INDEX IF NOT EXISTS idx_spare_history_location_date
  ON public.spare_part_history (install_location, change_date);

CREATE INDEX IF NOT EXISTS idx_purchase_plan_quarter_status
  ON public.purchase_plan (quarter, status);
