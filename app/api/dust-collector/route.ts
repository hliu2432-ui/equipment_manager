import { connection, NextResponse } from 'next/server';
import type { DustCollector } from '@/lib/dustCollectorTypes';
import {
  DUST_COLLECTOR_FIELDS,
  normalizeCollectorField,
  toCollectorNumber,
} from '@/lib/dustCollectorTypes';
import {
  deleteRowById,
  insertRowReturningId,
  selectRows,
  updateRowById,
  type RowValues,
} from '@/lib/serverDb';

function errorMessageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  return '除尘本体操作失败';
}

function filterCollectors(rows: DustCollector[], params: URLSearchParams): DustCollector[] {
  const department = params.get('department')?.trim() ?? '';
  const plant = params.get('plant')?.trim() ?? '';
  const type = params.get('type')?.trim() ?? '';
  const scope = params.get('scope')?.trim() ?? '';
  const cleaningMode = params.get('cleaning_mode')?.trim() ?? '';
  const keyword = params.get('keyword')?.trim().toLowerCase() ?? '';

  return rows.filter((row) => {
    if (department && (row.factory_department ?? '').trim() !== department) return false;
    if (plant && (row.branch_plant ?? '').trim() !== plant) return false;
    if (type && (row.device_type ?? '').trim() !== type) return false;
    if (scope && (row.source_scope ?? '').trim() !== scope) return false;
    if (cleaningMode && (row.cleaning_mode ?? '').trim() !== cleaningMode) return false;
    if (keyword) {
      const text = [
        row.device_name,
        row.device_no,
        row.supplier,
        row.unorganized_point,
      ]
        .join(' ')
        .toLowerCase();
      if (!text.includes(keyword)) return false;
    }
    return true;
  });
}

function collectorValues(
  body: Record<string, unknown>,
  existing?: DustCollector,
): RowValues {
  const values: RowValues = {};
  for (const field of DUST_COLLECTOR_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(body, field.key)) {
      values[field.key] = normalizeCollectorField(String(field.key), body[field.key]);
    } else if (existing) {
      values[field.key] = existing[field.key];
    } else {
      values[field.key] = normalizeCollectorField(String(field.key), null);
    }
  }
  if (!values.equip_status) values.equip_status = '在用';
  if (!values.device_name) values.device_name = existing?.device_name ?? null;
  return values;
}

export async function GET(request: Request) {
  try {
    await connection();
    const params = new URL(request.url).searchParams;
    const rows = await selectRows<DustCollector>('ledger_dust_collector');
    const filtered = filterCollectors(Array.isArray(rows) ? rows : [], params).sort(
      (a, b) => {
        const byNo = (a.device_no ?? '').localeCompare(b.device_no ?? '', 'zh-CN');
        if (byNo !== 0) return byNo;
        return (a.device_name ?? '').localeCompare(b.device_name ?? '', 'zh-CN');
      },
    );
    const page = Math.max(1, Number(params.get('page') ?? 1) || 1);
    const pageSize = Math.min(1000, Math.max(1, Number(params.get('pageSize') ?? 50) || 50));
    const start = (page - 1) * pageSize;
    return NextResponse.json({
      items: filtered.slice(start, start + pageSize),
      total: filtered.length,
      page,
      pageSize,
    });
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const values = collectorValues(body);
    if (!values.device_name) {
      return NextResponse.json({ error: '设备名称不能为空' }, { status: 400 });
    }
    const area = toCollectorNumber(values.filter_area_m2);
    const design = toCollectorNumber(values.design_air_volume_m3h);
    if (
      (values.filter_wind_speed === null || values.filter_wind_speed === undefined) &&
      area !== null &&
      design !== null &&
      area > 0
    ) {
      values.filter_wind_speed = Number((design / area / 60).toFixed(4));
    }
    const now = new Date().toISOString();
    values.created_at = now;
    values.updated_at = now;
    const id = await insertRowReturningId('ledger_dust_collector', values);
    return NextResponse.json({ ok: true, id }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const id = new URL(request.url).searchParams.get('id')?.trim() ?? '';
    if (!id) return NextResponse.json({ error: '缺少除尘本体 id' }, { status: 400 });
    const rows = await selectRows<DustCollector>('ledger_dust_collector', { id });
    const previous = rows[0];
    if (!previous) {
      return NextResponse.json({ error: '除尘本体不存在' }, { status: 404 });
    }
    const body = (await request.json()) as Record<string, unknown>;
    const values = collectorValues(body, previous);
    if (!values.device_name) {
      return NextResponse.json({ error: '设备名称不能为空' }, { status: 400 });
    }
    const area = toCollectorNumber(values.filter_area_m2);
    const design = toCollectorNumber(values.design_air_volume_m3h);
    if (
      (values.filter_wind_speed === null || values.filter_wind_speed === undefined) &&
      area !== null &&
      design !== null &&
      area > 0
    ) {
      values.filter_wind_speed = Number((design / area / 60).toFixed(4));
    }
    values.updated_at = new Date().toISOString();
    await updateRowById('ledger_dust_collector', previous.id, values);
    return NextResponse.json({ ok: true, id: previous.id });
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const id = new URL(request.url).searchParams.get('id')?.trim() ?? '';
    if (!id) return NextResponse.json({ error: '缺少除尘本体 id' }, { status: 400 });
    const rows = await selectRows<DustCollector>('ledger_dust_collector', { id });
    if (!rows[0]) {
      return NextResponse.json({ error: '除尘本体不存在' }, { status: 404 });
    }
    await deleteRowById('ledger_dust_collector', rows[0].id);
    return NextResponse.json({ ok: true, id: rows[0].id });
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}
