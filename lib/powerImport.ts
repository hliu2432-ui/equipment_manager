import type {
  PowerDevice,
  PowerImportSummary,
  PowerMonthly,
} from './powerTypes';
import { parsePowerMeterFlag } from './powerTypes';
import { getPowerRuleReadinessFromDb } from './powerRules';
import {
  insertRowReturningId,
  selectRows,
  updateRowById,
  type RowValues,
} from './serverDb';

type PowerDeviceField =
  | 'device_no'
  | 'main_system_code'
  | 'device_name'
  | 'factory_department'
  | 'branch_plant'
  | 'has_power_meter'
  | 'rated_power_kw'
  | 'equip_status'
  | 'remark';

type PowerMonthlyField =
  | 'running_current'
  | 'meter_reading'
  | 'meter_reading_time'
  | 'last_stop_hours'
  | 'remark';

type MonthBlock = {
  key: string;
  hint: { year: number | null; month: number | null };
  fields: Partial<Record<PowerMonthlyField, number>>;
};

type ParsedRecord = {
  record_month: string;
  running_current: number | null;
  meter_reading: number | null;
  meter_reading_time: string | null;
  last_stop_hours: number | null;
  remark: string | null;
};

type ParsedRow = {
  sheetName: string;
  line: number;
  device: Partial<Record<PowerDeviceField, string>>;
  records: ParsedRecord[];
};

type ParsedSheet = {
  sheetName: string;
  rows: ParsedRow[];
  parsedRows: number;
  skippedRows: number;
};

type SheetMerge = {
  s: { r: number; c: number };
  e: { r: number; c: number };
};

const MAX_WARNINGS = 200;

function addWarning(warnings: string[], message: string): void {
  if (warnings.length < MAX_WARNINGS) warnings.push(message);
}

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
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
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

function extractMonthHint(text: string): { year: number | null; month: number | null } {
  const value = text.trim();
  if (!value) return { year: null, month: null };

  const full = /(\d{4})\s*[年\-_/.]\s*(\d{1,2})\s*月?/.exec(value);
  if (full) {
    const year = Number(full[1]);
    const month = Number(full[2]);
    if (year >= 2000 && month >= 1 && month <= 12) return { year, month };
  }

  const compact = /(\d{4})(\d{2})/.exec(value);
  if (compact) {
    const year = Number(compact[1]);
    const month = Number(compact[2]);
    if (year >= 2000 && month >= 1 && month <= 12) return { year, month };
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

function compactHeader(value: string): string {
  return value
    .toLowerCase()
    .replace(/[\s_\-—–/\\|:：,，.。()（）\[\]【】]+/g, '');
}

function headerScore(row: string[]): number {
  const text = row.join(' ').toLowerCase();
  const patterns: Array<[RegExp, number]> = [
    [/设备名称|除尘器名称|devicename/, 5],
    [/安装电表|has_power_meter|电表/, 4],
    [/额定功率|rated_power/, 4],
    [/厂部|factory/, 3],
    [/分厂|branch/, 3],
    [/运行电流|running_current|电流/, 4],
    [/抄表数|meter_reading|抄表/, 5],
    [/抄表时间|meter_time/, 5],
    [/停机时间|last_stop|停止时间/, 4],
    [/设备编号|deviceno/, 4],
  ];
  return patterns.reduce(
    (score, [pattern, weight]) => score + (pattern.test(text) ? weight : 0),
    0,
  );
}

function looksLikeMonthHeaderRow(row: string[]): boolean {
  const text = row.join(' ').toLowerCase().trim();
  if (!text) return false;
  if (/\d{4}[-/.年]\d{1,2}[-/.月]\d{1,2}/.test(text)) return false;
  if (!/(\d{4}\s*年\s*\d{1,2}\s*月|\d{1,2}\s*月|月份)/.test(text)) return false;

  const numericCount = row.filter((cell) =>
    /^[-+]?(?:\d+\.?\d*|\.\d+)$/.test(cell.trim()),
  ).length;
  return numericCount < 2;
}

function monthlyFieldScore(row: string[]): number {
  const text = row.join(' ').toLowerCase();
  const patterns = [/运行电流|running_current/, /抄表数|meter_reading/, /抄表时间|meter_time/, /停机时间|last_stop|距上次抄表/];
  return patterns.reduce((score, pattern) => score + (pattern.test(text) ? 5 : 0), 0);
}

function findHeaderBlock(table: string[][]): {
  start: number;
  fieldRow: number;
  monthRow: number | null;
  dataStart: number;
} | null {
  let bestIndex = -1;
  let bestMonthlyScore = 0;
  let fallbackIndex = -1;
  let fallbackScore = 0;
  for (let index = 0; index < Math.min(table.length, 30); index += 1) {
    const row = table[index] ?? [];
    const monthlyScore = monthlyFieldScore(row);
    if (monthlyScore > bestMonthlyScore) {
      bestMonthlyScore = monthlyScore;
      bestIndex = index;
    }
    const score = headerScore(row);
    if (score > fallbackScore) {
      fallbackScore = score;
      fallbackIndex = index;
    }
  }

  const fieldRow = bestIndex >= 0 && bestMonthlyScore >= 4 ? bestIndex : fallbackIndex;
  if (fieldRow < 0 || fallbackScore < 4) return null;

  const monthRow =
    fieldRow > 0 && looksLikeMonthHeaderRow(table[fieldRow - 1] ?? [])
      ? fieldRow - 1
      : null;
  return {
    start: monthRow ?? fieldRow,
    fieldRow,
    monthRow,
    dataStart: fieldRow + 1,
  };
}

function fillHeaderRow(row: string[] | undefined, width: number): string[] {
  const values = Array.from({ length: width }, (_, index) => (row?.[index] ?? '').trim());
  let last = '';
  return values.map((value) => {
    if (value) last = value;
    return last;
  });
}

function mapDeviceField(header: string): PowerDeviceField | null {
  const compact = compactHeader(header);
  if (/设备名称|除尘器名称|devicename|设备名/.test(compact)) return 'device_name';
  if (/设备编号|deviceno|设备代码/.test(compact)) return 'device_no';
  if (/主系统编码|主系统代码|mainsystemcode|系统编码|系统代码/.test(compact)) {
    return 'main_system_code';
  }
  if (/安装电表|has_power_meter|电表|meter/.test(compact)) return 'has_power_meter';
  if (/额定功率|rated_power/.test(compact)) return 'rated_power_kw';
  if (/厂部|factory_department|factory|车间/.test(compact)) return 'factory_department';
  if (/分厂|branch_plant|branch/.test(compact)) return 'branch_plant';
  if (/设备状态|运行状态|equip_status/.test(compact)) return 'equip_status';
  if (/备注|remark/.test(compact)) return 'remark';
  return null;
}

function mapMonthlyField(header: string): PowerMonthlyField | null {
  const compact = compactHeader(header);
  if (/运行电流|running_current|电流/.test(compact)) return 'running_current';
  if (/抄表数|meter_reading|抄表数/.test(compact)) return 'meter_reading';
  if (/抄表时间|meter_reading_time|抄表日期/.test(compact)) return 'meter_reading_time';
  if (/停机时间|last_stop_hours|距上次抄表|停机小时/.test(compact)) {
    return 'last_stop_hours';
  }
  if (/备注|remark/.test(compact)) return 'remark';
  return null;
}

function cleanSheetName(name: string): string {
  return name.replace(/[\[\]【】()（）\s]/g, '').toLowerCase();
}

function hasPowerSheetName(sheetName: string): boolean {
  return /用电量统计|电量统计|用电量/.test(cleanSheetName(sheetName));
}

function isPowerSheet(
  table: string[][],
  sheetName: string,
): { candidate: boolean; byName: boolean } {
  const byName = hasPowerSheetName(sheetName);
  if (byName) return { candidate: true, byName };

  const headerText = table
    .slice(0, 30)
    .map((row) => row.join(' '))
    .join(' ')
    .toLowerCase();
  const hasDeviceName = /除尘器名称|设备名称/.test(headerText);
  const hasPowerKeyword = /运行电流|抄表数|抄表时间|停机时间|额定功率|安装电表/.test(
    headerText,
  );
  return { candidate: hasDeviceName && hasPowerKeyword, byName: false };
}

function parseHasPowerMeter(value: string | undefined): boolean {
  return parsePowerMeterFlag(value);
}

function expandMergedCells(matrix: string[][], merges: SheetMerge[] | undefined): string[][] {
  if (!merges || merges.length === 0) return matrix;
  const result = matrix.map((row) => [...row]);

  for (const merge of merges) {
    const value = result[merge.s.r]?.[merge.s.c] ?? '';
    if (!value) continue;
    for (let rowIndex = merge.s.r; rowIndex <= merge.e.r; rowIndex += 1) {
      if (!result[rowIndex]) result[rowIndex] = [];
      for (let columnIndex = merge.s.c; columnIndex <= merge.e.c; columnIndex += 1) {
        if (!result[rowIndex][columnIndex]) result[rowIndex][columnIndex] = value;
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

  const workbook = XLSX.read(data, {
    type: 'array',
    cellDates: true,
    dense: false,
    cellHTML: false,
    cellNF: false,
    cellStyles: false,
    cellFormula: false,
    bookFiles: false,
    bookVBA: false,
    sheetStubs: false,
  });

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
    const matrix = rows.map((row) =>
      Array.isArray(row) ? row.map((cell) => cellText(cell)) : [],
    );
    const expanded = expandMergedCells(
      matrix,
      worksheet['!merges'] as SheetMerge[] | undefined,
    );
    if (expanded.some((row) => row.some((cell) => cell.trim()))) {
      sheets.push({ sheetName, rows: expanded });
    }
  }

  if (sheets.length === 0) throw new Error('Excel 文件里没有有效工作表');
  return sheets;
}

function cellAt(row: string[], columnIndex: number | undefined): string {
  return columnIndex === undefined ? '' : cleanText(row[columnIndex]);
}

function deviceCellAt(
  row: string[],
  columnIndex: number | undefined,
  field: PowerDeviceField,
): string {
  if (columnIndex === undefined) return '';
  const text = cellText(row[columnIndex]).trim();
  if (field === 'has_power_meter' && text === '无') return text;
  return isSkippedCell(text) ? '' : text;
}

function parseSheet(
  table: string[][],
  sheetName: string,
  warnings: string[],
): ParsedSheet {
  const parsed: ParsedSheet = {
    sheetName,
    rows: [],
    parsedRows: 0,
    skippedRows: 0,
  };

  const sheetCheck = isPowerSheet(table, sheetName);
  if (!sheetCheck.candidate) {
    addWarning(warnings, `[${sheetName}] Sheet 名不匹配，已跳过`);
    return parsed;
  }

  const header = findHeaderBlock(table);
  if (!header) {
    addWarning(warnings, `[${sheetName}] 表头缺少必要列（未识别到月份/字段表头），已跳过`);
    return parsed;
  }

  const width = table
    .slice(header.start, header.fieldRow + 1)
    .reduce((max, row) => Math.max(max, row.length), 0);
  if (width === 0) {
    addWarning(warnings, `[${sheetName}] 表头缺少必要列（表头为空），已跳过`);
    return parsed;
  }

  const fieldRow = table[header.fieldRow] ?? [];
  const monthRow = header.monthRow === null ? undefined : table[header.monthRow];
  const monthValues = monthRow ? fillHeaderRow(monthRow, width) : [];
  const deviceColumns: Partial<Record<PowerDeviceField, number>> = {};
  const blocks = new Map<string, MonthBlock>();

  for (let columnIndex = 0; columnIndex < width; columnIndex += 1) {
    const fieldText = (fieldRow[columnIndex] ?? '').trim();
    const monthText = monthRow ? (monthValues[columnIndex] ?? '') : '';
    const monthHint = extractMonthHint(monthText);

    if (!fieldText) {
      const monthDeviceField = mapDeviceField(monthText);
      if (
        monthDeviceField &&
        deviceColumns[monthDeviceField] === undefined
      ) {
        deviceColumns[monthDeviceField] = columnIndex;
      }
      continue;
    }

    if (/备注/.test(compactHeader(fieldText))) {
      if (monthHint.month) {
        const key = `${monthHint.year ?? ''}|${monthHint.month}`;
        const block = blocks.get(key) ?? { key, hint: monthHint, fields: {} };
        if (block.fields.remark === undefined) block.fields.remark = columnIndex;
        blocks.set(key, block);
      } else if (deviceColumns.remark === undefined) {
        deviceColumns.remark = columnIndex;
      }
      continue;
    }

    const deviceField = mapDeviceField(fieldText);
    if (deviceField) {
      if (deviceColumns[deviceField] === undefined) {
        deviceColumns[deviceField] = columnIndex;
      }
      continue;
    }

    const monthlyField = mapMonthlyField(fieldText);
    if (!monthlyField) continue;

    const key = `${monthHint.year ?? ''}|${monthHint.month ?? ''}`;
    const block = blocks.get(key) ?? { key, hint: monthHint, fields: {} };
    if (block.fields[monthlyField] === undefined) {
      block.fields[monthlyField] = columnIndex;
    }
    blocks.set(key, block);
  }

  const missingColumns: string[] = [];
  if (deviceColumns.device_name === undefined) {
    missingColumns.push('设备名称/除尘器名称');
  }
  const monthlyFields = new Set<PowerMonthlyField>();
  for (const block of blocks.values()) {
    for (const field of Object.keys(block.fields) as PowerMonthlyField[]) {
      monthlyFields.add(field);
    }
  }
  const requiredMonthlyFields: Array<[PowerMonthlyField, string]> = [
    ['running_current', '运行电流'],
    ['meter_reading', '抄表数'],
    ['meter_reading_time', '抄表时间'],
    ['last_stop_hours', '停机时间'],
  ];
  for (const [field, label] of requiredMonthlyFields) {
    if (!monthlyFields.has(field)) missingColumns.push(label);
  }
  if (missingColumns.length > 0) {
    addWarning(
      warnings,
      `[${sheetName}] 表头缺少必要列（${missingColumns.join('、')}），已跳过`,
    );
    return parsed;
  }

  const titleText = table
    .slice(0, header.start)
    .map((row) => row.join(' '))
    .join(' ');
  const defaultYear =
    extractYearFromText(sheetName) ??
    extractYearFromText(titleText) ??
    null;
  const sheetMonthHint = extractMonthHint(sheetName);

  const deviceFields: PowerDeviceField[] = [
    'device_no',
    'main_system_code',
    'device_name',
    'factory_department',
    'branch_plant',
    'has_power_meter',
    'rated_power_kw',
    'equip_status',
    'remark',
  ];
  const carry: Partial<Record<PowerDeviceField, string>> = {};

  for (let rowIndex = header.dataStart; rowIndex < table.length; rowIndex += 1) {
    const row = table[rowIndex] ?? [];
    if (row.every((cell) => !String(cell ?? '').trim())) continue;
    parsed.parsedRows += 1;
    const line = rowIndex + 1;

    const device: Partial<Record<PowerDeviceField, string>> = {};
    for (const field of deviceFields) {
      const columnIndex = deviceColumns[field];
      if (columnIndex === undefined) continue;
      const value = deviceCellAt(row, columnIndex, field);
      if (value) carry[field] = value;
      if (carry[field]) device[field] = carry[field];
    }

    const deviceName = device.device_name?.trim() ?? '';
    if (!deviceName) {
      parsed.skippedRows += 1;
      addWarning(warnings, `[${sheetName}] 第 ${line} 行设备名称为空，已跳过`);
      continue;
    }
    const hasMeter = parseHasPowerMeter(device.has_power_meter);
    const records: ParsedRecord[] = [];

    for (const block of blocks.values()) {
      const runningCurrentText = cellAt(row, block.fields.running_current);
      const meterReadingText = cellAt(row, block.fields.meter_reading);
      const meterTimeText = cellAt(row, block.fields.meter_reading_time);
      const stopText = cellAt(row, block.fields.last_stop_hours);
      const remark = cellAt(row, block.fields.remark);

      if (
        !runningCurrentText &&
        !meterReadingText &&
        !meterTimeText &&
        !stopText &&
        !remark
      ) {
        continue;
      }
      if (!hasMeter && !runningCurrentText && !stopText && !remark) {
        continue;
      }

      const meterTime = normalizeDateText(meterTimeText);
      if (meterTimeText && !meterTime) {
        addWarning(
          warnings,
          `[${sheetName}] 第 ${line} 行抄表时间无法解析：${meterTimeText}`,
        );
      }

      let recordMonth: string | null = null;
      if (block.hint.month) {
        const year =
          block.hint.year ??
          defaultYear ??
          sheetMonthHint.year ??
          (meterTime ? Number(meterTime.slice(0, 4)) : null) ??
          new Date().getFullYear();
        recordMonth = `${year}-${pad(block.hint.month)}`;
      } else if (meterTime) {
        recordMonth = meterTime.slice(0, 7);
      } else if (sheetMonthHint.month) {
        const year = sheetMonthHint.year ?? defaultYear ?? new Date().getFullYear();
        recordMonth = `${year}-${pad(sheetMonthHint.month)}`;
      } else {
        addWarning(
          warnings,
          `[${sheetName}] 第 ${line} 行无法识别记录月份，已跳过`,
        );
        continue;
      }

      records.push({
        record_month: recordMonth,
        running_current: parseNumberText(runningCurrentText),
        meter_reading: hasMeter ? parseNumberText(meterReadingText) : null,
        meter_reading_time: hasMeter ? meterTime : null,
        last_stop_hours: parseNumberText(stopText),
        remark: remark || null,
      });
    }

    parsed.rows.push({ sheetName, line, device, records });
  }

  if (parsed.rows.length === 0 || !parsed.rows.some((row) => row.records.length > 0)) {
    addWarning(warnings, `[${sheetName}] 无有效数据行，已跳过`);
    parsed.rows = [];
  }

  return parsed;
}

function normalizedKey(value: string | null | undefined): string {
  return (value ?? '').trim().toLowerCase();
}

function deviceKey(device: {
  device_name: string;
  factory_department?: string | null;
  branch_plant?: string | null;
  rated_power_kw?: number | null;
  has_power_meter?: boolean;
}): string {
  return [
    normalizedKey(device.device_name),
    normalizedKey(device.factory_department),
    normalizedKey(device.branch_plant),
    device.rated_power_kw === null || device.rated_power_kw === undefined
      ? ''
      : String(device.rated_power_kw),
    device.has_power_meter === false ? '0' : '1',
  ].join('|');
}

async function persistRows(
  rows: ParsedRow[],
  now: string,
  warnings: string[],
): Promise<{
  successRows: number;
  devicesMatched: number;
  devicesCreated: number;
  devicesUpdated: number;
  monthlyCreated: number;
  monthlyUpdated: number;
}> {
  const existingDevices = await selectRows<PowerDevice>('run_power_device');
  const byKey = new Map<string, PowerDevice>();
  for (const device of existingDevices) {
    const normalized = {
      ...device,
      has_power_meter: parsePowerMeterFlag(device.has_power_meter),
    };
    byKey.set(deviceKey(normalized), normalized);
  }

  const deviceUpdates = new Map<string, RowValues>();
  const matchedIds = new Set<string>();
  const createdIds = new Set<string>();
  const monthlyGroups = new Map<
    string,
    { device: PowerDevice; record: ParsedRecord }
  >();
  let successRows = 0;

  const resolveDevice = async (row: ParsedRow): Promise<PowerDevice | null> => {
    const deviceName = row.device.device_name?.trim() ?? '';
    if (!deviceName) return null;

    const ratedPower = parseNumberText(row.device.rated_power_kw ?? '');
    const hasMeter = parseHasPowerMeter(row.device.has_power_meter);
    const values = {
      device_name: deviceName,
      factory_department: row.device.factory_department?.trim() || null,
      branch_plant: row.device.branch_plant?.trim() || null,
      rated_power_kw: ratedPower,
      has_power_meter: hasMeter,
    };
    const key = deviceKey(values);

    let device = byKey.get(key);
    if (!device) {
      const id = await insertRowReturningId('run_power_device', {
        device_no: row.device.device_no?.trim() || deviceName,
        main_system_code: row.device.main_system_code?.trim() || null,
        device_name: deviceName,
        factory_department: values.factory_department,
        branch_plant: values.branch_plant,
        has_power_meter: hasMeter ? '有' : '无',
        rated_power_kw: ratedPower,
        equip_status: row.device.equip_status?.trim() || '在用',
        remark: row.device.remark?.trim() || null,
        created_at: now,
        updated_at: now,
      });
      if (id === null) throw new Error(`创建电量统计设备失败：${deviceName}`);
      device = {
        id,
        device_no: row.device.device_no?.trim() || deviceName,
        main_system_code: row.device.main_system_code?.trim() || null,
        device_name: deviceName,
        factory_department: values.factory_department,
        branch_plant: values.branch_plant,
        has_power_meter: hasMeter,
        rated_power_kw: ratedPower,
        equip_status: row.device.equip_status?.trim() || '在用',
        remark: row.device.remark?.trim() || null,
        created_at: now,
        updated_at: now,
      };
      createdIds.add(String(id));
      byKey.set(key, device);
      return device;
    }

    matchedIds.add(String(device.id));
    const update: RowValues = {};
    for (const [field, value] of [
      ['device_no', row.device.device_no],
      ['main_system_code', row.device.main_system_code],
      ['device_name', row.device.device_name],
      ['equip_status', row.device.equip_status],
      ['remark', row.device.remark],
    ] as Array<[PowerDeviceField, string | undefined]>) {
      const text = value?.trim();
      if (!text) continue;
      if ((device[field] as string | null | undefined) === text) continue;
      update[field] = text;
      (device as Record<string, unknown>)[field] = text;
    }
    if (Object.keys(update).length > 0) {
      const current = deviceUpdates.get(String(device.id)) ?? {};
      deviceUpdates.set(String(device.id), { ...current, ...update, updated_at: now });
    }
    return device;
  };

  for (const row of rows) {
    const device = await resolveDevice(row);
    if (!device) {
      addWarning(
        warnings,
        `[${row.sheetName}] 第 ${row.line} 行设备无法匹配或新建`,
      );
      continue;
    }
    for (const record of row.records) {
      monthlyGroups.set(`${String(device.id)}|${record.record_month}`, {
        device,
        record,
      });
    }
    if (row.records.length > 0) successRows += 1;
  }

  for (const [id, values] of deviceUpdates) {
    await updateRowById('run_power_device', id, values);
  }

  const existingMonthly = await selectRows<PowerMonthly>('run_power_monthly');
  const monthlyByKey = new Map<string, PowerMonthly>();
  for (const monthly of existingMonthly) {
    monthlyByKey.set(`${String(monthly.device_id)}|${monthly.record_month}`, monthly);
  }

  let monthlyCreated = 0;
  let monthlyUpdated = 0;

  for (const group of monthlyGroups.values()) {
    const { device, record } = group;
    const key = `${String(device.id)}|${record.record_month}`;
    const existing = monthlyByKey.get(key);

    if (existing) {
      await updateRowById('run_power_monthly', existing.id, {
        device_name: device.device_name,
        running_current: record.running_current ?? existing.running_current,
        meter_reading: record.meter_reading ?? existing.meter_reading,
        meter_reading_time: record.meter_reading_time ?? existing.meter_reading_time,
        last_stop_hours: record.last_stop_hours ?? existing.last_stop_hours,
        remark: record.remark ?? existing.remark,
        updated_at: now,
      });
      monthlyUpdated += 1;
    } else {
      await insertRowReturningId('run_power_monthly', {
        device_id: device.id,
        device_name: device.device_name,
        record_month: record.record_month,
        running_current: record.running_current,
        meter_reading: record.meter_reading,
        meter_reading_time: record.meter_reading_time,
        last_stop_hours: record.last_stop_hours,
        remark: record.remark,
        created_at: now,
        updated_at: now,
      });
      monthlyCreated += 1;
    }
  }

  return {
    successRows,
    devicesMatched: matchedIds.size,
    devicesCreated: createdIds.size,
    devicesUpdated: deviceUpdates.size,
    monthlyCreated,
    monthlyUpdated,
  };
}

async function importPowerTablesInternal(
  tables: Array<{ sheetName: string; rows: string[][] }>,
): Promise<PowerImportSummary> {
  const warnings: string[] = [];
  const parsedRows: ParsedRow[] = [];
  let parsedTotal = 0;

  for (const table of tables) {
    const parsed = parseSheet(table.rows, table.sheetName, warnings);
    parsedRows.push(...parsed.rows);
    parsedTotal += parsed.parsedRows;
  }

  if (parsedRows.length === 0) {
    const detail = warnings.length > 0 ? `：${warnings.slice(0, 5).join('；')}` : '';
    throw new Error(`未识别到可导入的电量统计数据${detail}`);
  }

  const readiness = await getPowerRuleReadinessFromDb();
  const result = await persistRows(parsedRows, new Date().toISOString(), warnings);
  const months = [...new Set(
    parsedRows.flatMap((row) => row.records.map((record) => record.record_month)),
  )].sort();

  return {
    ok: true,
    record_months: months,
    sheetsProcessed: tables.length,
    parsedRows: parsedTotal,
    skippedRows: parsedTotal - result.successRows,
    ...result,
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
}

export async function importPowerTables(
  tables: Array<{ sheetName: string; rows: unknown[][] }>,
): Promise<PowerImportSummary> {
  const normalized = tables.map((table) => ({
    sheetName: table.sheetName || 'Sheet1',
    rows: table.rows.map((row) => (Array.isArray(row) ? row.map((cell) => cellText(cell)) : [])),
  }));
  return importPowerTablesInternal(normalized);
}

export async function importPowerWorkbook(
  data: ArrayBuffer | Uint8Array,
): Promise<PowerImportSummary> {
  const sheets = await readWorkbookSheets(data);
  return importPowerTablesInternal(sheets);
}
