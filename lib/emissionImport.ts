import type {
  EmissionDevice,
  EmissionImportSummary,
  EmissionMonthly,
  EmissionRetest,
} from './emissionTypes';
import { getEmissionRuleReadinessFromDb } from './emissionRules';
import {
  insertRowReturningId,
  selectRows,
  updateRowById,
  type RowValues,
} from './serverDb';

export type EmissionImportOptions = {
  recordMonth?: string;
  fileName?: string;
};

type DeviceField =
  | 'device_no'
  | 'main_system_code'
  | 'device_name'
  | 'work_area'
  | 'inspector'
  | 'device_type'
  | 'self_check_cycle_month'
  | 'self_check_cycle_year'
  | 'equip_status'
  | 'remark';

type MonthlyField =
  | 'check_time'
  | 'check_method'
  | 'check_result'
  | 'abnormal_retest_time'
  | 'abnormal_retest_result'
  | 'remark';

type MonthBlock = {
  key: string;
  hint: { year: number | null; month: number | null };
  fields: Partial<Record<MonthlyField, number>>;
};

type ParsedRecord = {
  record_month: string;
  check_time: string | null;
  check_method: string | null;
  check_result: string | null;
  abnormal_retest_time: string | null;
  abnormal_retest_result: string | null;
  remark: string | null;
};

type ParsedRow = {
  sheetName: string;
  line: number;
  device: Partial<Record<DeviceField, string>>;
  records: ParsedRecord[];
};

type ParsedSheet = {
  sheetName: string;
  rows: ParsedRow[];
  parsedRows: number;
  skippedRows: number;
  ignoredAttachmentColumns: number;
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
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '';
  }
  return String(value).replace(/\u00a0/g, ' ').trim();
}

function isSkippedCell(value: string): boolean {
  const text = value.trim();
  if (!text) return true;
  if (/^[\/\\\-—–]+$/.test(text) || /^(n\/?a|na|null|none|无|不适用)$/i.test(text)) {
    return true;
  }
  return (
    /^\[?(图片|图像|照片|附件|image|picture|photo)\]?$/i.test(text) ||
    /^data:image\//i.test(text) ||
    /^<img\b/i.test(text)
  );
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

function headerScore(row: string[]): number {
  const text = row.join(' ').toLowerCase();
  const patterns: Array<[RegExp, number]> = [
    [/设备名称|devicename/, 5],
    [/设备编号|deviceno|设备代码/, 5],
    [/责任点检|点检员|inspector/, 4],
    [/自查周期|selfcheck/, 4],
    [/异常复测/, 5],
    [/设备类型|设备类别|devicetype|类别/, 3],
    [/作业区|workarea/, 3],
    [/检查时间|自查时间|时间|checktime/, 2],
    [/检查方式|方式|method/, 2],
    [/检查结果|结果|result/, 2],
    [/附图|附件|attachment/, 4],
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
  if (!/(\d{1,2}\s*月|20\d{2}\s*年|月份)/.test(text)) return false;

  const numericCount = row.filter((cell) =>
    /^[-+]?(?:\d+\.?\d*|\.\d+)$/.test(cell.trim()),
  ).length;
  return numericCount < 2;
}

function findHeaderBlock(table: string[][]): {
  start: number;
  fieldRow: number;
  monthRow: number | null;
  dataStart: number;
} | null {
  let bestIndex = -1;
  let bestScore = 0;

  for (let index = 0; index < Math.min(table.length, 30); index += 1) {
    const score = headerScore(table[index] ?? []);
    if (score > bestScore) {
      bestScore = score;
      bestIndex = index;
    }
  }

  if (bestIndex < 0 || bestScore < 3) return null;

  const monthRow =
    bestIndex > 0 && looksLikeMonthHeaderRow(table[bestIndex - 1] ?? [])
      ? bestIndex - 1
      : null;
  const start = monthRow ?? bestIndex;

  return {
    start,
    fieldRow: bestIndex,
    monthRow,
    dataStart: bestIndex + 1,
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

function mapDeviceField(header: string): DeviceField | null {
  const compact = compactHeader(header);
  if (/设备名称|除尘器名称|devicename|设备名/.test(compact)) return 'device_name';
  if (/设备编号|deviceno|设备代码/.test(compact)) return 'device_no';
  if (/主系统编码|主系统代码|mainsystemcode|系统编码|系统代码/.test(compact)) {
    return 'main_system_code';
  }
  if (/责任点检|点检员|inspector/.test(compact)) return 'inspector';
  if (/作业区|workarea|区域/.test(compact)) return 'work_area';
  if (/设备类别|设备类型|devicecategory|devicetype|类别/.test(compact)) return 'device_type';
  if (/自查周期/.test(compact) && /月/.test(compact)) return 'self_check_cycle_month';
  if (/自查周期/.test(compact) && /年/.test(compact)) return 'self_check_cycle_year';
  if (/设备状态|运行状态|equipstatus/.test(compact)) return 'equip_status';
  if (/设备备注|备注|remark/.test(compact)) return 'remark';
  return null;
}

function mapMonthlyField(header: string): MonthlyField | null {
  const compact = compactHeader(header);
  if (/异常复测时间|异常复测日期|abnormalretesttime/.test(compact)) {
    return 'abnormal_retest_time';
  }
  if (/异常复测结果|abnormalretestresult/.test(compact)) {
    return 'abnormal_retest_result';
  }
  if (/检查时间|自查时间|时间|checktime/.test(compact)) return 'check_time';
  if (/检查方式|方式|method/.test(compact)) return 'check_method';
  if (/检查结果|结果|result/.test(compact)) return 'check_result';
  if (/备注|remark/.test(compact)) return 'remark';
  return null;
}

function isEmissionSheet(table: string[][], sheetName: string): boolean {
  const text = [sheetName, ...table.slice(0, 20).map((row) => row.join(' '))]
    .join(' ')
    .toLowerCase();
  if (/简单压力容器|储气罐|压力容器|安全阀|压力表|储气/.test(text)) return false;
  if (/滤袋|滤筒/.test(text)) return true;
  return /自查周期/.test(text) && /异常复测/.test(text);
}

type EmissionColumns = {
  device: Partial<Record<DeviceField, number>>;
  blocks: MonthBlock[];
  ignoredAttachmentColumns: number;
};

function isAttachmentHeader(header: string): boolean {
  return /附图|图片|照片|附件|attachment|image|photo/.test(compactHeader(header));
}

function buildColumns(
  fieldRow: string[],
  monthRow: string[] | undefined,
  width: number,
  optionMonth: string | null,
): EmissionColumns {
  const device: Partial<Record<DeviceField, number>> = {};
  const blocks = new Map<string, MonthBlock>();
  const monthValues = monthRow ? fillHeaderRow(monthRow, width) : [];
  let ignoredAttachmentColumns = 0;

  for (let columnIndex = 0; columnIndex < width; columnIndex += 1) {
    const fieldText = (fieldRow[columnIndex] ?? '').trim();
    if (!fieldText) continue;

    if (isAttachmentHeader(fieldText)) {
      ignoredAttachmentColumns += 1;
      continue;
    }

    const monthText = monthRow ? (monthValues[columnIndex] ?? '') : '';
    const monthHint = extractMonthHint(monthText);

    if (/备注/.test(compactHeader(fieldText))) {
      if (monthHint.month) {
        const key = optionMonth ?? `${monthHint.year ?? ''}|${monthHint.month}`;
        const block = blocks.get(key) ?? { key, hint: monthHint, fields: {} };
        if (block.fields.remark === undefined) block.fields.remark = columnIndex;
        blocks.set(key, block);
      } else if (device.remark === undefined) {
        device.remark = columnIndex;
      }
      continue;
    }

    const deviceField = mapDeviceField(fieldText);
    if (deviceField) {
      if (device[deviceField] === undefined) device[deviceField] = columnIndex;
      continue;
    }

    const monthlyField = mapMonthlyField(fieldText);
    if (!monthlyField) continue;

    const key = optionMonth ?? `${monthHint.year ?? ''}|${monthHint.month ?? ''}`;
    const block = blocks.get(key) ?? {
      key,
      hint: optionMonth
        ? { year: Number(optionMonth.slice(0, 4)), month: Number(optionMonth.slice(5, 7)) }
        : monthHint,
      fields: {},
    };
    if (block.fields[monthlyField] === undefined) {
      block.fields[monthlyField] = columnIndex;
    }
    blocks.set(key, block);
  }

  return {
    device,
    blocks: [...blocks.values()],
    ignoredAttachmentColumns,
  };
}

function cellAt(row: string[], columnIndex: number | undefined): string {
  return columnIndex === undefined ? '' : cleanText(row[columnIndex]);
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
    parsedRows: 0,
    skippedRows: 0,
    ignoredAttachmentColumns: 0,
  };
  if (!isEmissionSheet(table, sheetName)) {
    addWarning(warnings, `[${sheetName}] 非排放检测自查 Sheet，已跳过`);
    return parsed;
  }

  const header = findHeaderBlock(table);
  if (!header) {
    addWarning(warnings, `[${sheetName}] 未识别到自查汇总表表头，已跳过`);
    return parsed;
  }

  const width = table
    .slice(header.start, header.fieldRow + 1)
    .reduce((max, row) => Math.max(max, row.length), 0);
  if (width === 0) {
    addWarning(warnings, `[${sheetName}] 表头为空，已跳过`);
    return parsed;
  }

  const fieldRow = table[header.fieldRow] ?? [];
  const monthRow = header.monthRow === null ? undefined : table[header.monthRow];
  const columns = buildColumns(fieldRow, monthRow, width, optionMonth);
  parsed.ignoredAttachmentColumns = columns.ignoredAttachmentColumns;
  const titleText = table
    .slice(0, header.start)
    .map((row) => row.join(' '))
    .join(' ');
  const sheetMonthHint = extractMonthHint(sheetName);
  const defaultYear =
    extractYearFromText(sheetName) ??
    sheetMonthHint.year ??
    extractYearFromText(titleText) ??
    (fileName ? extractYearFromText(fileName) : null);

  const deviceFields: DeviceField[] = [
    'device_no',
    'main_system_code',
    'device_name',
    'work_area',
    'inspector',
    'device_type',
    'self_check_cycle_month',
    'self_check_cycle_year',
    'equip_status',
    'remark',
  ];
  const carry: Partial<Record<DeviceField, string>> = {};

  for (let rowIndex = header.dataStart; rowIndex < table.length; rowIndex += 1) {
    const row = table[rowIndex] ?? [];
    if (row.every((cell) => !String(cell ?? '').trim())) continue;
    parsed.parsedRows += 1;
    const line = rowIndex + 1;

    const device: Partial<Record<DeviceField, string>> = {};
    for (const field of deviceFields) {
      const columnIndex = columns.device[field];
      if (columnIndex === undefined) continue;
      const value = cellAt(row, columnIndex);
      if (value) carry[field] = value;
      if (carry[field]) device[field] = carry[field];
    }

    if (!device.device_no && !device.device_name) {
      parsed.skippedRows += 1;
      addWarning(warnings, `[${sheetName}] 第 ${line} 行缺少设备名称，已跳过`);
      continue;
    }

    const records: ParsedRecord[] = [];

    for (const block of columns.blocks) {
      const checkTimeText = cellAt(row, block.fields.check_time);
      const checkMethod = cellAt(row, block.fields.check_method);
      const checkResult = cellAt(row, block.fields.check_result);
      const retestTimeText = cellAt(row, block.fields.abnormal_retest_time);
      const retestResult = cellAt(row, block.fields.abnormal_retest_result);
      const remark = cellAt(row, block.fields.remark);

      if (
        !checkTimeText &&
        !checkMethod &&
        !checkResult &&
        !retestTimeText &&
        !retestResult &&
        !remark
      ) {
        continue;
      }

      const checkTime = normalizeDateText(checkTimeText);
      if (checkTimeText && !checkTime) {
        addWarning(
          warnings,
          `[${sheetName}] 第 ${line} 行检查时间无法解析：${checkTimeText}`,
        );
      }
      const retestTime = normalizeDateText(retestTimeText);
      if (retestTimeText && !retestTime) {
        addWarning(
          warnings,
          `[${sheetName}] 第 ${line} 行异常复测时间无法解析：${retestTimeText}`,
        );
      }

      let recordMonth: string | null = optionMonth;
      if (!recordMonth) {
        const monthHint = block.hint.month ? block.hint : sheetMonthHint;
        if (monthHint.month) {
          const year =
            monthHint.year ??
            defaultYear ??
            (checkTime ? Number(checkTime.slice(0, 4)) : null) ??
            new Date().getFullYear();
          recordMonth = `${year}-${pad(monthHint.month)}`;
        } else if (checkTime) {
          recordMonth = checkTime.slice(0, 7);
        }
      }

      if (!recordMonth) {
        addWarning(
          warnings,
          `[${sheetName}] 第 ${line} 行无法识别记录月份，已跳过`,
        );
        continue;
      }

      records.push({
        record_month: recordMonth,
        check_time: checkTime,
        check_method: checkMethod || null,
        check_result: checkResult || null,
        abnormal_retest_time: retestTime,
        abnormal_retest_result: retestResult || null,
        remark: remark || null,
      });
    }

    parsed.rows.push({ sheetName, line, device, records });
  }

  return parsed;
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

function deviceKey(value: string): string {
  return value.trim().toLowerCase();
}

function deviceSystemKey(mainSystemCode: string, deviceName: string): string {
  return `${deviceKey(mainSystemCode)}|${deviceKey(deviceName)}`;
}

async function persistRows(
  rows: ParsedRow[],
  now: string,
  warnings: string[],
): Promise<{
  devicesMatched: number;
  devicesCreated: number;
  devicesUpdated: number;
  monthlyCreated: number;
  monthlyUpdated: number;
  retestsInserted: number;
  retestsUpdated: number;
  successRows: number;
}> {
  const existingDevices = await selectRows<EmissionDevice>('run_emission_device');
  const byNo = new Map<string, EmissionDevice>();
  const bySystemName = new Map<string, EmissionDevice>();
  const byName = new Map<string, EmissionDevice[]>();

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
  const monthlyGroups = new Map<
    string,
    {
      device: EmissionDevice;
      deviceName: string;
      record: ParsedRecord;
    }
  >();
  let successRows = 0;
  let monthlyCreated = 0;
  let monthlyUpdated = 0;
  let retestsInserted = 0;
  let retestsUpdated = 0;

  const resolveDevice = async (row: ParsedRow): Promise<EmissionDevice | null> => {
    const deviceNo = row.device.device_no?.trim() ?? '';
    const mainSystemCode = row.device.main_system_code?.trim() ?? '';
    const deviceName = row.device.device_name?.trim() ?? deviceNo;

    let device: EmissionDevice | undefined;
    if (deviceNo) device = byNo.get(deviceKey(deviceNo));
    if (!device && mainSystemCode && deviceName) {
      device = bySystemName.get(deviceSystemKey(mainSystemCode, deviceName));
    }
    if (!device && deviceName) {
      const matches = byName.get(deviceKey(deviceName)) ?? [];
      if (matches.length === 1) device = matches[0];
    }

    if (!device) {
      if (!deviceNo && !deviceName) return null;

      const resolvedDeviceNo = deviceNo || deviceName;
      const resolvedDeviceName = deviceName || deviceNo;
      const values: RowValues = {
        device_no: resolvedDeviceNo,
        main_system_code: mainSystemCode || null,
        device_name: resolvedDeviceName,
        work_area: row.device.work_area?.trim() || null,
        inspector: row.device.inspector?.trim() || null,
        device_type: row.device.device_type?.trim() || null,
        self_check_cycle_month: parseNumberText(row.device.self_check_cycle_month ?? ''),
        self_check_cycle_year: parseNumberText(row.device.self_check_cycle_year ?? ''),
        equip_status: row.device.equip_status?.trim() || '在用',
        remark: row.device.remark?.trim() || null,
        created_at: now,
        updated_at: now,
      };

      const id = await insertRowReturningId('run_emission_device', values);
      if (id === null) throw new Error(`创建排放检测设备失败：${resolvedDeviceNo}`);

      device = {
        id,
        device_no: resolvedDeviceNo,
        main_system_code: mainSystemCode || null,
        device_name: resolvedDeviceName,
        work_area: (values.work_area as string | null) ?? null,
        inspector: (values.inspector as string | null) ?? null,
        device_type: (values.device_type as string | null) ?? null,
        self_check_cycle_month: (values.self_check_cycle_month as number | null) ?? null,
        self_check_cycle_year: (values.self_check_cycle_year as number | null) ?? null,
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
      ['work_area', row.device.work_area],
      ['inspector', row.device.inspector],
      ['device_type', row.device.device_type],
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

    for (const field of ['self_check_cycle_month', 'self_check_cycle_year'] as const) {
      const value = parseNumberText(row.device[field] ?? '');
      if (value === null) continue;
      if (Number(device[field] ?? NaN) === value) continue;
      update[field] = value;
      (device as Record<string, unknown>)[field] = value;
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
      const key = `${String(device.id)}|${record.record_month}`;
      const deviceName = row.device.device_name?.trim() || device.device_name;
      monthlyGroups.set(key, { device, deviceName, record });
    }
    if (row.records.length > 0) successRows += 1;
  }

  for (const [id, values] of deviceUpdates) {
    await updateRowById('run_emission_device', id, values);
  }

  const existingMonthly = await selectRows<EmissionMonthly>('run_emission_monthly');
  const monthlyByKey = new Map<string, EmissionMonthly>();
  for (const monthly of existingMonthly) {
    monthlyByKey.set(`${String(monthly.device_id)}|${monthly.record_month}`, monthly);
  }

  const existingRetests = await selectRows<EmissionRetest>('run_emission_retest');
  const retestByKey = new Map<string, EmissionRetest>();
  for (const retest of existingRetests) {
    retestByKey.set(
      `${String(retest.monthly_id)}|${retest.retest_time ?? ''}|${retest.retest_result ?? ''}`,
      retest,
    );
  }

  for (const group of monthlyGroups.values()) {
    const { record } = group;
    const key = `${String(group.device.id)}|${record.record_month}`;
    const existing = monthlyByKey.get(key);
    const hasImportRetest = Boolean(
      record.abnormal_retest_time || record.abnormal_retest_result,
    );
    let monthlyId: string | number;

    if (existing) {
      monthlyId = existing.id;
      await updateRowById('run_emission_monthly', monthlyId, {
        device_name: group.deviceName,
        check_time: record.check_time ?? existing.check_time,
        check_method: record.check_method ?? existing.check_method,
        check_result: record.check_result ?? existing.check_result,
        abnormal_retest_time: hasImportRetest
          ? record.abnormal_retest_time ?? existing.abnormal_retest_time
          : existing.abnormal_retest_time,
        abnormal_retest_result: hasImportRetest
          ? record.abnormal_retest_result ?? existing.abnormal_retest_result
          : existing.abnormal_retest_result,
        remark: record.remark ?? existing.remark,
        updated_at: now,
      });
      monthlyUpdated += 1;
    } else {
      const id = await insertRowReturningId('run_emission_monthly', {
        device_id: group.device.id,
        device_name: group.deviceName,
        record_month: record.record_month,
        check_time: record.check_time,
        check_method: record.check_method,
        check_result: record.check_result,
        abnormal_retest_time: record.abnormal_retest_time,
        abnormal_retest_result: record.abnormal_retest_result,
        remark: record.remark,
        created_at: now,
        updated_at: now,
      });
      if (id === null) {
        throw new Error(
          `创建排放检测月度记录失败：${group.device.device_no}/${record.record_month}`,
        );
      }
      monthlyId = id;
      monthlyCreated += 1;
    }

    if (hasImportRetest) {
      const retestKey = `${String(monthlyId)}|${record.abnormal_retest_time ?? ''}|${record.abnormal_retest_result ?? ''}`;
      const existingRetest = retestByKey.get(retestKey);
      if (existingRetest) {
        await updateRowById('run_emission_retest', existingRetest.id, {
          remark: record.remark ?? existingRetest.remark,
        });
        retestsUpdated += 1;
      } else {
        const id = await insertRowReturningId('run_emission_retest', {
          monthly_id: monthlyId,
          device_id: group.device.id,
          record_month: record.record_month,
          retest_time: record.abnormal_retest_time,
          retest_result: record.abnormal_retest_result,
          attachment_url: null,
          remark: record.remark,
          created_at: now,
        });
        if (id === null) {
          throw new Error(
            `创建排放检测复测记录失败：${group.device.device_no}/${record.record_month}`,
          );
        }
        retestsInserted += 1;
      }
    }
  }

  return {
    devicesMatched: matchedIds.size,
    devicesCreated: createdIds.size,
    devicesUpdated: deviceUpdates.size,
    monthlyCreated,
    monthlyUpdated,
    retestsInserted,
    retestsUpdated,
    successRows,
  };
}

async function importEmissionTablesInternal(
  tables: Array<{ sheetName: string; rows: string[][] }>,
  options: EmissionImportOptions,
): Promise<EmissionImportSummary> {
  const optionMonth = options.recordMonth?.trim()
    ? normalizeMonth(options.recordMonth)
    : null;
  if (options.recordMonth?.trim() && !optionMonth) {
    throw new Error('record_month 格式应为 YYYY-MM');
  }

  const warnings: string[] = [];
  const parsedRows: ParsedRow[] = [];
  let totalParsedRows = 0;
  let ignoredAttachmentColumns = 0;

  for (const table of tables) {
    const parsed = parseSheet(
      table.rows,
      table.sheetName,
      optionMonth,
      options.fileName,
      warnings,
    );
    parsedRows.push(...parsed.rows);
    totalParsedRows += parsed.parsedRows;
    ignoredAttachmentColumns += parsed.ignoredAttachmentColumns;
  }

  if (parsedRows.length === 0) {
    const detail = warnings.length > 0 ? `：${warnings.slice(0, 5).join('；')}` : '';
    throw new Error(`未识别到可导入的排放检测自查数据${detail}`);
  }

  const readiness = await getEmissionRuleReadinessFromDb();
  const result = await persistRows(parsedRows, new Date().toISOString(), warnings);
  const months = [...new Set(
    parsedRows.flatMap((row) => row.records.map((record) => record.record_month)),
  )].sort();

  return {
    ok: true,
    record_months: optionMonth ? [optionMonth] : months,
    sheetsProcessed: tables.length,
    ...result,
    parsedRows: totalParsedRows,
    skippedRows: totalParsedRows - result.successRows,
    ignoredAttachmentColumns,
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

export async function importEmissionTables(
  tables: Array<{ sheetName: string; rows: unknown[][] }>,
  options: EmissionImportOptions = {},
): Promise<EmissionImportSummary> {
  const normalized = tables.map((table) => ({
    sheetName: table.sheetName || 'Sheet1',
    rows: table.rows.map((row) => (Array.isArray(row) ? row.map(cellText) : [])),
  }));
  return importEmissionTablesInternal(normalized, options);
}

export async function importEmissionWorkbook(
  data: ArrayBuffer | Uint8Array,
  options: EmissionImportOptions = {},
): Promise<EmissionImportSummary> {
  const sheets = await readWorkbookSheets(data);
  return importEmissionTablesInternal(sheets, options);
}
