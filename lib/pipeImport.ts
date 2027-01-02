import type {
  DustPipe,
  DustPipeImportSheetSummary,
  DustPipeImportSummary,
} from './dustPipeTypes';
import {
  cleanPipeText,
  extractPipeRegion,
  normalizePipeBoolean,
  normalizePipeDiameterRaw,
  parsePipeDiameter,
} from './dustPipeTypes';
import {
  insertRowReturningId,
  selectRows,
  updateRowById,
  type RowValues,
} from './serverDb';

type PipeField =
  | 'device_no'
  | 'main_system_code'
  | 'source_scope'
  | 'source_sheet'
  | 'factory_department'
  | 'branch_plant'
  | 'system_name'
  | 'suction_point'
  | 'pipe_diameter_raw'
  | 'has_control_valve_raw'
  | 'has_flow_detection_hole_raw'
  | 'equip_status'
  | 'related_collector_name'
  | 'remark';

type ParsedRow = {
  sheetName: string;
  line: number;
  fields: Partial<Record<PipeField, string>>;
  pipeDiameterMm: number | null;
  hasControlValve: boolean | null;
  hasFlowDetectionHole: boolean | null;
  key: string;
};

type SheetMerge = {
  s: { r: number; c: number };
  e: { r: number; c: number };
};

const MAX_WARNINGS = 200;
const HEADER_SCAN_ROWS = 10;

function addWarning(warnings: string[], message: string): void {
  if (warnings.length < MAX_WARNINGS) warnings.push(message);
}

function cellText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return '';
    return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
  }
  if (typeof value === 'boolean') return value ? '是' : '否';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  return String(value).replace(/\u00a0/g, ' ').trim();
}

function compactHeader(value: string): string {
  return value
    .toLowerCase()
    .replace(/[\s_\-—–/\\|:：,，.。()（）\[\]【】]+/g, '');
}

function mapHeader(header: string): PipeField | null {
  const compact = compactHeader(header);
  if (!compact) return null;
  if (/所属除尘系统|除尘系统/.test(compact)) return 'system_name';
  if (/吸点位置/.test(compact)) return 'suction_point';
  if (/管道直径/.test(compact)) return 'pipe_diameter_raw';
  if (/有无调节阀门|调节阀门/.test(compact)) return 'has_control_valve_raw';
  if (/有无风量检测孔|风量检测孔/.test(compact)) return 'has_flow_detection_hole_raw';
  if (/设备编号|设备编码/.test(compact)) return 'device_no';
  if (/主系统编码|主系统代码/.test(compact)) return 'main_system_code';
  if (/所属厂部|厂部/.test(compact)) return 'factory_department';
  if (/所属分厂|分厂/.test(compact)) return 'branch_plant';
  if (/设备状态/.test(compact)) return 'equip_status';
  if (/关联除尘本体|关联除尘器/.test(compact)) return 'related_collector_name';
  if (/备注/.test(compact)) return 'remark';
  return null;
}

function headerScore(row: string[]): number {
  let score = 0;
  if (row.some((cell) => /所属除尘系统/.test(cell))) score += 10;
  if (row.some((cell) => /吸点位置/.test(cell))) score += 10;
  if (row.some((cell) => /管道直径/.test(cell))) score += 10;
  return score + row.map((cell) => mapHeader(cell)).filter(Boolean).length;
}

function hasRequiredHeaders(row: string[]): boolean {
  const text = row.join(' ').toLowerCase();
  return /所属除尘系统/.test(text) && /吸点位置/.test(text) && /管道直径/.test(text);
}

function findHeaderRow(table: string[][]): number | null {
  let best: number | null = null;
  let bestScore = 0;
  for (let index = 0; index < Math.min(table.length, HEADER_SCAN_ROWS); index += 1) {
    const row = table[index] ?? [];
    if (!hasRequiredHeaders(row)) continue;
    const score = headerScore(row);
    if (score > bestScore) {
      best = index;
      bestScore = score;
    }
  }
  return best;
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

function isFilterRow(row: string[]): boolean {
  const values = row.map((cell) => cell.trim()).filter(Boolean);
  if (values.length === 0) return true;
  if (values.some((value) => /^(筛选|筛选行|合计|小计|总计)$/.test(value))) return true;
  return /^(合计|小计|总计|筛选|填表人|审核人|说明)/.test(values.join(' '));
}

function pipeKey(fields: {
  factory_department?: string | null;
  branch_plant?: string | null;
  system_name?: string | null;
  suction_point?: string | null;
  pipe_diameter_raw?: string | null;
}): string {
  return [
    String(fields.factory_department ?? '').trim().toLowerCase(),
    String(fields.branch_plant ?? '').trim().toLowerCase(),
    String(fields.system_name ?? '').trim().toLowerCase(),
    String(fields.suction_point ?? '').trim().toLowerCase(),
    String(fields.pipe_diameter_raw ?? '').trim().toLowerCase(),
  ].join('|');
}

function parseSheet(
  table: string[][],
  sheetName: string,
  fileName: string | undefined,
  warnings: string[],
): {
  rows: ParsedRow[];
  summary: DustPipeImportSheetSummary;
  mappedFields: string[];
} {
  const summary: DustPipeImportSheetSummary = {
    sheetName,
    headerRow: null,
    mappedFields: [],
    created: 0,
    updated: 0,
    skipped: 0,
    duplicate: 0,
    reason: null,
  };

  const headerRow = findHeaderRow(table);
  if (headerRow === null) {
    summary.reason = '前10行未识别到所属除尘系统/吸点位置/管道直径表头';
    addWarning(warnings, `[${sheetName}] ${summary.reason}，已跳过`);
    return { rows: [], summary, mappedFields: [] };
  }
  summary.headerRow = headerRow + 1;

  const header = table[headerRow] ?? [];
  const columns: Partial<Record<PipeField, number>> = {};
  header.forEach((cell, index) => {
    const field = mapHeader(cell);
    if (field && columns[field] === undefined) columns[field] = index;
  });
  summary.mappedFields = Object.keys(columns);
  if (columns.system_name === undefined || columns.suction_point === undefined) {
    summary.reason = '表头缺少所属除尘系统或吸点位置';
    addWarning(warnings, `[${sheetName}] ${summary.reason}，已跳过`);
    return { rows: [], summary, mappedFields: [] };
  }

  const titleText = table
    .slice(0, headerRow)
    .map((row) => row.join(' '))
    .join(' ');
  const region = extractPipeRegion(`${titleText} ${fileName ?? ''}`);
  const defaultFactory = '炼铁';
  const defaultBranch = region || '原料';

  let lastContentRow = headerRow;
  for (let index = table.length - 1; index > headerRow; index -= 1) {
    if ((table[index] ?? []).some((cell) => String(cell ?? '').trim())) {
      lastContentRow = index;
      break;
    }
  }

  const rows: ParsedRow[] = [];
  let currentSystem = '';

  for (let rowIndex = headerRow + 1; rowIndex <= lastContentRow; rowIndex += 1) {
    const row = table[rowIndex] ?? [];
    if (row.every((cell) => !String(cell ?? '').trim())) {
      summary.skipped += 1;
      addWarning(warnings, `[${sheetName}] 第 ${rowIndex + 1} 行空行，已跳过`);
      continue;
    }
    if (isFilterRow(row)) {
      summary.skipped += 1;
      addWarning(warnings, `[${sheetName}] 第 ${rowIndex + 1} 行筛选/汇总行，已跳过`);
      continue;
    }

    const systemName = cleanPipeText(row[columns.system_name]);
    if (systemName) currentSystem = systemName;
    const suctionPoint = cleanPipeText(row[columns.suction_point]);
    if (!currentSystem || !suctionPoint) {
      summary.skipped += 1;
      addWarning(
        warnings,
        `[${sheetName}] 第 ${rowIndex + 1} 行缺少所属除尘系统或吸点位置，已跳过`,
      );
      continue;
    }

    const diameterRaw = normalizePipeDiameterRaw(row[columns.pipe_diameter_raw ?? -1]);
    const diameterMm = parsePipeDiameter(diameterRaw);
    const valveRaw = cleanPipeText(row[columns.has_control_valve_raw ?? -1]);
    const valve = normalizePipeBoolean(valveRaw);
    const holeRaw = cleanPipeText(row[columns.has_flow_detection_hole_raw ?? -1]);
    const hole = normalizePipeBoolean(holeRaw);

    const fields: Partial<Record<PipeField, string>> = {
      system_name: currentSystem,
      suction_point: suctionPoint,
      pipe_diameter_raw: diameterRaw ?? undefined,
      has_control_valve_raw: valveRaw ?? undefined,
      has_flow_detection_hole_raw: holeRaw ?? undefined,
      factory_department:
        cleanPipeText(row[columns.factory_department ?? -1]) ?? defaultFactory,
      branch_plant:
        cleanPipeText(row[columns.branch_plant ?? -1]) ?? defaultBranch,
      source_scope: '除尘管道',
      source_sheet: sheetName,
      equip_status: cleanPipeText(row[columns.equip_status ?? -1]) ?? '在用',
    };
    const optionalFields: PipeField[] = [
      'device_no',
      'main_system_code',
      'related_collector_name',
      'remark',
    ];
    for (const field of optionalFields) {
      const column = columns[field];
      if (column !== undefined) {
        const value = cleanPipeText(row[column]);
        if (value) fields[field] = value;
      }
    }

    rows.push({
      sheetName,
      line: rowIndex + 1,
      fields,
      pipeDiameterMm: diameterMm,
      hasControlValve: valve,
      hasFlowDetectionHole: hole,
      key: pipeKey({
        factory_department: fields.factory_department,
        branch_plant: fields.branch_plant,
        system_name: fields.system_name,
        suction_point: fields.suction_point,
        pipe_diameter_raw: fields.pipe_diameter_raw,
      }),
    });
  }

  if (rows.length === 0) {
    summary.reason = '无有效吸点数据行';
    addWarning(warnings, `[${sheetName}] ${summary.reason}，已跳过`);
  }
  return { rows, summary, mappedFields: summary.mappedFields };
}

async function persistRows(
  rows: ParsedRow[],
  warnings: string[],
  duplicateReasons: string[],
): Promise<{
  created: number;
  updated: number;
  duplicate: number;
  sheetCounts: Map<string, { created: number; updated: number; skipped: number; duplicate: number }>;
}> {
  const existing = await selectRows<DustPipe>('ledger_dust_pipe');
  const byKey = new Map<string, DustPipe>();
  for (const row of Array.isArray(existing) ? existing : []) {
    byKey.set(pipeKey(row), row);
  }

  const seenKeys = new Set<string>();
  let created = 0;
  let updated = 0;
  let duplicate = 0;
  const sheetCounts = new Map<
    string,
    { created: number; updated: number; skipped: number; duplicate: number }
  >();
  const now = new Date().toISOString();

  for (const row of rows) {
    const counts = sheetCounts.get(row.sheetName) ?? {
      created: 0,
      updated: 0,
      skipped: 0,
      duplicate: 0,
    };
    if (seenKeys.has(row.key)) {
      duplicate += 1;
      counts.duplicate += 1;
      const reason = `${row.sheetName}: ${row.fields.system_name ?? ''}/${row.fields.suction_point ?? ''}/${row.fields.pipe_diameter_raw ?? ''}`;
      duplicateReasons.push(reason);
      addWarning(warnings, `[${row.sheetName}] 第 ${row.line} 行重复：${reason}`);
      sheetCounts.set(row.sheetName, counts);
      continue;
    }
    seenKeys.add(row.key);

    const previous = byKey.get(row.key);
    const values: RowValues = {
      device_no: row.fields.device_no ?? previous?.device_no ?? null,
      main_system_code: row.fields.main_system_code ?? previous?.main_system_code ?? null,
      source_scope: '除尘管道',
      source_sheet: row.sheetName,
      factory_department: row.fields.factory_department ?? '炼铁',
      branch_plant: row.fields.branch_plant ?? '原料',
      system_name: row.fields.system_name ?? '',
      suction_point: row.fields.suction_point ?? '',
      pipe_diameter_mm: row.pipeDiameterMm,
      pipe_diameter_raw: row.fields.pipe_diameter_raw ?? null,
      has_control_valve: row.hasControlValve,
      has_control_valve_raw: row.fields.has_control_valve_raw ?? null,
      has_flow_detection_hole: row.hasFlowDetectionHole,
      has_flow_detection_hole_raw: row.fields.has_flow_detection_hole_raw ?? null,
      equip_status: row.fields.equip_status ?? '在用',
      related_collector_name: row.fields.related_collector_name ?? null,
      remark: row.fields.remark ?? null,
      updated_at: now,
    };

    if (previous) {
      await updateRowById('ledger_dust_pipe', previous.id, values);
      updated += 1;
      counts.updated += 1;
      byKey.set(row.key, { ...previous, ...values } as DustPipe);
    } else {
      const id = await insertRowReturningId('ledger_dust_pipe', {
        ...values,
        created_at: now,
      });
      if (id === null) {
        warnings.push(`[${row.sheetName}] 第 ${row.line} 行写入失败`);
        counts.skipped += 1;
        sheetCounts.set(row.sheetName, counts);
        continue;
      }
      created += 1;
      counts.created += 1;
      byKey.set(row.key, { ...values, id, created_at: now, updated_at: now } as DustPipe);
    }
    sheetCounts.set(row.sheetName, counts);
  }

  return { created, updated, duplicate, sheetCounts };
}

async function importSheets(
  sheets: Array<{ sheetName: string; rows: string[][] }>,
  fileName?: string,
): Promise<DustPipeImportSummary> {
  const warnings: string[] = [];
  const duplicateReasons: string[] = [];
  const parsedSheets = sheets.map((sheet) => {
    const result = parseSheet(sheet.rows, sheet.sheetName, fileName, warnings);
    return { ...result, sheetName: sheet.sheetName };
  });

  const rows = parsedSheets.flatMap((sheet) => sheet.rows);
  if (rows.length === 0) {
    const detail = warnings.length > 0 ? `：${warnings.slice(0, 5).join('；')}` : '';
    throw new Error(`未识别到可导入的除尘管道数据${detail}`);
  }

  const result = await persistRows(rows, warnings, duplicateReasons);
  const sheetsSummary = parsedSheets.map((sheet) => {
    const counts = result.sheetCounts.get(sheet.sheetName) ?? {
      created: 0,
      updated: 0,
      skipped: 0,
      duplicate: 0,
    };
    return {
      ...sheet.summary,
      created: counts.created,
      updated: counts.updated,
      skipped: sheet.summary.skipped + counts.skipped,
      duplicate: counts.duplicate,
    };
  });

  const skippedRows = sheetsSummary.reduce((sum, sheet) => sum + sheet.skipped, 0);
  const duplicateRows = sheetsSummary.reduce((sum, sheet) => sum + sheet.duplicate, 0);
  return {
    ok: true,
    sheetsProcessed: sheets.length,
    headerRows: sheetsSummary.map((sheet) => ({
      sheetName: sheet.sheetName,
      row: sheet.headerRow,
    })),
    mappedFields: [...new Set(parsedSheets.flatMap((sheet) => sheet.mappedFields))],
    created: result.created,
    updated: result.updated,
    skippedRows,
    duplicateRows,
    skipReasons: [
      ...new Set(sheetsSummary.map((sheet) => sheet.reason).filter(Boolean) as string[]),
      ...(warnings.some((warning) => warning.includes('空行')) ? ['空行'] : []),
      ...(warnings.some((warning) => warning.includes('缺少所属除尘系统或吸点位置'))
        ? ['缺少所属除尘系统或吸点位置']
        : []),
      ...(warnings.some((warning) => warning.includes('筛选/汇总行')) ? ['筛选/汇总行'] : []),
    ],
    duplicateReasons: [...new Set(duplicateReasons)],
    sheets: sheetsSummary,
    warnings,
  };
}

export async function importPipeTables(
  tables: Array<{ sheetName: string; rows: unknown[][] }>,
  options: { fileName?: string } = {},
): Promise<DustPipeImportSummary> {
  const normalized = tables.map((table) => ({
    sheetName: table.sheetName || 'Sheet1',
    rows: table.rows.map((row) =>
      Array.isArray(row) ? row.map((cell) => cellText(cell)) : [],
    ),
  }));
  return importSheets(normalized, options.fileName);
}

export async function importPipeWorkbook(
  data: ArrayBuffer | Uint8Array,
  options: { fileName?: string } = {},
): Promise<DustPipeImportSummary> {
  const sheets = await readWorkbookSheets(data);
  return importSheets(sheets, options.fileName);
}
