import { connection, NextResponse } from 'next/server';
import type { SparePart, SparePartView } from '@/lib/sparePartsTypes';
import {
  computeSpareBalance,
  enrichSparePart,
  nearWarningRatioFromValue,
  spareStockStatus,
  toQuantity,
} from '@/lib/sparePartsTypes';
import { recordSpareChanges, spareDateString } from '@/lib/sparePartsService';
import {
  deleteRowById,
  deleteRowsByColumn,
  insertRowReturningId,
  selectRows,
  updateRowById,
  updateRowsByColumn,
  type RowValues,
} from '@/lib/serverDb';

function errorMessageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  return '备件库存操作失败';
}

function textOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function textOrUndefined(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  return textOrNull(value);
}

function numberOr(value: unknown, fallback: number): number {
  if (value === undefined || value === null || value === '') return fallback;
  return toQuantity(value);
}

function parseHasWarning(value: string | null): boolean | null {
  if (value === null || value === '') return null;
  if (value === '1' || value.toLowerCase() === 'true') return true;
  if (value === '0' || value.toLowerCase() === 'false') return false;
  return null;
}

function filterParts(
  parts: SparePartView[],
  params: URLSearchParams,
): SparePartView[] {
  const warehouseLocation = params.get('warehouse_location')?.trim() ?? '';
  const category = params.get('category')?.trim() ?? '';
  const installLocation = params.get('install_location')?.trim() ?? '';
  const warningOnly = parseHasWarning(params.get('warning_only'));
  const stockStatus = params.get('stock_status')?.trim() ?? '';
  const keyword = params.get('keyword')?.trim().toLowerCase() ?? '';

  return parts.filter((part) => {
    if (warehouseLocation && (part.warehouse_location ?? '').trim() !== warehouseLocation) {
      return false;
    }
    if (category && (part.category ?? '').trim() !== category) return false;
    if (installLocation && (part.install_location ?? '').trim() !== installLocation) {
      return false;
    }
    if (warningOnly !== null && part.is_warning !== warningOnly) return false;
    if (stockStatus && part.stock_status_view !== stockStatus) return false;
    if (keyword) {
      const text = [
        part.part_no,
        part.part_name,
        part.spec,
        part.warehouse_code,
        part.warehouse_location,
        part.install_location,
        part.operator,
        part.related_device,
        part.remark,
      ]
        .join(' ')
        .toLowerCase();
      if (!text.includes(keyword)) return false;
    }
    return true;
  });
}

export async function GET(request: Request) {
  try {
    await connection();
    const params = new URL(request.url).searchParams;
    const nearRatio = nearWarningRatioFromValue(
      params.get('near_ratio') ?? process.env.SPARE_NEAR_WARNING_RATIO,
    );
    const rows = await selectRows<SparePart>('spare_parts');
    const parts = filterParts(
      (Array.isArray(rows) ? rows : []).map((part) => enrichSparePart(part, nearRatio)),
      params,
    );
    parts.sort((a, b) => {
      const byLocation = (a.warehouse_location ?? '').localeCompare(
        b.warehouse_location ?? '',
        'zh-CN',
      );
      if (byLocation !== 0) return byLocation;
      return (a.part_no ?? '').localeCompare(b.part_no ?? '', 'zh-CN');
    });

    return NextResponse.json(parts);
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const partNo = textOrNull(body.part_no) ?? '';
    const partName = textOrNull(body.part_name);
    if (!partName) {
      return NextResponse.json({ error: '备件名称不能为空' }, { status: 400 });
    }

    const opening = numberOr(body.opening_qty, 0);
    const inbound = numberOr(body.inbound_qty, 0);
    const outbound = numberOr(body.outbound_qty, 0);
    const safety = numberOr(body.safety_stock, 0);
    const balance = computeSpareBalance({
      opening_qty: opening,
      inbound_qty: inbound,
      outbound_qty: outbound,
    });
    const now = new Date().toISOString();
    const stockStatus = spareStockStatus(balance, safety);
    const values: RowValues = {
      warehouse_code: textOrNull(body.warehouse_code),
      warehouse_location: textOrNull(body.warehouse_location),
      part_no: partNo,
      part_name: partName,
      spec: textOrNull(body.spec),
      unit: textOrNull(body.unit),
      category: textOrNull(body.category),
      opening_qty: opening,
      inbound_qty: inbound,
      outbound_qty: outbound,
      balance_qty: balance,
      safety_stock: safety,
      stock_status: stockStatus,
      install_location: textOrNull(body.install_location),
      operator: textOrNull(body.operator),
      inbound_time: textOrNull(body.inbound_time),
      outbound_time: textOrNull(body.outbound_time),
      related_device: textOrNull(body.related_device),
      remark: textOrNull(body.remark),
      image_flag: textOrNull(body.image_flag),
      created_at: now,
      updated_at: now,
    };
    const id = await insertRowReturningId('spare_parts', values);
    if (id === null) {
      return NextResponse.json({ error: '备件新增失败' }, { status: 500 });
    }
    const part: SparePart = {
      id,
      warehouse_code: (values.warehouse_code as string | null) ?? null,
      warehouse_location: (values.warehouse_location as string | null) ?? null,
      part_no: partNo,
      part_name: partName,
      spec: (values.spec as string | null) ?? null,
      unit: (values.unit as string | null) ?? null,
      category: (values.category as string | null) ?? null,
      opening_qty: opening,
      inbound_qty: inbound,
      outbound_qty: outbound,
      balance_qty: balance,
      safety_stock: safety,
      stock_status: stockStatus,
      install_location: (values.install_location as string | null) ?? null,
      operator: (values.operator as string | null) ?? null,
      inbound_time: (values.inbound_time as string | null) ?? null,
      outbound_time: (values.outbound_time as string | null) ?? null,
      related_device: (values.related_device as string | null) ?? null,
      remark: (values.remark as string | null) ?? null,
      image_flag: (values.image_flag as string | null) ?? null,
      created_at: now,
      updated_at: now,
    };
    await recordSpareChanges(part, null, {
      operator: textOrNull(body.operator),
      relatedDevice: textOrNull(body.related_device),
      changeDate: typeof body.change_date === 'string' ? body.change_date : undefined,
      remark: textOrNull(body.history_remark),
    });
    return NextResponse.json({ ok: true, id }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const id =
      typeof body.id === 'string' || typeof body.id === 'number' ? String(body.id) : '';
    if (!id) return NextResponse.json({ error: '缺少备件 id' }, { status: 400 });

    const rows = await selectRows<SparePart>('spare_parts', { id });
    const previous = rows[0];
    if (!previous) {
      return NextResponse.json({ error: '备件不存在' }, { status: 404 });
    }

    const partNo =
      body.part_no !== undefined ? (textOrNull(body.part_no) ?? '') : (previous.part_no ?? '');
    const partName =
      body.part_name !== undefined ? textOrNull(body.part_name) : previous.part_name;
    if (!partName) {
      return NextResponse.json({ error: '备件名称不能为空' }, { status: 400 });
    }

    const opening = numberOr(body.opening_qty, toQuantity(previous.opening_qty));
    const inbound = numberOr(body.inbound_qty, toQuantity(previous.inbound_qty));
    const outbound = numberOr(body.outbound_qty, toQuantity(previous.outbound_qty));
    const safety = numberOr(body.safety_stock, toQuantity(previous.safety_stock));
    const balance = computeSpareBalance({
      opening_qty: opening,
      inbound_qty: inbound,
      outbound_qty: outbound,
    });
    const stockStatus = spareStockStatus(balance, safety);
    const now = new Date().toISOString();
    const values: RowValues = {
      warehouse_code: textOrUndefined(body.warehouse_code) ?? previous.warehouse_code,
      warehouse_location:
        textOrUndefined(body.warehouse_location) ?? previous.warehouse_location,
      part_no: partNo,
      part_name: partName,
      spec: textOrUndefined(body.spec) ?? previous.spec,
      unit: textOrUndefined(body.unit) ?? previous.unit,
      category: textOrUndefined(body.category) ?? previous.category,
      opening_qty: opening,
      inbound_qty: inbound,
      outbound_qty: outbound,
      balance_qty: balance,
      safety_stock: safety,
      stock_status: stockStatus,
      install_location:
        textOrUndefined(body.install_location) ?? previous.install_location,
      operator: textOrUndefined(body.operator) ?? previous.operator,
      inbound_time: textOrUndefined(body.inbound_time) ?? previous.inbound_time,
      outbound_time: textOrUndefined(body.outbound_time) ?? previous.outbound_time,
      related_device:
        textOrUndefined(body.related_device) ?? previous.related_device,
      remark: textOrUndefined(body.remark) ?? previous.remark,
      image_flag: textOrUndefined(body.image_flag) ?? previous.image_flag,
      updated_at: now,
    };

    await updateRowById('spare_parts', previous.id, values);
    const part: SparePart = { ...previous, ...(values as Partial<SparePart>) };
    await recordSpareChanges(part, previous, {
      operator: textOrNull(body.operator),
      relatedDevice: textOrNull(body.related_device),
      changeDate: typeof body.change_date === 'string' ? body.change_date : spareDateString(null),
      remark: textOrNull(body.history_remark),
    });
    return NextResponse.json({ ok: true, id: previous.id });
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const url = new URL(request.url);
    let id = url.searchParams.get('id')?.trim() ?? '';
    if (!id) {
      try {
        const body = (await request.json()) as { id?: unknown };
        if (typeof body.id === 'string' || typeof body.id === 'number') {
          id = String(body.id);
        }
      } catch {
        // ignore empty/invalid body
      }
    }
    if (!id) {
      return NextResponse.json({ error: '缺少备件 id' }, { status: 400 });
    }
    const rows = await selectRows<SparePart>('spare_parts', { id });
    if (!rows[0]) {
      return NextResponse.json({ error: '备件不存在' }, { status: 404 });
    }

    try {
      await updateRowsByColumn('spare_part_history', 'spare_part_id', rows[0].id, {
        spare_part_id: null,
      });
    } catch {
      await deleteRowsByColumn('spare_part_history', 'spare_part_id', rows[0].id);
    }
    try {
      await updateRowsByColumn('purchase_plan', 'part_id', rows[0].id, {
        part_id: null,
      });
    } catch {
      await deleteRowsByColumn('purchase_plan', 'part_id', rows[0].id);
    }

    await deleteRowById('spare_parts', rows[0].id);
    return NextResponse.json({ ok: true, id: rows[0].id });
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}
