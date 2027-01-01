import type {
  FanAxis,
  FanMeasureGroup,
  FanMotorDevice,
  FanMotorImportSummary,
  FanMotorMonthly,
  FanPosition,
} from './fanMotorTypes';
import {
  FAN_MEASURE_GROUPS,
  FAN_POSITIONS,
} from './fanMotorTypes';
import { getFanMotorRuleReadinessFromDb } from './fanMotorRules';
import {
  deleteRowsByColumn,
  insertRows,
  insertRowReturningId,
  selectRows,
  updateRowById,
  type RowValues,
} from './serverDb';

export type FanMotorImportOptions = {
  recordMonth?: string;
  fileName?: string;
};

type DeviceField =
  | 'device_no'
  | 'main_system_code'
  | 'device_name'
  | 'device_category'
  | 'install_addr'
  | 'use_dept'
  | 'inspector'
  | 'equip_status'
  | 'remark';

type MeasurementColumn = {
  columnIndex: number;
  measureGroup: FanMeasureGroup;
  position: FanPosition | null;
  axis: FanAxis | null;
  unit: string | null;
};

type ColumnMapping =
  | { kind: 'measurement'; measureGroup: FanMeasureGroup; position: FanPosition | null; axis: FanAxis | null; unit: string | null }
  | { kind: 'device'; field: DeviceField }
  | { kind: 'monthly'; field: 'record_month' | 'record_date' | 'dust_total_pressure' | 'remark' }
  | { kind: 'remark' }
  | null;

type ParsedImportRow = {
  sheetName: string;
  line: number;
  device: Partial<Record<DeviceField, string>>;
  record_month: string;
  record_date: string | null;
  dust_total_pressure: number | null;
  remark: string | null;
  measurements: Array<{
    measure_group: FanMeasureGroup;
    position: FanPosition | null;
    axis: FanAxis | null;
    value: number;
    unit: string | null;
  }>;
};

type ParsedSheet = {
  sheetName: string;
  rows: ParsedImportRow[];
  skippedRows: number;
};

type MonthlyGroup = {
  device: FanMotorDevice;
  deviceName: string;
  record_month: string;
  record_date: string | null;
  dust_total_pressure: number | null;
  remark: string | null;
  measurements: Map<string, ParsedImportRow['measurements'][number]>;
};

const MAX_WARNINGS = 200;

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function cellText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return '';
    return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
  }
  if (typeof value === 'boolean') return value ? '是' : '否';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return '';
    return String(value);
  }
  return String(value).replace(/\u00a0/g, ' ').trim();
}

function isSkippedCell(value: string): boolean {
  const text = value.trim();
  if (!text) return true;
  return /^[\/\\\-—–]+$/.test(text) || /^(n\/?a|na|null|none|无|不适用)$/i.test(text);
}

function cleanText(value: unknown): string {
  const text = cellText(value).trim();
  return isSkippedCell(text) ? '' : text;
}

function normalizeMonth(value: unknown): string | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return `${value.getFullYear()}-${pad(value.getMonth() + 1)}`;
  }

  const text = cellText(value).trim();
  if (!text) return null;

  let match = /^(\d{4})[-/.年]?(\d{1,2})月?$/.exec(text);
  if (!match) match = /^(\d{4})(\d{2})$/.exec(text);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  if (!Number.isInteger(year) || month < 1 || month > 12) return null;
  return `${year}-${pad(month)}`;
}

type MonthHint = {
  year: number | null;
  month: number | null;
};

/**
 * 从 Sheet 名、表头标题或文件名中提取月份。
 * 支持：2026年7月、2026-07、7月、-7月、202607 等。
 */
function extractMonthHint(text: string): MonthHint {
  const value = text.trim();
  if (!value) return { year: null, month: null };

  const full = /(\d{4})\s*[年\-_/.]\s*(\d{1,2})\s*月?/.exec(value);
  if (full) {
    const year = Number(full[1]);
    const month = Number(full[2]);
    if (year >= 2000 && month >= 1 && month <= 12) {
      return { year, month };
    }
  }

  const compact = /(\d{4})(\d{2})/.exec(value);
  if (compact) {
    const year = Number(compact[1]);
    const month = Number(compact[2]);
    if (year >= 2000 && month >= 1 && month <= 12) {
      return { year, month };
    }
  }

  const monthOnly = /(?:^|[^\d])(\d{1,2})\s*月/.exec(value);
  const yearOnly = /(20\d{2})/.exec(value);
  const month = monthOnly ? Number(monthOnly[1]) : null;
  return {
    year: yearOnly ? Number(yearOnly[1]) : null,
    month: month && month >= 1 && month <= 12 ? month : null,
  };
}

function extractYearFromText(text: string): number | null {
  const match = /(20\d{2})/.exec(text);
  return match ? Number(match[1]) : null;
}

function normalizeDateText(value: string): string | null {
  const text = value.trim();
  if (!text || isSkippedCell(text)) return null;

  let match = /^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?(?:\s+.*)?$/.exec(text);
  if (!match) match = /^(\d{4})(\d{2})(\d{2})$/.exec(text);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }

  return `${year}-${pad(month)}-${pad(day)}`;
}

function parseNumberText(value: string): number | null {
  if (isSkippedCell(value)) return null;
  const cleaned = value.replace(/,/g, '').replace(/\s+/g, '');
  const match = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/i.exec(cleaned);
  if (!match) return null;
  const parsed = Number(match[0]);
  return Number.isFinite(parsed) ? parsed : null;
}

function compactHeader(value: string): string {
  return value
    .toLowerCase()
    .replace(/[\s_\-—–/\\|:：,，.。()（）\[\]【】]+/g, '');
}

function normalizeHeader(value: string): string {
  return value.toLowerCase().replace(/\s+/g, ' ').trim();
}

function headerScore(row: string[]): number {
  const text = row.join(' ').toLowerCase();
  const patterns: Array<[RegExp, number]> = [
    [/设备编号|deviceno|设备代码|设备位号/, 5],
    [/设备名称|devicename/, 5],
    [/主系统|mainsystem/, 4],
    [/记录日期|recorddate/, 4],
    [/记录月份|recordmonth|月份/, 4],
    [/除尘总压差|dusttotalpressure|总压差/, 4],
    [/振动|vibration|vib/, 2],
    [/温度|temperature|temp/, 2],
    [/水平|垂直|轴向|负荷侧|非负荷|负荷端|非负荷端|负载端|自由端|u相|v相|w相|horizontal|vertical|axial|load|unload/, 1],
  ];

  return patterns.reduce(
    (score, [pattern, weight]) => score + (pattern.test(text) ? weight : 0),
    0,
  );
}

function looksLikeHeaderContinuation(row: string[]): boolean {
  const text = row.join(' ').toLowerCase().trim();
  if (!text) return false;
  if (/\d{4}[-/.年]\d{1,2}[-/.月]\d{1,2}/.test(text)) return false;

  const numericCount = row.filter((cell) =>
    /^[-+]?(?:\d+\.?\d*|\.\d+)$/.test(cell.trim()),
  ).length;
  if (numericCount >= 2) return false;

  return /水平|垂直|轴向|负荷侧|非负荷|负荷端|非负荷端|负载端|自由端|u相|v相|w相|horizontal|vertical|axial|load|unload|mm\/s|m\/s|℃|°c|kpa|\bpa\b|测点|方向|单位|振动|温度|三相|temp|vib/.test(
    text,
  );
}

function looksLikeHeaderGroupRow(row: string[]): boolean {
  const nonEmpty = row.filter((cell) => cell.trim() && !isSkippedCell(cell));
  if (nonEmpty.length < 2) return false;

  const uniqueValues = new Set(nonEmpty.map((cell) => cell.trim()));
  if (uniqueValues.size < 2) return false;

  const text = row.join(' ').toLowerCase();
  if (/20\d{2}|[一二三四五六七八九十]+月|\d{1,2}月/.test(text)) return false;
  if (/运行数据|运行记录|月报|统计表|报表/.test(text)) return false;
  if (/\d{4}[-/.年]\d{1,2}[-/.月]\d{1,2}/.test(text)) return false;

  const numericCount = row.filter((cell) =>
    /^[-+]?(?:\d+\.?\d*|\.\d+)$/.test(cell.trim()),
  ).length;
  if (numericCount >= 2) return false;

  return /风机|电机|除尘|振动|温度|总压差|三相|fan|motor|vibration|temperature|pressure/.test(
    text,
  );
}

function findHeaderBlock(table: string[][]): { start: number; depth: number } | null {
  let bestIndex = -1;
  let bestScore = 0;

  for (let index = 0; index < Math.min(table.length, 30); index += 1) {
    const score = headerScore(table[index] ?? []);
    if (score > bestScore) {
      bestScore = score;
      bestIndex = index;
    }
  }

  if (bestIndex < 0 || bestScore < 2) return null;

  // 表头上方可能还有“风机 / 电机 / 除尘”分组行，需要一并纳入多层表头。
  let start = bestIndex;
  for (let index = bestIndex - 1; index >= Math.max(0, bestIndex - 3); index -= 1) {
    const row = table[index];
    if (!row || !looksLikeHeaderGroupRow(row)) break;
    start = index;
  }

  let end = bestIndex + 1;
  for (
    let index = bestIndex + 1;
    index < Math.min(table.length, bestIndex + 6);
    index += 1
  ) {
    const row = table[index];
    if (!row || !looksLikeHeaderContinuation(row)) break;
    end = index + 1;
  }

  return { start, depth: end - start };
}

function shouldForwardFillHeaderRow(row: string[]): boolean {
  const text = row.join(' ').toLowerCase();
  if (!text) return false;

  if (
    /水平|垂直|轴向|负荷侧|非负荷|负荷端|非负荷端|负载端|自由端|u相|v相|w相|horizontal|vertical|axial|load|unload/.test(
      text,
    )
  ) {
    return false;
  }

  return /风机|电机|除尘|振动|温度|三相|总压差|fan|motor|vibration|temperature|pressure/.test(
    text,
  );
}

function fillHeaderRows(rows: string[][], width: number): string[][] {
  return rows.map((row) => {
    if (!shouldForwardFillHeaderRow(row)) {
      return Array.from({ length: width }, (_, index) => (row[index] ?? '').trim());
    }

    const filled: string[] = [];
    let last = '';
    for (let index = 0; index < width; index += 1) {
      const value = (row[index] ?? '').trim();
      if (value) last = value;
      filled.push(last);
    }
    return filled;
  });
}

function detectMeasurementGroup(headerPath: string): FanMeasureGroup | null {
  const compact = compactHeader(headerPath);
  const hasFan = /风机|fan/.test(compact);
  const hasMotor = /电机|motor/.test(compact);
  const hasVibration = /振动|vibration|vib/.test(compact);
  const hasTemperature = /温度|temperature|temp/.test(compact);
  const hasThreePhase = /三相|phase|绕组|定子/.test(compact);
  const hasPhasePosition = /u相|v相|w相|a相|b相|c相/.test(compact);

  if (hasFan && hasVibration) return 'fan_vibration';
  if (hasFan && hasTemperature) return 'fan_temperature';
  if (hasMotor && hasTemperature && (hasThreePhase || hasPhasePosition)) {
    return 'motor_phase_temperature';
  }
  if (hasMotor && hasVibration) return 'motor_vibration';
  if (hasMotor && hasTemperature) return 'motor_temperature';
  return null;
}

function detectPosition(headerPath: string): FanPosition | null {
  const compact = compactHeader(headerPath);
  const lower = normalizeHeader(headerPath);

  if (/非负荷侧|非负荷|非负|非负载侧|非负载|无负荷侧|无负荷|自由端|自由侧|unload|nonload|freeend/.test(compact)) {
    return 'unload';
  }
  if (/负荷侧|负荷端|负荷|负载侧|负载端|驱动端|驱动侧/.test(compact) || /\bload\b/.test(lower)) {
    return 'load';
  }
  if (/u相|a相/.test(compact) || /(?:^|[^a-z])u(?:[^a-z]|$)/.test(lower)) {
    return 'U';
  }
  if (/v相|b相/.test(compact) || /(?:^|[^a-z])v(?:[^a-z]|$)/.test(lower)) {
    return 'V';
  }
  if (/w相|c相/.test(compact) || /(?:^|[^a-z])w(?:[^a-z]|$)/.test(lower)) {
    return 'W';
  }

  return null;
}

function detectAxis(headerPath: string): FanAxis | null {
  const compact = compactHeader(headerPath);
  if (/水平|horizontal/.test(compact)) return 'horizontal';
  if (/垂直|vertical/.test(compact)) return 'vertical';
  if (/轴向|axial/.test(compact)) return 'axial';
  return null;
}

function detectUnit(headerPath: string, group: FanMeasureGroup): string | null {
  const lower = normalizeHeader(headerPath);
  if (/mm\s*\/\s*s|mm\/s/.test(lower)) return 'mm/s';
  if (/m\s*\/\s*s|m\/s/.test(lower)) return 'm/s';
  if (/μ\s*m|um\b/.test(lower)) return 'μm';
  if (/℃|°\s*c|摄氏/.test(lower)) return '℃';
  if (/kpa/.test(lower)) return 'kPa';
  if (/(?:^|[^a-z])pa(?:[^a-z]|$)/.test(lower)) return 'Pa';
  if (/%/.test(lower)) return '%';
  if (/hz/.test(lower)) return 'Hz';
  if (/\brpm\b/.test(lower)) return 'rpm';

  if (
    group === 'fan_temperature' ||
    group === 'motor_temperature' ||
    group === 'motor_phase_temperature'
  ) {
    return '℃';
  }
  if (group === 'fan_vibration' || group === 'motor_vibration') return 'mm/s';
  return null;
}

function detectDeviceField(headerPath: string): DeviceField | null {
  const compact = compactHeader(headerPath);
  if (/设备编号|deviceno|设备代码|设备位号/.test(compact)) return 'device_no';
  if (/主系统编码|主系统代码|mainsystemcode|系统编码|系统代码/.test(compact)) {
    return 'main_system_code';
  }
  if (/设备名称|devicename|设备名/.test(compact)) return 'device_name';
  if (/设备类别|设备类型|devicecategory|设备分类/.test(compact)) return 'device_category';
  if (/安装位置|安装地址|installaddr/.test(compact)) return 'install_addr';
  if (/使用部门|所属部门|usedept/.test(compact)) return 'use_dept';
  if (/责任点检|点检员|inspector/.test(compact)) return 'inspector';
  if (/设备状态|运行状态|equipstatus/.test(compact)) return 'equip_status';
  return null;
}

function detectMonthlyField(
  headerPath: string,
): 'record_month' | 'record_date' | 'dust_total_pressure' | null {
  const compact = compactHeader(headerPath);
  if (/记录月份|recordmonth|月份/.test(compact)) return 'record_month';
  if (/记录日期|recorddate|日期/.test(compact)) return 'record_date';
  if (/除尘总压差|dusttotalpressure|总压差/.test(compact)) return 'dust_total_pressure';
  return null;
}

function mapColumn(headerPath: string): ColumnMapping {
  const compact = compactHeader(headerPath);

  const measurementGroup = detectMeasurementGroup(headerPath);
  if (measurementGroup) {
    return {
      kind: 'measurement',
      measureGroup: measurementGroup,
      position: detectPosition(headerPath),
      axis: detectAxis(headerPath),
      unit: detectUnit(headerPath, measurementGroup),
    };
  }

  if (compact.includes('备注')) {
    if (compact.includes('设备')) {
      return { kind: 'device', field: 'remark' };
    }
    if (compact.includes('月度') || compact.includes('记录') || compact.includes('月报')) {
      return { kind: 'monthly', field: 'remark' };
    }
    return { kind: 'remark' };
  }

  const monthlyField = detectMonthlyField(headerPath);
  if (monthlyField) return { kind: 'monthly', field: monthlyField };

  const deviceField = detectDeviceField(headerPath);
  if (deviceField) return { kind: 'device', field: deviceField };

  if (compact.includes('备注')) return { kind: 'monthly', field: 'remark' };

  return null;
}

type SheetColumns = {
  device: Partial<Record<DeviceField, number>>;
  recordMonth?: number;
  recordDate?: number;
  dustTotalPressure?: number;
  monthlyRemark?: number;
  measurements: MeasurementColumn[];
};

function buildSheetColumns(headerPaths: string[]): SheetColumns {
  const columns: SheetColumns = { device: {}, measurements: [] };
  const plainRemarkColumns: number[] = [];

  headerPaths.forEach((headerPath, columnIndex) => {
    const mapping = mapColumn(headerPath);
    if (!mapping) return;

    if (mapping.kind === 'measurement') {
      columns.measurements.push({
        columnIndex,
        measureGroup: mapping.measureGroup,
        position: mapping.position,
        axis: mapping.axis,
        unit: mapping.unit,
      });
      return;
    }

    if (mapping.kind === 'device') {
      if (columns.device[mapping.field] === undefined) {
        columns.device[mapping.field] = columnIndex;
      }
      return;
    }

    if (mapping.kind === 'monthly') {
      if (mapping.field === 'record_month' && columns.recordMonth === undefined) {
        columns.recordMonth = columnIndex;
      } else if (mapping.field === 'record_date' && columns.recordDate === undefined) {
        columns.recordDate = columnIndex;
      } else if (
        mapping.field === 'dust_total_pressure' &&
        columns.dustTotalPressure === undefined
      ) {
        columns.dustTotalPressure = columnIndex;
      } else if (mapping.field === 'remark' && columns.monthlyRemark === undefined) {
        columns.monthlyRemark = columnIndex;
      }
      return;
    }

    if (mapping.kind === 'remark') {
      if (columns.monthlyRemark === undefined) {
        columns.monthlyRemark = columnIndex;
      } else if (columns.device.remark === undefined) {
        plainRemarkColumns.push(columnIndex);
      }
    }
  });

  if (columns.device.remark === undefined && plainRemarkColumns.length > 0) {
    columns.device.remark = plainRemarkColumns[0];
  }

  return columns;
}

function addWarning(warnings: string[], message: string): void {
  if (warnings.length < MAX_WARNINGS) warnings.push(message);
}

function isFanMotorSheet(
  table: string[][],
  sheetName: string,
  headerEnd: number,
): { ok: boolean; reason?: string } {
  const sampleRows = table.slice(
    0,
    Math.min(table.length, Math.max(headerEnd + 8, 16)),
  );
  const text = [sheetName, ...sampleRows.map((row) => row.join(' '))].join(' ').toLowerCase();

  if (/简单压力容器|储气罐|压力容器|安全阀|压力表|储气/.test(text)) {
    return { ok: false, reason: '非风机电机工作表' };
  }

  if (!/风机|电机|fan|motor|振动|vibration|温度|temperature|temp/.test(text)) {
    return { ok: false, reason: '未识别到风机电机相关标题或表头' };
  }

  return { ok: true };
}

function findFirstRecordDate(
  table: string[][],
  dataStart: number,
  recordDateColumn: number | undefined,
): string | null {
  if (recordDateColumn === undefined) return null;

  for (let index = dataStart; index < table.length; index += 1) {
    const text = cleanText(table[index]?.[recordDateColumn]);
    const date = normalizeDateText(text);
    if (date) return date;
  }

  return null;
}

function resolveSheetMonth({
  sheetName,
  titleText,
  fileName,
  table,
  dataStart,
  recordDateColumn,
  optionMonth,
}: {
  sheetName: string;
  titleText: string;
  fileName: string | undefined;
  table: string[][];
  dataStart: number;
  recordDateColumn: number | undefined;
  optionMonth: string | null;
}): string | null {
  if (optionMonth) return optionMonth;

  const sheetHint = extractMonthHint(sheetName);
  const titleHint = extractMonthHint(titleText);
  const dateValue = findFirstRecordDate(table, dataStart, recordDateColumn);
  const dateMonth = dateValue ? dateValue.slice(0, 7) : null;
  const month = sheetHint.month ?? titleHint.month ?? null;

  if (month) {
    const year =
      sheetHint.year ??
      titleHint.year ??
      (fileName ? extractYearFromText(fileName) : null) ??
      (dateValue ? Number(dateValue.slice(0, 4)) : null) ??
      new Date().getFullYear();
    return `${year}-${pad(month)}`;
  }

  return dateMonth;
}

function parseSheet(
  table: string[][],
  sheetName: string,
  optionMonth: string | null,
  fileName: string | undefined,
  warnings: string[],
): ParsedSheet {
  const parsed: ParsedSheet = {
    sheetName,
    rows: [],
    skippedRows: 0,
  };

  const headerBlock = findHeaderBlock(table);
  if (!headerBlock) {
    addWarning(warnings, `[${sheetName}] 未识别到表头，已跳过该工作表`);
    return parsed;
  }

  const dataStart = headerBlock.start + headerBlock.depth;
  const sheetCheck = isFanMotorSheet(table, sheetName, dataStart);
  if (!sheetCheck.ok) {
    addWarning(warnings, `[${sheetName}] ${sheetCheck.reason ?? '非风机电机工作表'}，已跳过`);
    return parsed;
  }

  const headerRows = table.slice(headerBlock.start, dataStart);
  const width = headerRows.reduce((max, row) => Math.max(max, row.length), 0);
  if (width === 0) {
    addWarning(warnings, `[${sheetName}] 表头为空，已跳过该工作表`);
    return parsed;
  }

  const filledHeaders = fillHeaderRows(headerRows, width);
  const headerPaths = Array.from({ length: width }, (_, columnIndex) =>
    filledHeaders
      .map((row) => row[columnIndex]?.trim() ?? '')
      .filter(Boolean)
      .join(' | '),
  );
  const columns = buildSheetColumns(headerPaths);
  const titleText = table
    .slice(0, headerBlock.start)
    .map((row) => row.join(' '))
    .join(' ');
  const sheetMonth = resolveSheetMonth({
    sheetName,
    titleText,
    fileName,
    table,
    dataStart,
    recordDateColumn: columns.recordDate,
    optionMonth,
  });

  if (Object.keys(columns.device).length === 0) {
    addWarning(warnings, `[${sheetName}] 未识别到设备字段列`);
  }

  const carry: Partial<Record<DeviceField, string>> = {};
  const deviceFields: DeviceField[] = [
    'device_no',
    'main_system_code',
    'device_name',
    'device_category',
    'install_addr',
    'use_dept',
    'inspector',
    'equip_status',
    'remark',
  ];

  for (let rowIndex = dataStart; rowIndex < table.length; rowIndex += 1) {
    const row = table[rowIndex] ?? [];
    if (row.every((cell) => !String(cell ?? '').trim())) continue;

    const line = rowIndex + 1;
    const device: Partial<Record<DeviceField, string>> = {};

    for (const field of deviceFields) {
      const columnIndex = columns.device[field];
      if (columnIndex === undefined) continue;

      const value = cleanText(row[columnIndex]);
      if (value) carry[field] = value;
      if (carry[field]) device[field] = carry[field];
    }

    const rowMonthValue =
      columns.recordMonth === undefined
        ? ''
        : cleanText(row[columns.recordMonth]);
    const rowMonth = normalizeMonth(rowMonthValue);
    const recordDateText =
      columns.recordDate === undefined
        ? ''
        : cleanText(row[columns.recordDate]);
    const recordDate = normalizeDateText(recordDateText);
    const recordMonth = optionMonth ?? sheetMonth ?? rowMonth ?? (recordDate ? recordDate.slice(0, 7) : null);
    if (!recordMonth) {
      parsed.skippedRows += 1;
      addWarning(warnings, `[${sheetName}] 第 ${line} 行无法识别记录月份，已跳过`);
      continue;
    }

    const dustText =
      columns.dustTotalPressure === undefined
        ? ''
        : cleanText(row[columns.dustTotalPressure]);
    const dustTotalPressure = parseNumberText(dustText);
    const monthlyRemark =
      columns.monthlyRemark === undefined ? '' : cleanText(row[columns.monthlyRemark]);

    const measurements: ParsedImportRow['measurements'] = [];
    for (const measurementColumn of columns.measurements) {
      const raw = cellText(row[measurementColumn.columnIndex]);
      if (isSkippedCell(raw)) continue;

      const value = parseNumberText(raw);
      if (value === null) {
        addWarning(
          warnings,
          `[${sheetName}] 第 ${line} 行测点 ${headerPaths[measurementColumn.columnIndex] ?? ''} 的值无法解析为数字，已跳过`,
        );
        continue;
      }

      measurements.push({
        measure_group: measurementColumn.measureGroup,
        position: measurementColumn.position,
        axis: measurementColumn.axis,
        value,
        unit: measurementColumn.unit,
      });
    }

    const hasDeviceIdentity = Boolean(device.device_no || device.device_name || device.main_system_code);
    const hasMonthlyData = Boolean(
      measurements.length > 0 || dustText || recordDateText || monthlyRemark,
    );

    if (!hasDeviceIdentity || !hasMonthlyData) {
      parsed.skippedRows += 1;
      if (!hasDeviceIdentity) {
        addWarning(warnings, `[${sheetName}] 第 ${line} 行缺少设备信息，已跳过`);
      }
      continue;
    }

    parsed.rows.push({
      sheetName,
      line,
      device,
      record_month: recordMonth,
      record_date: recordDate,
      dust_total_pressure: dustTotalPressure,
      remark: monthlyRemark || null,
      measurements,
    });
  }

  return parsed;
}

type SheetMerge = {
  s: { r: number; c: number };
  e: { r: number; c: number };
};

function expandMergedCells(
  matrix: string[][],
  merges: SheetMerge[] | undefined,
): string[][] {
  if (!merges || merges.length === 0) return matrix;

  const result = matrix.map((row) => [...row]);

  for (const merge of merges) {
    const value = result[merge.s.r]?.[merge.s.c] ?? '';
    if (!value) continue;

    for (let rowIndex = merge.s.r; rowIndex <= merge.e.r; rowIndex += 1) {
      if (!result[rowIndex]) result[rowIndex] = [];
      for (let columnIndex = merge.s.c; columnIndex <= merge.e.c; columnIndex += 1) {
        if (!result[rowIndex][columnIndex]) {
          result[rowIndex][columnIndex] = value;
        }
      }
    }
  }

  return result;
}

async function readWorkbookSheets(
  data: ArrayBuffer | Uint8Array,
): Promise<Array<{ sheetName: string; rows: string[][] }>> {
  let XLSX: typeof import('xlsx');
  try {
    XLSX = await import('xlsx');
  } catch {
    throw new Error('Excel 解析组件加载失败，请稍后重试');
  }

  let workbook: ReturnType<typeof XLSX.read>;
  try {
    workbook = XLSX.read(data, { type: 'array', cellDates: true, dense: false });
  } catch (error) {
    throw new Error(
      `Excel 文件解析失败：${error instanceof Error ? error.message : String(error)}`,
    );
  }

  const sheets: Array<{ sheetName: string; rows: string[][] }> = [];
  for (const sheetName of workbook.SheetNames) {
    const worksheet = workbook.Sheets[sheetName];
    if (!worksheet) continue;

    const rows = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
      header: 1,
      defval: '',
      raw: true,
      blankrows: true,
    });
    const rawMatrix = rows.map((row) =>
      Array.isArray(row) ? row.map((cell) => cellText(cell)) : [],
    );
    const merges = worksheet['!merges'] as SheetMerge[] | undefined;
    const matrix = expandMergedCells(rawMatrix, merges);
    if (matrix.some((row) => row.some((cell) => cell.trim()))) {
      sheets.push({ sheetName, rows: matrix });
    }
  }

  if (sheets.length === 0) throw new Error('Excel 文件里没有有效工作表');
  return sheets;
}

function deviceKey(value: string): string {
  return value.trim().toLowerCase();
}

function deviceSystemKey(mainSystemCode: string, deviceName: string): string {
  return `${deviceKey(mainSystemCode)}|${deviceKey(deviceName)}`;
}

async function persistRows(
  rows: ParsedImportRow[],
  now: string,
  warnings: string[],
): Promise<{
  devicesMatched: number;
  devicesCreated: number;
  devicesUpdated: number;
  monthlyCreated: number;
  monthlyUpdated: number;
  measurementsInserted: number;
  skippedRows: number;
}> {
  const existingDevices = await selectRows<FanMotorDevice>('run_fan_motor_device');
  const byNo = new Map<string, FanMotorDevice>();
  const bySystemName = new Map<string, FanMotorDevice>();
  const byName = new Map<string, FanMotorDevice[]>();

  for (const device of existingDevices) {
    if (device.device_no) byNo.set(deviceKey(device.device_no), device);
    if (device.main_system_code && device.device_name) {
      bySystemName.set(deviceSystemKey(device.main_system_code, device.device_name), device);
    }
    if (device.device_name) {
      const key = deviceKey(device.device_name);
      byName.set(key, [...(byName.get(key) ?? []), device]);
    }
  }

  const matchedIds = new Set<string>();
  const createdIds = new Set<string>();
  const deviceUpdates = new Map<string, RowValues>();
  const monthlyGroups = new Map<string, MonthlyGroup>();
  let skippedRows = 0;
  let monthlyCreated = 0;
  let monthlyUpdated = 0;
  let measurementsInserted = 0;

  const resolveDevice = async (
    row: ParsedImportRow,
  ): Promise<FanMotorDevice | null> => {
    const deviceNo = row.device.device_no?.trim() ?? '';
    const mainSystemCode = row.device.main_system_code?.trim() ?? '';
    const deviceName = row.device.device_name?.trim() ?? deviceNo;

    let device: FanMotorDevice | undefined;
    if (deviceNo) device = byNo.get(deviceKey(deviceNo));
    if (!device && mainSystemCode && deviceName) {
      device = bySystemName.get(deviceSystemKey(mainSystemCode, deviceName));
    }
    if (!device && deviceName) {
      const nameMatches = byName.get(deviceKey(deviceName)) ?? [];
      if (nameMatches.length === 1) device = nameMatches[0];
    }

    if (!device) {
      if (!deviceNo && !deviceName) {
        skippedRows += 1;
        addWarning(
          warnings,
          `[${row.sheetName}] 第 ${row.line} 行设备编号和设备名称均为空，无法新建设备`,
        );
        return null;
      }

      const resolvedDeviceNo = deviceNo || deviceName;
      const resolvedDeviceName = deviceName || deviceNo;
      const values: RowValues = {
        device_no: resolvedDeviceNo,
        main_system_code: mainSystemCode || null,
        device_name: resolvedDeviceName,
        device_category: row.device.device_category?.trim() || 'fan_motor',
        install_addr: row.device.install_addr?.trim() || null,
        use_dept: row.device.use_dept?.trim() || null,
        inspector: row.device.inspector?.trim() || null,
        equip_status: row.device.equip_status?.trim() || '在用',
        remark: row.device.remark?.trim() || null,
        created_at: now,
        updated_at: now,
      };

      const id = await insertRowReturningId('run_fan_motor_device', values);
      if (id === null) {
        throw new Error(`创建风机电机设备失败：${resolvedDeviceNo}`);
      }

      device = {
        id,
        device_no: resolvedDeviceNo,
        main_system_code: mainSystemCode || null,
        device_name: resolvedDeviceName,
        device_category: values.device_category as string,
        install_addr: (values.install_addr as string | null) ?? null,
        use_dept: (values.use_dept as string | null) ?? null,
        inspector: (values.inspector as string | null) ?? null,
        equip_status: (values.equip_status as string | null) ?? null,
        remark: (values.remark as string | null) ?? null,
        created_at: now,
        updated_at: now,
      };

      createdIds.add(String(id));
      byNo.set(deviceKey(resolvedDeviceNo), device);
      if (mainSystemCode) {
        bySystemName.set(deviceSystemKey(mainSystemCode, resolvedDeviceName), device);
      }
      const nameKey = deviceKey(resolvedDeviceName);
      byName.set(nameKey, [...(byName.get(nameKey) ?? []), device]);
      return device;
    }

    matchedIds.add(String(device.id));
    const update: RowValues = {};

    const incoming: Array<[DeviceField, string | undefined]> = [
      ['device_no', row.device.device_no],
      ['main_system_code', row.device.main_system_code],
      ['device_name', row.device.device_name],
      ['device_category', row.device.device_category],
      ['install_addr', row.device.install_addr],
      ['use_dept', row.device.use_dept],
      ['inspector', row.device.inspector],
      ['equip_status', row.device.equip_status],
      ['remark', row.device.remark],
    ];

    for (const [field, rawValue] of incoming) {
      const value = rawValue?.trim();
      if (!value) continue;
      if ((device[field] as string | null | undefined) === value) continue;
      update[field] = value;
      (device as Record<string, unknown>)[field] = value;
    }

    if (Object.keys(update).length > 0) {
      const existingUpdate = deviceUpdates.get(String(device.id)) ?? {};
      deviceUpdates.set(String(device.id), { ...existingUpdate, ...update, updated_at: now });
    }

    return device;
  };

  for (const row of rows) {
    const device = await resolveDevice(row);
    if (!device) continue;

    const monthlyKey = `${String(device.id)}|${row.record_month}`;
    const deviceName = row.device.device_name?.trim() || device.device_name;
    const group = monthlyGroups.get(monthlyKey) ?? {
      device,
      deviceName,
      record_month: row.record_month,
      record_date: null,
      dust_total_pressure: null,
      remark: null,
      measurements: new Map(),
    };

    if (!group.record_date && row.record_date) group.record_date = row.record_date;
    if (group.dust_total_pressure === null && row.dust_total_pressure !== null) {
      group.dust_total_pressure = row.dust_total_pressure;
    }
    if (!group.remark && row.remark) group.remark = row.remark;

    for (const measurement of row.measurements) {
      const key = [
        measurement.measure_group,
        measurement.position ?? '',
        measurement.axis ?? '',
      ].join('|');
      group.measurements.set(key, measurement);
    }

    monthlyGroups.set(monthlyKey, group);
  }

  for (const [id, values] of deviceUpdates) {
    await updateRowById('run_fan_motor_device', id, values);
  }

  const existingMonthly = await selectRows<FanMotorMonthly>('run_fan_motor_monthly');
  const monthlyByKey = new Map<string, FanMotorMonthly>();
  for (const monthly of existingMonthly) {
    monthlyByKey.set(`${String(monthly.device_id)}|${monthly.record_month}`, monthly);
  }

  for (const group of monthlyGroups.values()) {
    const existing = monthlyByKey.get(`${String(group.device.id)}|${group.record_month}`);
    let monthlyId: string | number;

    if (existing) {
      monthlyId = existing.id;
      await updateRowById('run_fan_motor_monthly', monthlyId, {
        device_name: group.deviceName,
        record_date: group.record_date ?? existing.record_date,
        dust_total_pressure: group.dust_total_pressure ?? existing.dust_total_pressure,
        remark: group.remark ?? existing.remark,
        updated_at: now,
      });
      monthlyUpdated += 1;
    } else {
      const id = await insertRowReturningId('run_fan_motor_monthly', {
        device_id: group.device.id,
        device_name: group.deviceName,
        record_month: group.record_month,
        record_date: group.record_date,
        dust_total_pressure: group.dust_total_pressure,
        remark: group.remark,
        created_at: now,
        updated_at: now,
      });
      if (id === null) {
        throw new Error(`创建风机电机月度记录失败：${group.device.device_no}/${group.record_month}`);
      }
      monthlyId = id;
      monthlyCreated += 1;
    }

    await deleteRowsByColumn('run_fan_motor_measurement', 'monthly_id', monthlyId);

    const measurements: RowValues[] = [...group.measurements.values()].map((measurement) => ({
      monthly_id: monthlyId,
      device_id: group.device.id,
      record_month: group.record_month,
      measure_group: measurement.measure_group,
      position: measurement.position,
      axis: measurement.axis,
      value: measurement.value,
      unit: measurement.unit,
      created_at: now,
    }));

    if (measurements.length > 0) {
      await insertRows('run_fan_motor_measurement', measurements);
      measurementsInserted += measurements.length;
    }
  }

  return {
    devicesMatched: matchedIds.size,
    devicesCreated: createdIds.size,
    devicesUpdated: deviceUpdates.size,
    monthlyCreated,
    monthlyUpdated,
    measurementsInserted,
    skippedRows,
  };
}

async function importFanMotorTablesInternal(
  tables: Array<{ sheetName: string; rows: string[][] }>,
  options: FanMotorImportOptions,
): Promise<FanMotorImportSummary> {
  const optionMonth = options.recordMonth?.trim()
    ? normalizeMonth(options.recordMonth)
    : null;
  if (options.recordMonth?.trim() && !optionMonth) {
    throw new Error('record_month 格式应为 YYYY-MM');
  }

  const warnings: string[] = [];
  const parsedRows: ParsedImportRow[] = [];
  let skippedRows = 0;

  for (const table of tables) {
    const parsed = parseSheet(
      table.rows,
      table.sheetName,
      optionMonth,
      options.fileName,
      warnings,
    );
    parsedRows.push(...parsed.rows);
    skippedRows += parsed.skippedRows;
  }

  if (parsedRows.length === 0) {
    const detail = warnings.length > 0 ? `：${warnings.slice(0, 5).join('；')}` : '';
    throw new Error(
      `未识别到可导入的风机电机数据，请检查表头、设备字段和记录月份${detail}`,
    );
  }

  const readiness = await getFanMotorRuleReadinessFromDb();
  const result = await persistRows(parsedRows, new Date().toISOString(), warnings);
  const months = [...new Set(parsedRows.map((row) => row.record_month))];
  const summary: FanMotorImportSummary = {
    ok: true,
    ...(optionMonth
      ? { record_month: optionMonth }
      : months.length === 1
        ? { record_month: months[0] }
        : {}),
    sheetsProcessed: tables.length,
    devicesMatched: result.devicesMatched,
    devicesCreated: result.devicesCreated,
    devicesUpdated: result.devicesUpdated,
    monthlyCreated: result.monthlyCreated,
    monthlyUpdated: result.monthlyUpdated,
    measurementsInserted: result.measurementsInserted,
    skippedRows: skippedRows + result.skippedRows,
    warnings,
    ruleCheck: {
      skipped: readiness.checkSkipped,
      reason: readiness.reason,
      totalRules: readiness.totalRules,
      enabledRules: readiness.enabledRules,
      thresholdConfiguredRules: readiness.thresholdConfiguredRules,
      runnableRules: readiness.runnableRules,
    },
  };
  return summary;
}

export async function importFanMotorTables(
  tables: Array<{ sheetName: string; rows: unknown[][] }>,
  options: FanMotorImportOptions = {},
): Promise<FanMotorImportSummary> {
  const normalized = tables.map((table) => ({
    sheetName: table.sheetName || 'Sheet1',
    rows: table.rows.map((row) => (Array.isArray(row) ? row.map(cellText) : [])),
  }));
  return importFanMotorTablesInternal(normalized, options);
}

export async function importFanMotorWorkbook(
  data: ArrayBuffer | Uint8Array,
  options: FanMotorImportOptions = {},
): Promise<FanMotorImportSummary> {
  const sheets = await readWorkbookSheets(data);
  return importFanMotorTablesInternal(sheets, options);
}

export const FAN_MOTOR_MEASURE_GROUP_VALUES = FAN_MEASURE_GROUPS;
export const FAN_MOTOR_POSITION_VALUES = FAN_POSITIONS;
