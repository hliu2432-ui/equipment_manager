import type {
  PressureChamber,
  PressureDevice,
  PressureImportSummary,
  PressureMonthly,
} from './pressureTypes';
import { getPressureRuleReadinessFromDb } from './pressureRules';
import {
  insertRowReturningId,
  selectRows,
  updateRowById,
  type RowValues,
} from './serverDb';

type PressureDeviceField =
  | 'device_no'
  | 'main_system_code'
  | 'device_name'
  | 'workshop'
  | 'inspector'
  | 'equip_status'
  | 'device_remark';

type ParsedRecord = {
  record_month: string;
  pressure_diff: number | null;
  data_status: string;
  remark: string | null;
};

type ParsedRow = {
  sheetName: string;
  line: number;
  device: Partial<Record<PressureDeviceField, string>>;
  chamberNo: string;
  chamberName: string;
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

type MonthColumn = {
  columnIndex: number;
  month: number;
  year: number | null;
};

export type PressureImportOptions = {
  year?: string | number | null;
  fileName?: string;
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

function parseNumberText(value: string): number | null {
  if (!value.trim() || isSkippedCell(value)) return null;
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

function extractYearFromText(text: string): number | null {
  const match = /(20\d{2})/.exec(text);
  return match ? Number(match[1]) : null;
}

function extractMonthHeader(value: string): {
  year: number | null;
  month: number | null;
} {
  const text = value.trim();
  if (!text) return { year: null, month: null };

  const full = /^(\d{4})\s*年\s*(\d{1,2})\s*月(?:份)?$/.exec(text);
  if (full) {
    const year = Number(full[1]);
    const month = Number(full[2]);
    if (year >= 2000 && month >= 1 && month <= 12) return { year, month };
  }

  const monthOnly = /^(\d{1,2})\s*月(?:份)?$/.exec(text);
  if (monthOnly) {
    const month = Number(monthOnly[1]);
    if (month >= 1 && month <= 12) return { year: null, month };
  }
  return { year: null, month: null };
}

function headerScore(row: string[]): number {
  const text = row.join(' ').toLowerCase();
  const monthCount = row.filter((cell) => extractMonthHeader(cell).month !== null).length;
  let score = monthCount * 3;
  if (/设备名称|除尘器名称/.test(text)) score += 5;
  if (/分室|分室名称|室号/.test(text)) score += 5;
  if (/作业区|车间/.test(text)) score += 2;
  if (/责任点检|责任人/.test(text)) score += 2;
  if (/备注/.test(text)) score += 1;
  return score;
}

function findHeaderRow(table: string[][]): number | null {
  let best = -1;
  let bestScore = 0;
  for (let index = 0; index < Math.min(table.length, 40); index += 1) {
    const score = headerScore(table[index] ?? []);
    if (score > bestScore) {
      bestScore = score;
      best = index;
    }
  }
  return best >= 0 && bestScore >= 6 ? best : null;
}

function mapDeviceField(header: string): PressureDeviceField | null {
  const compact = compactHeader(header);
  if (/设备名称|除尘器名称|devicename|设备名/.test(compact)) return 'device_name';
  if (/设备编号|deviceno|设备代码/.test(compact)) return 'device_no';
  if (/主系统编码|主系统代码|mainsystemcode|系统编码|系统代码/.test(compact)) {
    return 'main_system_code';
  }
  if (/作业区|车间|workshop/.test(compact)) return 'workshop';
  if (/责任点检|责任人|点检人|inspector/.test(compact)) return 'inspector';
  if (/设备状态|运行状态|equip_status/.test(compact)) return 'equip_status';
  if (/设备备注|deviceremark/.test(compact)) return 'device_remark';
  return null;
}

function isChamberHeader(header: string): boolean {
  const compact = compactHeader(header);
  return /分室|室号|chamber/.test(compact);
}

function mapChamberNameHeader(header: string): boolean {
  return /分室名称|chamber_name/.test(compactHeader(header));
}

function normalizeChamberNo(value: string): string {
  const text = value.trim();
  if (!text) return '';
  const matched = /^(\d+)\s*#/.exec(text);
  if (matched) return `${Number(matched[1])}#`;
  if (/^\d+$/.test(text)) return `${Number(text)}#`;
  return text;
}

function cleanSheetName(name: string): string {
  return name.replace(/[\[\]【】()（）\s]/g, '').toLowerCase();
}

function isPressureSheet(table: string[][], sheetName: string): boolean {
  if (/压差|压差倾向/.test(cleanSheetName(sheetName))) return true;
  const headerText = table
    .slice(0, 40)
    .map((row) => row.join(' '))
    .join(' ')
    .toLowerCase();
  const hasMonthColumn = table
    .slice(0, 40)
    .some((row) => row.filter((cell) => extractMonthHeader(cell).month !== null).length >= 2);
  return (
    hasMonthColumn &&
    /设备名称|除尘器名称/.test(headerText) &&
    /分室|分室名称|室号/.test(headerText)
  );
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

function parsePressureCell(value: unknown): {
  pressure_diff: number | null;
  data_status: string;
  note: string | null;
} | null {
  const text = cellText(value).trim();
  if (!text || /^[\/\\\-—–]+$/.test(text)) return null;
  if (text === '无') {
    return { pressure_diff: null, data_status: 'missing', note: null };
  }
  const number = parseNumberText(text);
  if (number !== null) {
    return { pressure_diff: number, data_status: 'normal', note: null };
  }
  return { pressure_diff: null, data_status: 'missing', note: text };
}

function parseSheet(
  table: string[][],
  sheetName: string,
  defaultYear: number | null,
  warnings: string[],
): ParsedSheet {
  const parsed: ParsedSheet = {
    sheetName,
    rows: [],
    parsedRows: 0,
    skippedRows: 0,
  };

  if (!isPressureSheet(table, sheetName)) {
    addWarning(warnings, `[${sheetName}] 非压差倾向 Sheet，已跳过`);
    return parsed;
  }

  const headerRow = findHeaderRow(table);
  if (headerRow === null) {
    addWarning(warnings, `[${sheetName}] 表头缺少必要列（未识别到分室/月份表头），已跳过`);
    return parsed;
  }

  const header = table[headerRow] ?? [];
  const deviceColumns: Partial<Record<PressureDeviceField, number>> = {};
  let chamberColumn: number | undefined;
  let chamberNameColumn: number | undefined;
  let remarkColumn: number | undefined;
  const monthColumns: MonthColumn[] = [];

  header.forEach((cell, columnIndex) => {
    const month = extractMonthHeader(cell);
    if (month.month !== null) {
      monthColumns.push({
        columnIndex,
        month: month.month,
        year: month.year,
      });
      return;
    }

    if (mapChamberNameHeader(cell)) {
      if (chamberNameColumn === undefined) chamberNameColumn = columnIndex;
      return;
    }
    if (isChamberHeader(cell)) {
      if (chamberColumn === undefined) chamberColumn = columnIndex;
      return;
    }
    if (/备注/.test(compactHeader(cell))) {
      if (remarkColumn === undefined) remarkColumn = columnIndex;
      return;
    }

    const deviceField = mapDeviceField(cell);
    if (deviceField && deviceColumns[deviceField] === undefined) {
      deviceColumns[deviceField] = columnIndex;
    }
  });

  if (
    deviceColumns.device_name === undefined ||
    chamberColumn === undefined ||
    monthColumns.length === 0
  ) {
    const missing: string[] = [];
    if (deviceColumns.device_name === undefined) missing.push('设备名称/除尘器名称');
    if (chamberColumn === undefined) missing.push('分室');
    if (monthColumns.length === 0) missing.push('1月–12月月份列');
    addWarning(
      warnings,
      `[${sheetName}] 表头缺少必要列（${missing.join('、')}），已跳过`,
    );
    return parsed;
  }

  const titleText = table
    .slice(0, headerRow)
    .map((row) => row.join(' '))
    .join(' ');

  const deviceFields: PressureDeviceField[] = [
    'device_no',
    'main_system_code',
    'device_name',
    'workshop',
    'inspector',
    'equip_status',
    'device_remark',
  ];

  let carry: Partial<Record<PressureDeviceField, string>> = {};

  for (let rowIndex = headerRow + 1; rowIndex < table.length; rowIndex += 1) {
    const row = table[rowIndex] ?? [];
    if (row.every((cell) => !String(cell ?? '').trim())) continue;
    parsed.parsedRows += 1;
    const line = rowIndex + 1;

    const deviceName = cleanText(row[deviceColumns.device_name]);
    if (deviceName && deviceName !== carry.device_name) {
      carry = {};
    }
    for (const field of deviceFields) {
      const columnIndex = deviceColumns[field];
      if (columnIndex === undefined) continue;
      const value = cleanText(row[columnIndex]);
      if (value) carry[field] = value;
    }
    if (!deviceName && carry.device_name) {
      carry.device_name = carry.device_name;
    }

    if (!carry.device_name) {
      parsed.skippedRows += 1;
      addWarning(warnings, `[${sheetName}] 第 ${line} 行设备名称为空，已跳过`);
      continue;
    }

    const chamberRaw = cleanText(row[chamberColumn]);
    const chamberNo = normalizeChamberNo(chamberRaw);
    if (!chamberNo) {
      parsed.skippedRows += 1;
      addWarning(warnings, `[${sheetName}] 第 ${line} 行分室为空，已跳过`);
      continue;
    }
    const chamberName =
      chamberNameColumn === undefined
        ? chamberRaw || chamberNo
        : cleanText(row[chamberNameColumn]) || chamberRaw || chamberNo;
    const rowRemark = remarkColumn === undefined ? '' : cleanText(row[remarkColumn]);

    const device: Partial<Record<PressureDeviceField, string>> = {};
    for (const field of deviceFields) {
      const value = carry[field];
      if (field === 'device_name' && !deviceName) {
        device.device_name = carry.device_name;
      } else if (value) {
        device[field] = value;
      }
    }
    if (!device.device_name) device.device_name = carry.device_name;

    const records: ParsedRecord[] = [];

    for (const monthColumn of monthColumns) {
      const cellResult = parsePressureCell(row[monthColumn.columnIndex]);
      if (!cellResult) continue;

      const year =
        defaultYear ??
        monthColumn.year ??
        extractYearFromText(sheetName) ??
        extractYearFromText(titleText) ??
        new Date().getFullYear();
      const recordMonth = `${year}-${pad(monthColumn.month)}`;
      const remark =
        [rowRemark, cellResult.note].filter(Boolean).join('；') || null;

      records.push({
        record_month: recordMonth,
        pressure_diff: cellResult.pressure_diff,
        data_status: cellResult.data_status,
        remark,
      });
    }

    parsed.rows.push({
      sheetName,
      line,
      device,
      chamberNo,
      chamberName,
      records,
    });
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

async function persistRows(
  rows: ParsedRow[],
  now: string,
): Promise<{
  successRows: number;
  devicesMatched: number;
  devicesCreated: number;
  chambersMatched: number;
  chambersCreated: number;
  monthlyCreated: number;
  monthlyUpdated: number;
}> {
  const existingDevices = await selectRows<PressureDevice>('run_pressure_device');
  const existingDeviceIds = new Set(existingDevices.map((device) => String(device.id)));
  const deviceByNo = new Map<string, PressureDevice>();
  const deviceByName = new Map<string, PressureDevice[]>();
  for (const device of existingDevices) {
    if (device.device_no) deviceByNo.set(normalizedKey(device.device_no), device);
    const nameKey = normalizedKey(device.device_name);
    deviceByName.set(nameKey, [...(deviceByName.get(nameKey) ?? []), device]);
  }

  const deviceUpdates = new Map<string, RowValues>();
  const matchedDevices = new Set<string>();
  const createdDevices = new Set<string>();
  const chamberGroups = new Map<
    string,
    {
      device: PressureDevice;
      chamberNo: string;
      chamberName: string;
      records: ParsedRecord[];
    }
  >();

  for (const row of rows) {
    const deviceName = row.device.device_name?.trim() ?? '';
    if (!deviceName) continue;

    let device =
      (row.device.device_no
        ? deviceByNo.get(normalizedKey(row.device.device_no))
        : undefined) ??
      deviceByName.get(normalizedKey(deviceName))?.[0];

    if (!device) {
      const id = await insertRowReturningId('run_pressure_device', {
        device_no: row.device.device_no?.trim() || deviceName,
        main_system_code: row.device.main_system_code?.trim() || null,
        device_name: deviceName,
        workshop: row.device.workshop?.trim() || null,
        inspector: row.device.inspector?.trim() || null,
        equip_status: row.device.equip_status?.trim() || '在用',
        remark: row.device.device_remark?.trim() || null,
        created_at: now,
        updated_at: now,
      });
      if (id === null) throw new Error(`创建压差倾向设备失败：${deviceName}`);
      device = {
        id,
        device_no: row.device.device_no?.trim() || deviceName,
        main_system_code: row.device.main_system_code?.trim() || null,
        device_name: deviceName,
        workshop: row.device.workshop?.trim() || null,
        inspector: row.device.inspector?.trim() || null,
        equip_status: row.device.equip_status?.trim() || '在用',
        remark: row.device.device_remark?.trim() || null,
        created_at: now,
        updated_at: now,
      };
      createdDevices.add(String(id));
      deviceByNo.set(normalizedKey(device.device_no), device);
      const nameKey = normalizedKey(device.device_name);
      deviceByName.set(nameKey, [...(deviceByName.get(nameKey) ?? []), device]);
    } else {
      if (existingDeviceIds.has(String(device.id))) {
        matchedDevices.add(String(device.id));
      }
      const update: RowValues = {};
      for (const [field, value] of [
        ['device_no', row.device.device_no],
        ['main_system_code', row.device.main_system_code],
        ['workshop', row.device.workshop],
        ['inspector', row.device.inspector],
        ['equip_status', row.device.equip_status],
        ['remark', row.device.device_remark],
      ] as Array<[PressureDeviceField, string | undefined]>) {
        const text = value?.trim();
        if (!text) continue;
        const dbField = field === 'device_remark' ? 'remark' : field;
        if ((device[dbField] as string | null | undefined) === text) continue;
        update[dbField] = text;
        (device as Record<string, unknown>)[dbField] = text;
      }
      if (Object.keys(update).length > 0) {
        const current = deviceUpdates.get(String(device.id)) ?? {};
        deviceUpdates.set(String(device.id), {
          ...current,
          ...update,
          updated_at: now,
        });
      }
    }

    const chamberKey = `${String(device.id)}|${normalizedKey(row.chamberNo)}`;
    const existingGroup = chamberGroups.get(chamberKey);
    if (existingGroup) {
      existingGroup.records.push(...row.records);
      if (row.chamberName) existingGroup.chamberName = row.chamberName;
    } else {
      chamberGroups.set(chamberKey, {
        device,
        chamberNo: row.chamberNo,
        chamberName: row.chamberName,
        records: [...row.records],
      });
    }
  }

  for (const [id, values] of deviceUpdates) {
    await updateRowById('run_pressure_device', id, values);
  }

  const existingChambers = await selectRows<PressureChamber>('run_pressure_chamber');
  const existingChamberIds = new Set(existingChambers.map((chamber) => String(chamber.id)));
  const chamberByKey = new Map<string, PressureChamber>();
  for (const chamber of existingChambers) {
    chamberByKey.set(
      `${String(chamber.device_id)}|${normalizedKey(chamber.chamber_no)}`,
      chamber,
    );
  }

  const matchedChambers = new Set<string>();
  const createdChambers = new Set<string>();
  const monthlyGroups = new Map<
    string,
    {
      device: PressureDevice;
      chamber: PressureChamber;
      record: ParsedRecord;
    }
  >();
  let successRows = 0;

  for (const group of chamberGroups.values()) {
    const { device, chamberNo, chamberName, records } = group;
    const chamberKey = `${String(device.id)}|${normalizedKey(chamberNo)}`;
    let chamber = chamberByKey.get(chamberKey);

    if (!chamber) {
      const id = await insertRowReturningId('run_pressure_chamber', {
        device_id: device.id,
        device_name: device.device_name,
        chamber_no: chamberNo,
        chamber_name: chamberName || chamberNo,
        remark: null,
        created_at: now,
        updated_at: now,
      });
      if (id === null) {
        throw new Error(`创建压差倾向分室失败：${device.device_name}/${chamberNo}`);
      }
      chamber = {
        id,
        device_id: device.id,
        device_name: device.device_name,
        chamber_no: chamberNo,
        chamber_name: chamberName || chamberNo,
        remark: null,
        created_at: now,
        updated_at: now,
      };
      createdChambers.add(String(id));
      chamberByKey.set(chamberKey, chamber);
    } else {
      if (existingChamberIds.has(String(chamber.id))) {
        matchedChambers.add(String(chamber.id));
      }
      if (chamberName && chamberName !== chamber.chamber_name) {
        await updateRowById('run_pressure_chamber', chamber.id, {
          chamber_name: chamberName,
          updated_at: now,
        });
        chamber.chamber_name = chamberName;
      }
    }

    for (const record of records) {
      monthlyGroups.set(`${String(device.id)}|${String(chamber.id)}|${record.record_month}`, {
        device,
        chamber,
        record,
      });
    }
    if (records.length > 0) successRows += 1;
  }

  const existingMonthly = await selectRows<PressureMonthly>('run_pressure_monthly');
  const monthlyByKey = new Map<string, PressureMonthly>();
  for (const monthly of existingMonthly) {
    monthlyByKey.set(
      `${String(monthly.device_id)}|${String(monthly.chamber_id)}|${monthly.record_month}`,
      monthly,
    );
  }

  let monthlyCreated = 0;
  let monthlyUpdated = 0;

  for (const group of monthlyGroups.values()) {
    const { device, chamber, record } = group;
    const key = `${String(device.id)}|${String(chamber.id)}|${record.record_month}`;
    const existing = monthlyByKey.get(key);
    if (existing) {
      await updateRowById('run_pressure_monthly', existing.id, {
        device_name: device.device_name,
        chamber_no: chamber.chamber_no,
        pressure_diff: record.pressure_diff,
        data_status: record.data_status,
        remark: record.remark,
        updated_at: now,
      });
      monthlyUpdated += 1;
    } else {
      await insertRowReturningId('run_pressure_monthly', {
        device_id: device.id,
        chamber_id: chamber.id,
        device_name: device.device_name,
        chamber_no: chamber.chamber_no,
        record_month: record.record_month,
        pressure_diff: record.pressure_diff,
        data_status: record.data_status,
        remark: record.remark,
        created_at: now,
        updated_at: now,
      });
      monthlyCreated += 1;
    }
  }

  return {
    successRows,
    devicesMatched: matchedDevices.size,
    devicesCreated: createdDevices.size,
    chambersMatched: matchedChambers.size,
    chambersCreated: createdChambers.size,
    monthlyCreated,
    monthlyUpdated,
  };
}

async function importPressureTablesInternal(
  tables: Array<{ sheetName: string; rows: string[][] }>,
  options: PressureImportOptions,
): Promise<PressureImportSummary> {
  const warnings: string[] = [];
  const yearOption = options.year === null || options.year === undefined
    ? null
    : Number(options.year);
  if (yearOption !== null && (!Number.isInteger(yearOption) || yearOption < 2000)) {
    throw new Error('year 必须是四位年份');
  }

  const parsedRows: ParsedRow[] = [];
  let parsedTotal = 0;

  for (const table of tables) {
    const defaultYear =
      yearOption ??
      extractYearFromText(table.sheetName) ??
      extractYearFromText(options.fileName ?? '') ??
      null;
    const parsed = parseSheet(table.rows, table.sheetName, defaultYear, warnings);
    parsedRows.push(...parsed.rows);
    parsedTotal += parsed.parsedRows;
  }

  if (parsedRows.length === 0) {
    const detail = warnings.length > 0 ? `：${warnings.slice(0, 5).join('；')}` : '';
    throw new Error(`未识别到可导入的压差倾向数据${detail}`);
  }

  const readiness = await getPressureRuleReadinessFromDb();
  const result = await persistRows(parsedRows, new Date().toISOString());
  const months = [
    ...new Set(parsedRows.flatMap((row) => row.records.map((record) => record.record_month))),
  ].sort();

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

export async function importPressureTables(
  tables: Array<{ sheetName: string; rows: unknown[][] }>,
  options: PressureImportOptions = {},
): Promise<PressureImportSummary> {
  const normalized = tables.map((table) => ({
    sheetName: table.sheetName || 'Sheet1',
    rows: table.rows.map((row) =>
      Array.isArray(row) ? row.map((cell) => cellText(cell)) : [],
    ),
  }));
  return importPressureTablesInternal(normalized, options);
}

export async function importPressureWorkbook(
  data: ArrayBuffer | Uint8Array,
  options: PressureImportOptions = {},
): Promise<PressureImportSummary> {
  const sheets = await readWorkbookSheets(data);
  return importPressureTablesInternal(sheets, options);
}
