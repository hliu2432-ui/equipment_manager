import type {
  SparePart,
  SparePartsImportSummary,
  SpareImportSheetSummary,
} from './sparePartsTypes';
import {
  computeSpareBalance,
  spareStockStatus,
  toQuantity,
} from './sparePartsTypes';
import { recordSpareChanges } from './sparePartsService';
import {
  insertRowReturningId,
  selectRows,
  updateRowById,
} from './serverDb';

type SpareField =
  | 'warehouse_code'
  | 'warehouse_location'
  | 'category'
  | 'part_no'
  | 'part_name'
  | 'spec'
  | 'unit'
  | 'opening_qty'
  | 'inbound_qty'
  | 'outbound_qty'
  | 'balance_qty'
  | 'safety_stock'
  | 'stock_status'
  | 'install_location'
  | 'operator'
  | 'inbound_time'
  | 'outbound_time'
  | 'related_device'
  | 'remark'
  | 'image_flag';

type ParsedRow = {
  sheetName: string;
  line: number;
  fields: Partial<Record<SpareField, string>>;
};

type ParsedSheet = {
  sheetName: string;
  headerRow: number | null;
  mappedFields: SpareField[];
  rows: ParsedRow[];
  parsedRows: number;
  skippedRows: number;
  reason: string | null;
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

function compactHeader(value: string): string {
  return value
    .toLowerCase()
    .replace(/[\s_\-—–/\\|:：,，.。()（）\[\]【】]+/g, '');
}

function headerScore(row: string[]): number {
  const text = row.join(' ').toLowerCase();
  const patterns: Array<[RegExp, number]> = [
    [/物料名称|备件名称|设备名称|名称/, 6],
    [/物料编号|备件编码|编码|编号/, 5],
    [/物料位置|仓库位置|库位/, 5],
    [/货位编码|货位/, 4],
    [/期初数量|期初库|期初库存|期初/, 4],
    [/本期收入|入库数|入库/, 4],
    [/本期发出|出库数|出库/, 4],
    [/期末库存|当前结存|当前结|结存/, 4],
    [/安全库|安全库存/, 3],
    [/规格型号|规格|型号/, 2],
    [/库存状态|库存/, 2],
    [/类别|分类/, 2],
    [/安装位置|使用位置/, 3],
  ];
  return patterns.reduce(
    (score, [pattern, weight]) => score + (pattern.test(text) ? weight : 0),
    0,
  );
}

function findHeaderRow(table: string[][]): number | null {
  let best = -1;
  let bestScore = 0;
  for (let index = 0; index < Math.min(table.length, HEADER_SCAN_ROWS); index += 1) {
    const row = table[index] ?? [];
    const text = row.join(' ').toLowerCase();
    const hasName = /物料名称|备件名称|设备名称|名称/.test(text);
    const hasQuantity = /期初|库存|期末库存|结存/.test(text);
    if (!hasName || !hasQuantity) continue;
    const score = headerScore(row);
    if (score > bestScore) {
      bestScore = score;
      best = index;
    }
  }
  return best >= 0 ? best : null;
}

function mapHeader(header: string): SpareField | null {
  const compact = compactHeader(header);
  if (!compact) return null;

  if (/货位编码|货位/.test(compact)) return 'warehouse_code';
  if (/物料位置|仓库位置|库位/.test(compact)) return 'warehouse_location';
  if (/类别|分类/.test(compact)) return 'category';
  if (/物料编号|备件编码|编码|编号/.test(compact)) return 'part_no';
  if (/物料名称|备件名称|设备名称|名称/.test(compact)) return 'part_name';
  if (/规格型号|规格|型号/.test(compact)) return 'spec';
  if (/单位/.test(compact)) return 'unit';
  if (/期初数量|期初库|期初库存|期初/.test(compact)) return 'opening_qty';
  if (/入库时间/.test(compact)) return 'inbound_time';
  if (/出库时间/.test(compact)) return 'outbound_time';
  if (/本期收入|入库数|入库/.test(compact)) return 'inbound_qty';
  if (/本期发出|出库数|出库/.test(compact)) return 'outbound_qty';
  if (/期末库存|当前结存|当前结|结存/.test(compact)) return 'balance_qty';
  if (/安全库|安全库存/.test(compact)) return 'safety_stock';
  if (/库存状态|状态/.test(compact)) return 'stock_status';
  if (/安装位置|使用位置/.test(compact)) return 'install_location';
  if (/领用人/.test(compact)) return 'operator';
  if (/关联设备|相关设备/.test(compact)) return 'related_device';
  if (/备注|remark/.test(compact)) return 'remark';
  if (/图片|铭牌|实物图/.test(compact)) return 'image_flag';
  return null;
}

function isSpareSheet(table: string[][], sheetName: string): boolean {
  const name = sheetName.toLowerCase();
  if (/备件|库存|大库|原烧|经三纬三|物料/.test(name)) return true;
  return findHeaderRow(table) !== null;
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

function parseImageFlag(value: string | undefined, fallback: string | null): string | null {
  if (value === undefined) return fallback;
  const text = value.trim();
  if (!text || isSkippedCell(text)) return fallback;
  if (/^data:image\//i.test(text) || /^<img\b/i.test(text)) return '有';
  const url = /https?:\/\/[^\s]+/i.exec(text);
  if (url) return url[0].slice(0, 1000);
  return '有';
}

function parseSheet(
  table: string[][],
  sheetName: string,
  warnings: string[],
): ParsedSheet {
  const parsed: ParsedSheet = {
    sheetName,
    headerRow: null,
    mappedFields: [],
    rows: [],
    parsedRows: 0,
    skippedRows: 0,
    reason: null,
  };

  if (!isSpareSheet(table, sheetName)) {
    parsed.reason = '非备件库存 Sheet';
    addWarning(warnings, `[${sheetName}] ${parsed.reason}，已跳过`);
    return parsed;
  }

  const headerRow = findHeaderRow(table);
  if (headerRow === null) {
    parsed.reason = '前10行未识别到同时含名称和库存列的表头';
    addWarning(warnings, `[${sheetName}] ${parsed.reason}，已跳过`);
    return parsed;
  }

  const header = table[headerRow] ?? [];
  const columns: Partial<Record<SpareField, number>> = {};
  header.forEach((cell, columnIndex) => {
    const field = mapHeader(cell);
    if (field && columns[field] === undefined) columns[field] = columnIndex;
  });
  parsed.headerRow = headerRow + 1;
  parsed.mappedFields = Object.keys(columns) as SpareField[];

  if (columns.part_name === undefined) {
    parsed.reason = '表头缺少物料名称/备件名称列';
    addWarning(warnings, `[${sheetName}] ${parsed.reason}，已跳过`);
    return parsed;
  }

  for (let rowIndex = headerRow + 1; rowIndex < table.length; rowIndex += 1) {
    const row = table[rowIndex] ?? [];
    if (row.every((cell) => !String(cell ?? '').trim())) continue;
    parsed.parsedRows += 1;
    const line = rowIndex + 1;
    if (isFilterRow(row)) {
      parsed.skippedRows += 1;
      addWarning(warnings, `[${sheetName}] 第 ${line} 行筛选/汇总行，已跳过`);
      continue;
    }

    const fields: Partial<Record<SpareField, string>> = {};
    for (const [field, columnIndex] of Object.entries(columns) as Array<
      [SpareField, number]
    >) {
      const value = cleanText(row[columnIndex]);
      if (value) fields[field] = value;
    }
    if (!fields.part_name) {
      parsed.skippedRows += 1;
      addWarning(warnings, `[${sheetName}] 第 ${line} 行无物料名称，已跳过`);
      continue;
    }
    parsed.rows.push({ sheetName, line, fields });
  }

  if (parsed.rows.length === 0) {
    parsed.reason = parsed.skippedRows > 0 ? '无有效物料名称数据行' : '无有效数据行';
    addWarning(warnings, `[${sheetName}] ${parsed.reason}，已跳过`);
  }
  return parsed;
}

function partKey(
  warehouseLocation: string,
  partName: string,
  spec: string | undefined,
): string {
  return `${warehouseLocation.trim().toLowerCase()}|${partName.trim().toLowerCase()}|${(spec ?? '').trim().toLowerCase()}`;
}

function numericField(value: string | undefined, fallback: number): number {
  if (value === undefined) return fallback;
  return toQuantity(value);
}

async function persistRows(
  rows: ParsedRow[],
  warnings: string[],
): Promise<{
  successRows: number;
  created: number;
  updated: number;
  historyCreated: number;
}> {
  const existing = await selectRows<SparePart>('spare_parts');
  const byKey = new Map<string, SparePart>();
  for (const part of existing) {
    byKey.set(partKey(part.warehouse_location ?? '', part.part_name, part.spec ?? ''), part);
  }

  let successRows = 0;
  let created = 0;
  let updated = 0;
  let historyCreated = 0;
  const now = new Date().toISOString();

  for (const row of rows) {
    const fields = row.fields;
    if (!fields.part_name) continue;
    const warehouseLocation = fields.warehouse_location ?? '';
    const key = partKey(warehouseLocation, fields.part_name, fields.spec);
    const previous = byKey.get(key) ?? null;

    const opening = numericField(fields.opening_qty, toQuantity(previous?.opening_qty));
    const inbound = numericField(fields.inbound_qty, toQuantity(previous?.inbound_qty));
    const outbound = numericField(fields.outbound_qty, toQuantity(previous?.outbound_qty));
    const safety = numericField(fields.safety_stock, toQuantity(previous?.safety_stock));
    const balance = computeSpareBalance({
      opening_qty: opening,
      inbound_qty: inbound,
      outbound_qty: outbound,
    });
    const stockStatus = spareStockStatus(balance, safety);

    const partData = {
      warehouse_code: fields.warehouse_code ?? previous?.warehouse_code ?? null,
      warehouse_location: warehouseLocation || previous?.warehouse_location || null,
      category: fields.category ?? previous?.category ?? null,
      part_no: fields.part_no ?? previous?.part_no ?? '',
      part_name: fields.part_name,
      spec: fields.spec ?? previous?.spec ?? null,
      unit: fields.unit ?? previous?.unit ?? null,
      opening_qty: opening,
      inbound_qty: inbound,
      outbound_qty: outbound,
      balance_qty: balance,
      safety_stock: safety,
      stock_status: stockStatus,
      install_location: fields.install_location ?? previous?.install_location ?? null,
      operator: fields.operator ?? previous?.operator ?? null,
      inbound_time: fields.inbound_time ?? previous?.inbound_time ?? null,
      outbound_time: fields.outbound_time ?? previous?.outbound_time ?? null,
      related_device: fields.related_device ?? previous?.related_device ?? null,
      remark: fields.remark ?? previous?.remark ?? null,
      image_flag: parseImageFlag(fields.image_flag, previous?.image_flag ?? null),
      updated_at: now,
    };

    let part: SparePart;
    if (previous) {
      await updateRowById('spare_parts', previous.id, partData);
      part = { ...previous, ...partData } as SparePart;
      updated += 1;
    } else {
      const id = await insertRowReturningId('spare_parts', {
        ...partData,
        created_at: now,
      });
      if (id === null) {
        addWarning(warnings, `[${row.sheetName}] 第 ${row.line} 行备件写入失败`);
        continue;
      }
      part = { ...partData, id, created_at: now, updated_at: now } as SparePart;
      byKey.set(key, part);
      created += 1;
    }

    historyCreated += await recordSpareChanges(part, previous, {
      operator: fields.operator ?? null,
      relatedDevice: fields.related_device ?? null,
      changeDate: now.slice(0, 10),
    });
    successRows += 1;
  }

  return { successRows, created, updated, historyCreated };
}

async function importSheets(
  sheets: Array<{ sheetName: string; rows: string[][] }>,
): Promise<SparePartsImportSummary> {
  const warnings: string[] = [];
  const rows: ParsedRow[] = [];
  const sheetSummaries: SpareImportSheetSummary[] = [];
  let parsedTotal = 0;
  let headerRow: number | null = null;
  const mappedSet = new Set<string>();

  for (const sheet of sheets) {
    const parsed = parseSheet(sheet.rows, sheet.sheetName, warnings);
    rows.push(...parsed.rows);
    parsedTotal += parsed.parsedRows;
    if (headerRow === null && parsed.headerRow !== null) headerRow = parsed.headerRow;
    for (const field of parsed.mappedFields) mappedSet.add(field);
    sheetSummaries.push({
      sheetName: parsed.sheetName,
      headerRow: parsed.headerRow,
      mappedFields: parsed.mappedFields,
      reason: parsed.reason,
    });
  }

  if (rows.length === 0) {
    const detail = warnings.length > 0 ? `：${warnings.slice(0, 5).join('；')}` : '';
    throw new Error(`未识别到可导入的备件库存数据${detail}`);
  }

  const result = await persistRows(rows, warnings);
  const skipReasons = [
    ...new Set([
      ...sheetSummaries.map((sheet) => sheet.reason).filter(Boolean) as string[],
      ...(warnings.some((warning) => warning.includes('无物料名称'))
        ? ['部分数据行无物料名称']
        : []),
      ...(warnings.some((warning) => warning.includes('筛选/汇总行'))
        ? ['部分数据行为筛选/汇总行']
        : []),
    ]),
  ];

  return {
    ok: true,
    sheetsProcessed: sheets.length,
    parsedRows: parsedTotal,
    successRows: result.successRows,
    skippedRows: parsedTotal - result.successRows,
    created: result.created,
    updated: result.updated,
    historyCreated: result.historyCreated,
    headerRow,
    mappedFields: [...mappedSet],
    skipReasons,
    sheets: sheetSummaries,
    warnings,
  };
}

export async function importSpareTables(
  tables: Array<{ sheetName: string; rows: unknown[][] }>,
): Promise<SparePartsImportSummary> {
  const normalized = tables.map((table) => ({
    sheetName: table.sheetName || 'Sheet1',
    rows: table.rows.map((row) =>
      Array.isArray(row) ? row.map((cell) => cellText(cell)) : [],
    ),
  }));
  return importSheets(normalized);
}

export async function importSpareWorkbook(
  data: ArrayBuffer | Uint8Array,
): Promise<SparePartsImportSummary> {
  const sheets = await readWorkbookSheets(data);
  return importSheets(sheets);
}
