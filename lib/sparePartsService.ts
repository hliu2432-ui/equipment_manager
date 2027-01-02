import type { SparePart, SparePartHistory } from './sparePartsTypes';
import { toQuantity } from './sparePartsTypes';
import { getServerRdb } from './cloudbaseServer';
import { insertRows, type RowValues } from './serverDb';

let historyExtendedColumns: boolean | null = null;

async function hasHistoryExtendedColumns(): Promise<boolean> {
  if (historyExtendedColumns !== null) return historyExtendedColumns;
  try {
    const { error } = await getServerRdb()
      .from('spare_part_history')
      .select('warehouse_code,unit')
      .limit(1);
    historyExtendedColumns = !error;
  } catch {
    historyExtendedColumns = false;
  }
  return historyExtendedColumns;
}

export function spareDateString(value: unknown): string {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const year = value.getFullYear();
    const month = String(value.getMonth() + 1).padStart(2, '0');
    const day = String(value.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
  return new Date().toISOString().slice(0, 10);
}

export type SpareHistoryOptions = {
  operator?: string | null;
  relatedDevice?: string | null;
  changeDate?: string | null;
  remark?: string | null;
};

function historyRowsFor(
  part: SparePart,
  previous: SparePart | null,
  options: SpareHistoryOptions,
  extendedColumns: boolean,
): RowValues[] {
  const before = {
    opening_qty: toQuantity(previous?.opening_qty),
    inbound_qty: toQuantity(previous?.inbound_qty),
    outbound_qty: toQuantity(previous?.outbound_qty),
  };
  const after = {
    opening_qty: toQuantity(part.opening_qty),
    inbound_qty: toQuantity(part.inbound_qty),
    outbound_qty: toQuantity(part.outbound_qty),
  };
  const rows: RowValues[] = [];
  const now = new Date().toISOString();
  const date = options.changeDate || spareDateString(null);

  const entries: Array<{
    field: 'opening_qty' | 'inbound_qty' | 'outbound_qty';
    changeType: string;
  }> = [
    { field: 'opening_qty', changeType: 'opening' },
    { field: 'inbound_qty', changeType: 'inbound' },
    { field: 'outbound_qty', changeType: 'outbound' },
  ];

  for (const entry of entries) {
    const diff = after[entry.field] - before[entry.field];
    if (diff === 0) continue;
    rows.push({
      spare_part_id: part.id,
      ...(extendedColumns
        ? {
            warehouse_code: part.warehouse_code,
            unit: part.unit,
          }
        : {}),
      part_no: part.part_no,
      part_name: part.part_name,
      spec: part.spec,
      change_type: entry.changeType,
      qty: diff,
      warehouse_location: part.warehouse_location,
      install_location: part.install_location,
      operator: options.operator ?? null,
      related_device: options.relatedDevice || null,
      change_date: date,
      remark: options.remark || null,
      created_at: now,
    });
  }

  return rows;
}

export async function recordSpareChanges(
  part: SparePart,
  previous: SparePart | null,
  options: SpareHistoryOptions = {},
): Promise<number> {
  const extendedColumns = await hasHistoryExtendedColumns();
  const rows = historyRowsFor(part, previous, options, extendedColumns);
  if (rows.length === 0) return 0;
  await insertRows('spare_part_history', rows);
  return rows.length;
}

export function normalizeQuarter(
  value: string,
): { quarter: string; endDate: string } | null {
  const text = value.trim();
  if (!text) return null;

  const arabic = /^(\d{4})\s*[-年]?\s*(?:[Qq]([1-4])|第?([1-4])季度)$/.exec(text);
  const chinese = /^(\d{4})\s*年?\s*第?([一二三四])季度$/.exec(text);
  let year: number | null = null;
  let quarter: number | null = null;

  if (arabic) {
    year = Number(arabic[1]);
    quarter = Number(arabic[2] ?? arabic[3]);
  } else if (chinese) {
    year = Number(chinese[1]);
    const map: Record<string, number> = { 一: 1, 二: 2, 三: 3, 四: 4 };
    quarter = map[chinese[2]] ?? null;
  }

  if (!year || !quarter) return null;
  const endMonth = quarter * 3;
  const endDate = new Date(year, endMonth, 0);
  return {
    quarter: `${year}Q${quarter}`,
    endDate: `${year}-${String(endMonth).padStart(2, '0')}-${String(endDate.getDate()).padStart(2, '0')}`,
  };
}

export function enrichSpareHistory(
  history: SparePartHistory[],
  parts: SparePart[],
): SparePartHistory[] {
  const byId = new Map(parts.map((part) => [String(part.id), part]));
  const byNo = new Map<string, SparePart>();
  for (const part of parts) {
    if (part.part_no) byNo.set(part.part_no.trim().toLowerCase(), part);
  }
  return history.map((row) => {
    const part =
      (row.spare_part_id !== null && row.spare_part_id !== undefined
        ? byId.get(String(row.spare_part_id))
        : undefined) ??
      (row.part_no ? byNo.get(row.part_no.trim().toLowerCase()) : undefined);
    return {
      ...row,
      warehouse_code: row.warehouse_code ?? part?.warehouse_code ?? null,
      unit: row.unit ?? part?.unit ?? null,
      warehouse_location: row.warehouse_location ?? part?.warehouse_location ?? null,
    };
  });
}

export function csvCell(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function csvText(headers: string[], rows: unknown[][]): string {
  return `\uFEFF${[headers, ...rows]
    .map((row) => row.map((cell) => csvCell(cell)).join(','))
    .join('\r\n')}`;
}
