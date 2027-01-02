export type EmissionDevice = {
  id: string | number;
  device_no: string;
  main_system_code: string | null;
  device_name: string;
  work_area: string | null;
  inspector: string | null;
  device_type: string | null;
  self_check_cycle_month: number | null;
  self_check_cycle_year: number | null;
  equip_status: string | null;
  remark: string | null;
  created_at: string | null;
  updated_at: string | null;
};

export type EmissionMonthly = {
  id: string | number;
  device_id: string | number;
  device_name: string | null;
  record_month: string;
  check_time: string | null;
  check_method: string | null;
  check_result: string | null;
  abnormal_retest_time: string | null;
  abnormal_retest_result: string | null;
  remark: string | null;
  created_at: string | null;
  updated_at: string | null;
};

export type EmissionRetest = {
  id: string | number;
  monthly_id: string | number;
  device_id: string | number;
  record_month: string;
  retest_time: string | null;
  retest_result: string | null;
  attachment_url: string | null;
  remark: string | null;
  created_at: string | null;
};

export type EmissionResultClass =
  | 'normal'
  | 'abnormal'
  | 'light'
  | 'unchecked'
  | 'unknown';

export const EMISSION_RESULT_CLASS_LABELS: Record<EmissionResultClass, string> = {
  normal: '正常',
  abnormal: '异常',
  light: '轻微',
  unchecked: '未自查',
  unknown: '其他',
};

export type EmissionMonthlyEnriched = EmissionMonthly & {
  device_no?: string | null;
  main_system_code?: string | null;
  work_area?: string | null;
  inspector?: string | null;
  device_type?: string | null;
  self_check_cycle_month?: number | null;
  self_check_cycle_year?: number | null;
  result_class: EmissionResultClass;
  is_checked: boolean;
  has_retest: boolean;
  needs_retest: boolean;
};

export type EmissionImportRuleCheck = {
  skipped: boolean;
  reason: string;
  totalRules: number;
  enabledRules: number;
  thresholdConfiguredRules: number;
  runnableRules: number;
};

export type EmissionImportSummary = {
  ok: true;
  record_months: string[];
  sheetsProcessed: number;
  parsedRows: number;
  successRows: number;
  devicesMatched: number;
  devicesCreated: number;
  devicesUpdated: number;
  monthlyCreated: number;
  monthlyUpdated: number;
  retestsInserted: number;
  retestsUpdated: number;
  skippedRows: number;
  ignoredAttachmentColumns: number;
  warnings: string[];
  ruleCheck: EmissionImportRuleCheck;
};

function blankOrSlash(value: string | null | undefined): boolean {
  const text = (value ?? '').trim();
  return !text || /^[\/\\\-—–]+$/.test(text) || /^(n\/?a|na|null|none|无|不适用)$/i.test(text);
}

export function classifyEmissionResult(
  value: string | null | undefined,
): EmissionResultClass {
  if (blankOrSlash(value)) return 'unchecked';
  const text = value!.trim();

  if (/未自查|未检测|未检|未检视/.test(text)) return 'unchecked';
  if (/无异常|无问题/.test(text)) return 'normal';
  if (/轻微|轻度/.test(text)) return 'light';
  if (/不合格|超标|异常|报警|问题/.test(text)) return 'abnormal';
  if (/正常|合格/.test(text)) return 'normal';
  return 'unknown';
}

export function isEmissionChecked(
  row: Pick<EmissionMonthly, 'check_time' | 'check_result'>,
): boolean {
  return !blankOrSlash(row.check_time) || !blankOrSlash(row.check_result);
}

export function hasEmissionRetest(
  row: Pick<
    EmissionMonthly,
    'abnormal_retest_time' | 'abnormal_retest_result'
  >,
): boolean {
  return (
    !blankOrSlash(row.abnormal_retest_time) ||
    !blankOrSlash(row.abnormal_retest_result)
  );
}

export function needsEmissionRetest(
  row: Pick<
    EmissionMonthly,
    'check_time' | 'check_result' | 'abnormal_retest_time' | 'abnormal_retest_result'
  >,
): boolean {
  const resultClass = classifyEmissionResult(row.check_result);
  return (
    (resultClass === 'abnormal' || resultClass === 'light') &&
    !hasEmissionRetest(row)
  );
}
