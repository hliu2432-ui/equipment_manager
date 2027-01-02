export type PressureDevice = {
  id: string | number;
  device_no: string;
  main_system_code: string | null;
  device_name: string;
  workshop: string | null;
  inspector: string | null;
  equip_status: string | null;
  remark: string | null;
  created_at: string | null;
  updated_at: string | null;
};

export type PressureChamber = {
  id: string | number;
  device_id: string | number;
  device_name: string | null;
  chamber_no: string;
  chamber_name: string | null;
  remark: string | null;
  created_at: string | null;
  updated_at: string | null;
};

export type PressureMonthly = {
  id: string | number;
  device_id: string | number;
  chamber_id: string | number;
  device_name: string | null;
  chamber_no: string | null;
  record_month: string;
  pressure_diff: number | null;
  data_status: string;
  remark: string | null;
  created_at: string | null;
  updated_at: string | null;
};

export type PressureMonthlyEnriched = PressureMonthly & {
  device_no?: string | null;
  workshop?: string | null;
  inspector?: string | null;
  chamber_name?: string | null;
};

export type PressureImportRuleCheck = {
  skipped: boolean;
  reason: string;
  totalRules: number;
  enabledRules: number;
  thresholdConfiguredRules: number;
  runnableRules: number;
};

export type PressureImportSummary = {
  ok: true;
  record_months: string[];
  sheetsProcessed: number;
  parsedRows: number;
  successRows: number;
  skippedRows: number;
  devicesMatched: number;
  devicesCreated: number;
  chambersMatched: number;
  chambersCreated: number;
  monthlyCreated: number;
  monthlyUpdated: number;
  warnings: string[];
  ruleCheck: PressureImportRuleCheck;
};

export const PRESSURE_DATA_STATUS_LABELS: Record<string, string> = {
  normal: '正常',
  missing: '缺失',
  sensor_fault: '传感器故障',
  cleaning_fault: '清灰系统故障',
};

export function pressureStatusLabel(value: string | null | undefined): string {
  if (!value) return '—';
  return PRESSURE_DATA_STATUS_LABELS[value] ?? value;
}
