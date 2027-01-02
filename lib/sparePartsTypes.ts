export type SparePart = {
  id: string | number;
  warehouse_code: string | null;
  warehouse_location: string | null;
  part_no: string;
  part_name: string;
  spec: string | null;
  unit: string | null;
  category: string | null;
  opening_qty: number | string | null;
  inbound_qty: number | string | null;
  outbound_qty: number | string | null;
  balance_qty: number | string | null;
  safety_stock: number | string | null;
  stock_status: string | null;
  install_location: string | null;
  operator: string | null;
  inbound_time: string | null;
  outbound_time: string | null;
  related_device: string | null;
  remark: string | null;
  image_flag: string | null;
  created_at: string | null;
  updated_at: string | null;
};

export type SparePartView = SparePart & {
  balance_qty_computed: number;
  safety_stock_computed: number;
  is_warning: boolean;
  is_near_warning: boolean;
  stock_status_view: '补货预警' | '接近预警' | '正常';
  near_warning_ratio: number;
};

export type SparePartHistory = {
  id: string | number;
  spare_part_id: string | number | null;
  warehouse_code?: string | null;
  warehouse_location: string | null;
  part_no: string | null;
  part_name: string | null;
  spec: string | null;
  unit?: string | null;
  change_type: string | null;
  qty: number | string | null;
  install_location: string | null;
  operator: string | null;
  related_device: string | null;
  change_date: string | null;
  remark: string | null;
  created_at: string | null;
};

export type PurchasePlan = {
  id: string | number;
  quarter: string;
  part_id: string | number | null;
  warehouse_code: string | null;
  warehouse_location: string | null;
  part_no: string | null;
  part_name: string | null;
  spec: string | null;
  unit: string | null;
  install_location: string | null;
  balance_qty: number | string | null;
  safety_stock: number | string | null;
  suggest_qty: number | string | null;
  required_date: string | null;
  status: string | null;
  remark: string | null;
  created_at: string | null;
  updated_at: string | null;
};

export type SpareImportSheetSummary = {
  sheetName: string;
  headerRow: number | null;
  mappedFields: string[];
  reason: string | null;
};

export type SparePartsImportSummary = {
  ok: true;
  sheetsProcessed: number;
  parsedRows: number;
  successRows: number;
  skippedRows: number;
  created: number;
  updated: number;
  historyCreated: number;
  headerRow: number | null;
  mappedFields: string[];
  skipReasons: string[];
  sheets: SpareImportSheetSummary[];
  warnings: string[];
};

export const DEFAULT_NEAR_WARNING_RATIO = 1.2;

export const SPARE_HISTORY_TYPE_LABELS: Record<string, string> = {
  opening: '期初',
  inbound: '入库',
  outbound: '出库',
  adjustment: '库存调整',
  import: '导入',
};

export function toQuantity(value: unknown): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value === 'string') {
    const parsed = Number(value.replace(/,/g, '').trim());
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

export function computeSpareBalance(part: {
  opening_qty?: unknown;
  inbound_qty?: unknown;
  outbound_qty?: unknown;
}): number {
  return (
    toQuantity(part.opening_qty) +
    toQuantity(part.inbound_qty) -
    toQuantity(part.outbound_qty)
  );
}

export function spareStockStatus(balance: number, safetyStock: number): '补货预警' | '正常' {
  return balance <= safetyStock ? '补货预警' : '正常';
}

export function enrichSparePart(
  part: SparePart,
  nearWarningRatio: number,
): SparePartView {
  const balance = computeSpareBalance(part);
  const safetyStock = toQuantity(part.safety_stock);
  const isWarning = balance <= safetyStock;
  const ratio = Number.isFinite(nearWarningRatio) && nearWarningRatio >= 1
    ? nearWarningRatio
    : DEFAULT_NEAR_WARNING_RATIO;
  const isNearWarning =
    !isWarning && safetyStock > 0 && balance <= safetyStock * ratio;
  return {
    ...part,
    balance_qty_computed: balance,
    safety_stock_computed: safetyStock,
    is_warning: isWarning,
    is_near_warning: isNearWarning,
    stock_status_view: isWarning ? '补货预警' : isNearWarning ? '接近预警' : '正常',
    near_warning_ratio: ratio,
  };
}

export function nearWarningRatioFromValue(value: unknown): number {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 1) return DEFAULT_NEAR_WARNING_RATIO;
  return number;
}
