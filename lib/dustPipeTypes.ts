export type DustPipe = {
  id: string | number;
  device_no: string | null;
  main_system_code: string | null;
  source_scope: string | null;
  source_sheet: string | null;
  factory_department: string | null;
  branch_plant: string | null;
  system_name: string;
  suction_point: string;
  pipe_diameter_mm: number | null;
  pipe_diameter_raw: string | null;
  has_control_valve: boolean | null;
  has_control_valve_raw: string | null;
  has_flow_detection_hole: boolean | null;
  has_flow_detection_hole_raw: string | null;
  equip_status: string | null;
  related_collector_name: string | null;
  remark: string | null;
  created_at: string | null;
  updated_at: string | null;
};

export const PIPE_TEXT_FIELDS = [
  'device_no',
  'main_system_code',
  'source_scope',
  'source_sheet',
  'factory_department',
  'branch_plant',
  'system_name',
  'suction_point',
  'pipe_diameter_raw',
  'has_control_valve_raw',
  'has_flow_detection_hole_raw',
  'equip_status',
  'related_collector_name',
  'remark',
] as const;

export const PIPE_BOOLEAN_FIELDS = ['has_control_valve', 'has_flow_detection_hole'] as const;

export type DustPipeImportSheetSummary = {
  sheetName: string;
  headerRow: number | null;
  mappedFields: string[];
  created: number;
  updated: number;
  skipped: number;
  duplicate: number;
  reason: string | null;
};

export type DustPipeImportSummary = {
  ok: true;
  sheetsProcessed: number;
  headerRows: Array<{ sheetName: string; row: number | null }>;
  mappedFields: string[];
  created: number;
  updated: number;
  skippedRows: number;
  duplicateRows: number;
  skipReasons: string[];
  duplicateReasons: string[];
  sheets: DustPipeImportSheetSummary[];
  warnings: string[];
};

export function cleanPipeText(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const text = String(value).replace(/\u00a0/g, ' ').trim();
  if (!text || /^[\/\\—–-]+$/.test(text)) return null;
  return text;
}

export function normalizePipeDiameterRaw(value: unknown): string | null {
  const text = cleanPipeText(value);
  if (!text) return null;
  if (/^(空|无|无数据)$/i.test(text)) return null;
  return text;
}

export function parsePipeDiameter(value: unknown): number | null {
  const raw = normalizePipeDiameterRaw(value);
  if (!raw) return null;
  const normalized = raw.replace(/dn|mm/gi, '').replace(/\s+/g, '');
  const match = /^(\d+)/.exec(normalized);
  if (!match) return null;
  const number = Number(match[1]);
  return Number.isFinite(number) ? number : null;
}

export function normalizePipeBoolean(value: unknown): boolean | null {
  if (typeof value === 'boolean') return value;
  if (value === null || value === undefined) return null;
  const text = String(value).trim().toLowerCase();
  if (!text) return null;
  if (/^(有|是|1|true|yes|y)$/.test(text)) return true;
  if (/^(无|否|0|false|no|n)$/.test(text)) return false;
  return null;
}

export function pipeBooleanLabel(value: boolean | null | undefined): string {
  if (value === true) return '有';
  if (value === false) return '无';
  return '—';
}

export function extractPipeRegion(text: string): string {
  if (/原料/.test(text)) return '原料';
  if (/运输/.test(text)) return '运输';
  const match = /(烧结|焦化|炼铁|炼钢|热轧|冷轧|厚板|硅钢|能环|动力)/.exec(text);
  return match?.[1] ?? '原料';
}

export function normalizePipeField(
  key: string,
  raw: unknown,
): string | number | boolean | null {
  if (key === 'pipe_diameter_mm') return parsePipeDiameter(raw);
  if (key === 'pipe_diameter_raw') return normalizePipeDiameterRaw(raw);
  if (key === 'has_control_valve' || key === 'has_flow_detection_hole') {
    return normalizePipeBoolean(raw);
  }
  if (key === 'has_control_valve_raw' || key === 'has_flow_detection_hole_raw') {
    return cleanPipeText(raw);
  }
  return cleanPipeText(raw);
}
