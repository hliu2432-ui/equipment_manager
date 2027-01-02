import type {
  DustCollector,
  DustCollectorImportSheetSummary,
  DustCollectorImportSummary,
} from './dustCollectorTypes';
import {
  cleanCollectorText,
  collectorAgeOverTenYears,
  normalizeCollectorField,
  toCollectorNumber,
} from './dustCollectorTypes';
import {
  insertRowReturningId,
  selectRows,
  updateRowById,
  type RowValues,
} from './serverDb';

type CollectorField = Exclude<keyof DustCollector, 'id' | 'created_at' | 'updated_at'>;

type ParsedRow = {
  sheetName: string;
  line: number;
  fields: Partial<Record<CollectorField, unknown>>;
  mappedFields: Set<CollectorField>;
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

function mapHeader(header: string): CollectorField | null {
  const compact = compactHeader(header);
  if (!compact) return null;

  if (/^设备编号$|^设备编码$|^编码$|^编号$/.test(compact)) return 'device_no';
  if (/主系统编码|主系统代码/.test(compact)) return 'main_system_code';
  if (/所属厂部|厂部/.test(compact)) return 'factory_department';
  if (/所属分厂|分厂/.test(compact)) return 'branch_plant';
  if (/除尘器名称|设备名称/.test(compact)) return 'device_name';
  if (/除尘器类型|设备类型/.test(compact)) return 'device_type';
  if (/对应无组织点位|无组织点位/.test(compact)) return 'unorganized_point';
  if (/投运日期/.test(compact)) return 'commission_date';
  if (/设备状态/.test(compact)) return 'equip_status';
  if (/过滤面积/.test(compact)) return 'filter_area_m2';
  if (/过滤风速/.test(compact)) return 'filter_wind_speed';
  if (/设计风量|风量/.test(compact)) return 'design_air_volume_m3h';
  if (/全压/.test(compact)) return 'total_pressure';
  if (/清灰方式/.test(compact)) return 'cleaning_mode';
  if (/除尘器型号/.test(compact)) return 'collector_model';
  if (/袋室数/.test(compact)) return 'bag_room_count';
  if (/料仓数量|料仓数/.test(compact)) return 'hopper_count';
  if (/滤袋总数|滤袋装机量|布袋装机量|滤袋数量/.test(compact)) return 'filter_count';
  if (/布袋材质|滤料材质/.test(compact)) return 'filter_material';
  if (/布袋尺寸|滤料规格/.test(compact)) return 'filter_spec';
  if (/袋笼尺寸/.test(compact)) return 'cage_spec';
  if (/花板尺寸/.test(compact)) return 'tube_sheet_size';
  if (/花板孔径/.test(compact)) return 'tube_sheet_hole_diameter';
  if (/袋笼材料/.test(compact)) return 'cage_material';
  if (/最近一次供货厂家/.test(compact)) return 'latest_supplier';
  if (/脉冲阀型号/.test(compact)) return 'pulse_valve_model';
  if (/脉冲阀品牌/.test(compact)) return 'pulse_valve_brand';
  if (/脉冲阀数量/.test(compact)) return 'pulse_valve_count';
  if (/是否有脉冲控制仪|脉冲控制仪/.test(compact)) return 'has_pulse_controller';
  if (/风门执行器是否调节型|风门执行器调节/.test(compact)) return 'damper_actuator_modulating';
  if (/风门执行器型号规格|风门执行器型号/.test(compact)) return 'damper_actuator_model';
  if (/风机型号/.test(compact)) return 'fan_model';
  if (/风机轴承型号/.test(compact)) return 'fan_bearing_model';
  if (/风机轴承库存数量/.test(compact)) return 'fan_bearing_stock_qty';
  if (/风机轴承库存位置/.test(compact)) return 'fan_bearing_stock_location';
  if (/润滑形式/.test(compact)) return 'fan_lubrication_type';
  if (/^转速$/.test(compact)) return 'fan_rotation_speed';
  if (/电机型号规格|电机型号/.test(compact)) return 'motor_model';
  if (/电机铭牌/.test(compact)) return 'motor_nameplate';
  if (/功率kw|电机功率/.test(compact)) return 'motor_power_kw';
  if (/电机电压|电压/.test(compact)) return 'motor_voltage_v';
  if (/电机电流|电流/.test(compact)) return 'motor_current_a';
  if (/电机轴承型号/.test(compact)) return 'motor_bearing_model';
  if (/电机轴承库存数量/.test(compact)) return 'motor_bearing_stock_qty';
  if (/电机轴承库存位置/.test(compact)) return 'motor_bearing_stock_location';
  if (/启动方式/.test(compact)) return 'motor_start_mode';
  if (/进线方式/.test(compact)) return 'motor_wiring_mode';
  if (/冷却方式/.test(compact)) return 'motor_cooling_mode';
  if (/润滑方式/.test(compact)) return 'motor_lubrication_mode';
  if (/高压电机有无备件/.test(compact)) return 'high_voltage_motor_spare';
  if (/高压电机备件存放位置/.test(compact)) return 'high_voltage_spare_location';
  if (/plc型号/.test(compact)) return 'plc_model';
  if (/与中控是通讯还是硬线|中控通讯/.test(compact)) return 'central_control_mode';
  if (/变频器厂家/.test(compact)) return 'vfd_manufacturer';
  if (/变频器型号规格|变频器型号/.test(compact)) return 'vfd_model';
  if (/软启动器厂家/.test(compact)) return 'soft_starter_manufacturer';
  if (/软启动器型号规格|软启动器型号/.test(compact)) return 'soft_starter_model';
  if (/输灰方式/.test(compact)) return 'ash_conveying_mode';
  if (/是否外排/.test(compact)) return 'is_external_discharge';
  if (/排放口烟气温度/.test(compact)) return 'flue_gas_temp';
  if (/废气污染排放因子/.test(compact)) return 'emission_factor';
  if (/供应商/.test(compact)) return 'supplier';
  if (/备注/.test(compact)) return 'remark';
  return null;
}

function sourceScopeForSheet(sheetName: string): {
  scope: '集中' | '单体' | '原烧明细' | null;
  label: string | null;
} {
  if (/集中除尘/.test(sheetName)) return { scope: '集中', label: '集中' };
  if (/单体除尘/.test(sheetName)) return { scope: '单体', label: '单体' };
  if (/原烧/.test(sheetName)) return { scope: '原烧明细', label: '原烧' };
  return { scope: null, label: null };
}

function headerScore(row: string[]): number {
  let score = 0;
  if (row.some((cell) => /设备名称|除尘器名称/.test(cell))) score += 10;
  const mapped = row.map((cell) => mapHeader(cell)).filter(Boolean).length;
  return score + mapped;
}

function findHeaderRow(table: string[][]): number | null {
  let best: number | null = null;
  let bestScore = 0;
  for (let index = 0; index < Math.min(table.length, HEADER_SCAN_ROWS); index += 1) {
    const row = table[index] ?? [];
    const hasName = row.some((cell) => /设备名称|除尘器名称/.test(cell));
    if (!hasName) continue;
    const score = headerScore(row);
    if (score > bestScore) {
      bestScore = score;
      best = index;
    }
  }
  return best;
}

function normalizeDeviceType(value: unknown): string | null {
  const text = cleanCollectorText(value);
  if (!text) return null;
  if (/布袋/.test(text)) return '布袋';
  if (/滤筒/.test(text)) return '滤筒';
  return text;
}

function normalizeCommissionDate(value: unknown): string | null {
  const text = cellText(value).trim();
  if (!text || /^(无|待确认技术参数|\/)$/.test(text)) return null;
  const match = /^(\d{4})\s*[./\-年]\s*(\d{1,2})/.exec(text);
  if (match) {
    const month = Number(match[2]);
    if (month >= 1 && month <= 12) {
      return `${match[1]}-${String(month).padStart(2, '0')}`;
    }
  }
  const compact = /^(\d{4})(\d{2})$/.exec(text);
  if (compact) return `${compact[1]}-${compact[2]}`;
  return null;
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

function parseSheet(
  table: string[][],
  sheetName: string,
  warnings: string[],
): {
  parsedRows: ParsedRow[];
  summary: DustCollectorImportSheetSummary;
  mappedFields: CollectorField[];
} {
  const source = sourceScopeForSheet(sheetName);
  const summary: DustCollectorImportSheetSummary = {
    sheetName,
    sourceScope: source.scope,
    headerRow: null,
    mappedFields: [],
    created: 0,
    updated: 0,
    skipped: 0,
    reason: null,
  };

  if (!source.scope) {
    summary.reason = 'Sheet 名未识别来源';
    addWarning(warnings, `[${sheetName}] ${summary.reason}，已跳过`);
    return { parsedRows: [], summary, mappedFields: [] };
  }

  const headerRow = findHeaderRow(table);
  if (headerRow === null) {
    summary.reason = '前10行未识别到设备名称/除尘器名称表头';
    addWarning(warnings, `[${sheetName}] ${summary.reason}，已跳过`);
    return { parsedRows: [], summary, mappedFields: [] };
  }
  summary.headerRow = headerRow + 1;

  const header = table[headerRow] ?? [];
  const columns: Partial<Record<CollectorField, number>> = {};
  header.forEach((cell, index) => {
    const field = mapHeader(cell);
    if (field && columns[field] === undefined) columns[field] = index;
  });
  summary.mappedFields = Object.keys(columns);
  if (columns.device_name === undefined) {
    summary.reason = '表头缺少设备名称/除尘器名称';
    addWarning(warnings, `[${sheetName}] ${summary.reason}，已跳过`);
    return { parsedRows: [], summary, mappedFields: [] };
  }

  const parsedRows: ParsedRow[] = [];
  for (let rowIndex = headerRow + 1; rowIndex < table.length; rowIndex += 1) {
    const row = table[rowIndex] ?? [];
    if (row.every((cell) => !String(cell ?? '').trim())) {
      continue;
    }
    if (isFilterRow(row)) {
      summary.skipped += 1;
      addWarning(warnings, `[${sheetName}] 第 ${rowIndex + 1} 行筛选/汇总行，已跳过`);
      continue;
    }
    const deviceName = cleanCollectorText(row[columns.device_name]);
    if (!deviceName) {
      summary.skipped += 1;
      addWarning(warnings, `[${sheetName}] 第 ${rowIndex + 1} 行无设备名称，已跳过`);
      continue;
    }

    const fields: Partial<Record<CollectorField, unknown>> = {};
    const mappedFields = new Set<CollectorField>(Object.keys(columns) as CollectorField[]);

    for (const [field, columnIndex] of Object.entries(columns) as Array<
      [CollectorField, number]
    >) {
      const raw = cellText(row[columnIndex]);
      if (field === 'device_type') {
        fields[field] = normalizeDeviceType(raw);
      } else if (field === 'commission_date') {
        fields[field] = normalizeCommissionDate(raw);
      } else if (field === 'filter_wind_speed') {
        const numeric = toCollectorNumber(raw);
        const definition = raw.trim().startsWith('=') || raw.trim() === '';
        fields[field] = definition ? null : numeric;
      } else {
        fields[field] = normalizeCollectorField(field, raw);
      }
    }

    fields.device_name = deviceName;
    fields.source_scope = source.scope;
    fields.source_sheet = sheetName;
    if (!fields.equip_status) fields.equip_status = '在用';

    if (source.scope === '原烧明细') {
      if (!fields.factory_department) fields.factory_department = '炼铁';
      if (!fields.branch_plant) fields.branch_plant = '原烧';
      mappedFields.add('factory_department');
      mappedFields.add('branch_plant');
    }

    const area = toCollectorNumber(fields.filter_area_m2);
    const design = toCollectorNumber(fields.design_air_volume_m3h);
    if (
      (fields.filter_wind_speed === null || fields.filter_wind_speed === undefined) &&
      area !== null &&
      design !== null &&
      area > 0
    ) {
      fields.filter_wind_speed = Number((design / area / 60).toFixed(4));
      mappedFields.add('filter_wind_speed');
    }

    parsedRows.push({
      sheetName,
      line: rowIndex + 1,
      fields,
      mappedFields,
    });
  }

  if (parsedRows.length === 0) {
    summary.reason = '无有效设备名称数据行';
    addWarning(warnings, `[${sheetName}] ${summary.reason}，已跳过`);
  }
  summary.skipped = Math.max(summary.skipped, 0);
  return { parsedRows, summary, mappedFields: summary.mappedFields as CollectorField[] };
}

function normalized(value: unknown): string {
  return String(value ?? '').trim().toLowerCase();
}

function compositeKey(fields: {
  source_scope?: unknown;
  factory_department?: unknown;
  branch_plant?: unknown;
  device_name?: unknown;
  device_type?: unknown;
}): string {
  return [
    normalized(fields.source_scope),
    normalized(fields.factory_department),
    normalized(fields.branch_plant),
    normalized(fields.device_name),
    normalized(fields.device_type),
  ].join('|');
}

async function persistRows(
  rows: ParsedRow[],
  warnings: string[],
): Promise<{
  created: number;
  updated: number;
  sheetCounts: Map<string, { created: number; updated: number }>;
}> {
  const existing = await selectRows<DustCollector>('ledger_dust_collector');
  const byDeviceNo = new Map<string, DustCollector>();
  const byComposite = new Map<string, DustCollector>();
  for (const collector of Array.isArray(existing) ? existing : []) {
    if (collector.device_no) byDeviceNo.set(normalized(collector.device_no), collector);
    byComposite.set(compositeKey(collector), collector);
  }

  let created = 0;
  let updated = 0;
  const sheetCounts = new Map<string, { created: number; updated: number }>();
  const now = new Date().toISOString();

  for (const row of rows) {
    const fields = row.fields;
    const deviceName = cleanCollectorText(fields.device_name) ?? '';
    if (!deviceName) continue;
    const deviceNo = cleanCollectorText(fields.device_no);
    const previous = deviceNo
      ? byDeviceNo.get(normalized(deviceNo))
      : byComposite.get(
          compositeKey({
            source_scope: fields.source_scope,
            factory_department: fields.factory_department,
            branch_plant: fields.branch_plant,
            device_name: deviceName,
            device_type: fields.device_type,
          }),
        );

    if (previous) {
      const updateValues: RowValues = {};
      for (const field of row.mappedFields) {
        updateValues[field] = fields[field] ?? null;
      }
      updateValues.device_name = deviceName;
      updateValues.source_scope = fields.source_scope ?? null;
      updateValues.source_sheet = fields.source_sheet ?? null;
      updateValues.updated_at = now;
      await updateRowById('ledger_dust_collector', previous.id, updateValues);
      const merged = {
        ...previous,
        ...updateValues,
      } as DustCollector;
      if (merged.device_no) byDeviceNo.set(normalized(merged.device_no), merged);
      byComposite.set(compositeKey(merged), merged);
      updated += 1;
      const counts = sheetCounts.get(row.sheetName) ?? { created: 0, updated: 0 };
      counts.updated += 1;
      sheetCounts.set(row.sheetName, counts);
    } else {
      const values: RowValues = {
        device_no: deviceNo ?? null,
        main_system_code: null,
        source_scope: null,
        source_sheet: null,
        factory_department: null,
        branch_plant: null,
        device_name: deviceName,
        device_type: null,
        unorganized_point: null,
        commission_date: null,
        equip_status: '在用',
        filter_area_m2: null,
        filter_wind_speed: null,
        design_air_volume_m3h: null,
        total_pressure: null,
        cleaning_mode: null,
        collector_model: null,
        bag_room_count: null,
        hopper_count: null,
        filter_count: null,
        filter_material: null,
        filter_spec: null,
        cage_spec: null,
        tube_sheet_size: null,
        tube_sheet_hole_diameter: null,
        cage_material: null,
        latest_supplier: null,
        pulse_valve_model: null,
        pulse_valve_brand: null,
        pulse_valve_count: null,
        has_pulse_controller: null,
        damper_actuator_modulating: null,
        damper_actuator_model: null,
        fan_model: null,
        fan_bearing_model: null,
        fan_bearing_stock_qty: null,
        fan_bearing_stock_location: null,
        fan_lubrication_type: null,
        fan_rotation_speed: null,
        motor_model: null,
        motor_nameplate: null,
        motor_power_kw: null,
        motor_voltage_v: null,
        motor_current_a: null,
        motor_bearing_model: null,
        motor_bearing_stock_qty: null,
        motor_bearing_stock_location: null,
        motor_start_mode: null,
        motor_wiring_mode: null,
        motor_cooling_mode: null,
        motor_lubrication_mode: null,
        high_voltage_motor_spare: null,
        high_voltage_spare_location: null,
        plc_model: null,
        central_control_mode: null,
        vfd_manufacturer: null,
        vfd_model: null,
        soft_starter_manufacturer: null,
        soft_starter_model: null,
        ash_conveying_mode: null,
        is_external_discharge: null,
        flue_gas_temp: null,
        emission_factor: null,
        supplier: null,
        remark: null,
        created_at: now,
        updated_at: now,
      };
      for (const field of row.mappedFields) {
        values[field] = fields[field] ?? null;
      }
      values.device_name = deviceName;
      values.source_scope = fields.source_scope ?? null;
      values.source_sheet = fields.source_sheet ?? null;
      const id = await insertRowReturningId('ledger_dust_collector', values);
      if (id === null) {
        addWarning(warnings, `[${row.sheetName}] 第 ${row.line} 行写入失败`);
        continue;
      }
      const inserted = { ...values, id } as DustCollector;
      if (inserted.device_no) byDeviceNo.set(normalized(inserted.device_no), inserted);
      byComposite.set(compositeKey(inserted), inserted);
      created += 1;
      const counts = sheetCounts.get(row.sheetName) ?? { created: 0, updated: 0 };
      counts.created += 1;
      sheetCounts.set(row.sheetName, counts);
    }
  }

  return { created, updated, sheetCounts };
}

function summaryFrom(
  sheets: Array<{
    sheetName: string;
    parsedRows: ParsedRow[];
    summary: DustCollectorImportSheetSummary;
    mappedFields: CollectorField[];
  }>,
  result: {
    created: number;
    updated: number;
    sheetCounts: Map<string, { created: number; updated: number }>;
  },
  warnings: string[],
): DustCollectorImportSummary {
  const sheetSummaries = sheets.map((sheet) => {
    const counts = result.sheetCounts.get(sheet.sheetName) ?? { created: 0, updated: 0 };
    return {
      ...sheet.summary,
      created: counts.created,
      updated: counts.updated,
    };
  });
  const skippedRows = sheetSummaries.reduce((sum, sheet) => sum + sheet.skipped, 0);
  const skipReasons = [
    ...new Set(sheetSummaries.map((sheet) => sheet.reason).filter(Boolean) as string[]),
    ...(warnings.some((warning) => warning.includes('无设备名称'))
      ? ['部分数据行无设备名称']
      : []),
    ...(warnings.some((warning) => warning.includes('筛选/汇总行'))
      ? ['部分数据行为筛选/汇总行']
      : []),
  ];
  const mappedFields = [...new Set(sheets.flatMap((sheet) => sheet.mappedFields))];
  return {
    ok: true,
    sheetsProcessed: sheets.length,
    headerRows: sheets.map((sheet) => ({
      sheetName: sheet.sheetName,
      row: sheet.summary.headerRow,
    })),
    mappedFields,
    created: result.created,
    updated: result.updated,
    skippedRows,
    skipReasons,
    sheets: sheetSummaries,
    warnings,
  };
}

async function importSheets(
  sheets: Array<{ sheetName: string; rows: string[][] }>,
): Promise<DustCollectorImportSummary> {
  const warnings: string[] = [];
  const parsed: Array<{
    sheetName: string;
    parsedRows: ParsedRow[];
    summary: DustCollectorImportSheetSummary;
    mappedFields: CollectorField[];
  }> = [];

  for (const sheet of sheets) {
    const result = parseSheet(sheet.rows, sheet.sheetName, warnings);
    parsed.push({
      sheetName: sheet.sheetName,
      parsedRows: result.parsedRows,
      summary: result.summary,
      mappedFields: result.mappedFields,
    });
  }

  const rows = parsed.flatMap((sheet) => sheet.parsedRows);
  if (rows.length === 0) {
    const detail = warnings.length > 0 ? `：${warnings.slice(0, 5).join('；')}` : '';
    throw new Error(`未识别到可导入的除尘本体数据${detail}`);
  }

  const result = await persistRows(rows, warnings);
  return summaryFrom(parsed, result, warnings);
}

export async function importCollectorTables(
  tables: Array<{ sheetName: string; rows: unknown[][] }>,
): Promise<DustCollectorImportSummary> {
  const normalized = tables.map((table) => ({
    sheetName: table.sheetName || 'Sheet1',
    rows: table.rows.map((row) =>
      Array.isArray(row) ? row.map((cell) => cellText(cell)) : [],
    ),
  }));
  return importSheets(normalized);
}

export async function importCollectorWorkbook(
  data: ArrayBuffer | Uint8Array,
): Promise<DustCollectorImportSummary> {
  const sheets = await readWorkbookSheets(data);
  return importSheets(sheets);
}

export function collectorFieldIsEmpty(value: unknown): boolean {
  return value === null || value === undefined || String(value).trim() === '';
}

export function collectorOldAge(value: unknown): boolean {
  return collectorAgeOverTenYears(cleanCollectorText(value));
}
