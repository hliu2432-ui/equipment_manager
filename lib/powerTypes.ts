export type PowerDevice = {
  id: string | number;
  device_no: string;
  main_system_code: string | null;
  device_name: string;
  factory_department: string | null;
  branch_plant: string | null;
  has_power_meter: boolean;
  rated_power_kw: number | null;
  equip_status: string | null;
  remark: string | null;
  created_at: string | null;
  updated_at: string | null;
};

export type PowerMonthly = {
  id: string | number;
  device_id: string | number;
  device_name: string | null;
  record_month: string;
  running_current: number | null;
  meter_reading: number | null;
  meter_reading_time: string | null;
  last_stop_hours: number | null;
  remark: string | null;
  created_at: string | null;
  updated_at: string | null;
};

export type PowerMonthlyEnriched = PowerMonthly & {
  device_no?: string | null;
  main_system_code?: string | null;
  factory_department?: string | null;
  branch_plant?: string | null;
  has_power_meter?: boolean | null;
  rated_power_kw?: number | null;
  equip_status?: string | null;
};

export function parsePowerMeterFlag(value: unknown): boolean {
  if (typeof value === 'boolean') return value;
  const text = String(value ?? '').trim();
  if (!text) return true;
  if (/无|否|未安装|没有|false|no|^0$/i.test(text)) return false;
  if (/有|是|已安装|true|yes|^1$/i.test(text)) return true;
  return true;
}

export type PowerImportRuleCheck = {
  skipped: boolean;
  reason: string;
  totalRules: number;
  enabledRules: number;
  thresholdConfiguredRules: number;
  runnableRules: number;
};

export type PowerImportSummary = {
  ok: true;
  record_months: string[];
  sheetsProcessed: number;
  parsedRows: number;
  successRows: number;
  skippedRows: number;
  devicesMatched: number;
  devicesCreated: number;
  devicesUpdated: number;
  monthlyCreated: number;
  monthlyUpdated: number;
  warnings: string[];
  ruleCheck: PowerImportRuleCheck;
};
