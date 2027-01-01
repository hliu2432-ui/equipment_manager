export const FAN_MEASURE_GROUPS = [
  'fan_vibration',
  'fan_temperature',
  'motor_vibration',
  'motor_temperature',
  'motor_phase_temperature',
] as const;

export type FanMeasureGroup = (typeof FAN_MEASURE_GROUPS)[number];

export const FAN_MEASURE_GROUP_LABELS: Record<FanMeasureGroup, string> = {
  fan_vibration: '风机振动',
  fan_temperature: '风机温度',
  motor_vibration: '电机振动',
  motor_temperature: '电机温度',
  motor_phase_temperature: '电机三相温度',
};

export const FAN_POSITIONS = ['load', 'unload', 'U', 'V', 'W'] as const;

export type FanPosition = (typeof FAN_POSITIONS)[number];

export const FAN_POSITION_LABELS: Record<FanPosition, string> = {
  load: '负荷端',
  unload: '非负荷端',
  U: 'U相',
  V: 'V相',
  W: 'W相',
};

export const FAN_AXES = ['horizontal', 'vertical', 'axial'] as const;

export type FanAxis = (typeof FAN_AXES)[number];

export const FAN_AXIS_LABELS: Record<FanAxis, string> = {
  horizontal: '水平',
  vertical: '垂直',
  axial: '轴向',
};

export type FanMotorDevice = {
  id: string | number;
  device_no: string;
  main_system_code: string | null;
  device_name: string;
  device_category: string | null;
  install_addr: string | null;
  use_dept: string | null;
  inspector: string | null;
  equip_status: string | null;
  remark: string | null;
  created_at: string | null;
  updated_at: string | null;
};

export type FanMotorMonthly = {
  id: string | number;
  device_id: string | number;
  device_name: string | null;
  record_month: string;
  record_date: string | null;
  dust_total_pressure: number | null;
  remark: string | null;
  created_at: string | null;
  updated_at: string | null;
};

export type FanMotorMonthlyEnriched = FanMotorMonthly & {
  device_no?: string | null;
  main_system_code?: string | null;
};

export type FanMotorMeasurement = {
  id: string | number;
  monthly_id: string | number;
  device_id: string | number;
  record_month: string;
  measure_group: FanMeasureGroup;
  position: FanPosition | null;
  axis: FanAxis | null;
  value: number | null;
  unit: string | null;
  created_at?: string | null;
};

export type FanMotorTrendPoint = {
  record_month: string;
  record_date: string | null;
  value: number;
  unit: string | null;
  measure_group: FanMeasureGroup;
  position: FanPosition | null;
  axis: FanAxis | null;
};

export type FanMotorImportRuleCheck = {
  skipped: boolean;
  reason: string;
  totalRules: number;
  enabledRules: number;
  thresholdConfiguredRules: number;
  runnableRules: number;
};

export type FanMotorImportSummary = {
  ok: true;
  record_month?: string;
  sheetsProcessed: number;
  devicesMatched: number;
  devicesCreated: number;
  devicesUpdated: number;
  monthlyCreated: number;
  monthlyUpdated: number;
  measurementsInserted: number;
  skippedRows: number;
  warnings: string[];
  ruleCheck: FanMotorImportRuleCheck;
};
