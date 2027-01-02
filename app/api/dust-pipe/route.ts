import { connection, NextResponse } from 'next/server';
import type { DustPipe } from '@/lib/dustPipeTypes';
import {
  cleanPipeText,
  normalizePipeBoolean,
  normalizePipeDiameterRaw,
  parsePipeDiameter,
  pipeBooleanLabel,
} from '@/lib/dustPipeTypes';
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
  return '除尘管道操作失败';
}

function boolFilter(value: string | null): boolean | null {
  if (value === null || value === '') return null;
  if (value === '1' || value === 'true' || value === '有') return true;
  if (value === '0' || value === 'false' || value === '无') return false;
  return null;
}

function textOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function pipeValues(body: Record<string, unknown>, existing?: DustPipe): RowValues {
  const rawDiameter = normalizePipeDiameterRaw(
    body.pipe_diameter_raw !== undefined ? body.pipe_diameter_raw : existing?.pipe_diameter_raw,
  );
  const diameter =
    body.pipe_diameter_mm !== undefined
      ? parsePipeDiameter(body.pipe_diameter_mm)
      : body.pipe_diameter_raw !== undefined
        ? parsePipeDiameter(rawDiameter)
        : (existing?.pipe_diameter_mm ?? null);

  const valveRaw =
    cleanPipeText(
      body.has_control_valve_raw !== undefined
        ? body.has_control_valve_raw
        : existing?.has_control_valve_raw,
    ) ?? null;
  const valve =
    body.has_control_valve !== undefined
      ? normalizePipeBoolean(body.has_control_valve)
      : body.has_control_valve_raw !== undefined
        ? normalizePipeBoolean(valveRaw)
        : (existing?.has_control_valve ?? null);

  const holeRaw =
    cleanPipeText(
      body.has_flow_detection_hole_raw !== undefined
        ? body.has_flow_detection_hole_raw
        : existing?.has_flow_detection_hole_raw,
    ) ?? null;
  const hole =
    body.has_flow_detection_hole !== undefined
      ? normalizePipeBoolean(body.has_flow_detection_hole)
      : body.has_flow_detection_hole_raw !== undefined
        ? normalizePipeBoolean(holeRaw)
        : (existing?.has_flow_detection_hole ?? null);

  const hasControlValveRaw =
    body.has_control_valve_raw !== undefined || existing?.has_control_valve_raw
      ? valveRaw
      : valve !== null
        ? pipeBooleanLabel(valve)
        : null;
  const hasFlowHoleRaw =
    body.has_flow_detection_hole_raw !== undefined || existing?.has_flow_detection_hole_raw
      ? holeRaw
      : hole !== null
        ? pipeBooleanLabel(hole)
        : null;

  return {
    device_no:
      body.device_no !== undefined ? textOrNull(body.device_no) : (existing?.device_no ?? null),
    main_system_code:
      body.main_system_code !== undefined
        ? textOrNull(body.main_system_code)
        : (existing?.main_system_code ?? null),
    source_scope:
      textOrNull(body.source_scope) ?? existing?.source_scope ?? '除尘管道',
    source_sheet:
      body.source_sheet !== undefined
        ? textOrNull(body.source_sheet)
        : (existing?.source_sheet ?? null),
    factory_department:
      textOrNull(body.factory_department) ?? existing?.factory_department ?? '炼铁',
    branch_plant:
      textOrNull(body.branch_plant) ?? existing?.branch_plant ?? '原料',
    system_name:
      body.system_name !== undefined
        ? textOrNull(body.system_name)
        : (existing?.system_name ?? null),
    suction_point:
      body.suction_point !== undefined
        ? textOrNull(body.suction_point)
        : (existing?.suction_point ?? null),
    pipe_diameter_mm: diameter,
    pipe_diameter_raw: rawDiameter,
    has_control_valve: valve,
    has_control_valve_raw: hasControlValveRaw,
    has_flow_detection_hole: hole,
    has_flow_detection_hole_raw: hasFlowHoleRaw,
    equip_status:
      textOrNull(body.equip_status) ?? existing?.equip_status ?? '在用',
    related_collector_name:
      body.related_collector_name !== undefined
        ? textOrNull(body.related_collector_name)
        : (existing?.related_collector_name ?? null),
    remark:
      body.remark !== undefined ? textOrNull(body.remark) : (existing?.remark ?? null),
  };
}

export async function GET(request: Request) {
  try {
    await connection();
    const params = new URL(request.url).searchParams;
    const department = params.get('department')?.trim() ?? '';
    const plant = params.get('plant')?.trim() ?? '';
    const system = params.get('system')?.trim() ?? '';
    const hasValve = boolFilter(params.get('has_valve'));
    const hasHole = boolFilter(params.get('has_hole'));
    const diameterText = params.get('diameter')?.trim() ?? '';
    const diameterNumber = diameterText ? parsePipeDiameter(diameterText) : null;
    const keyword = params.get('keyword')?.trim().toLowerCase() ?? '';

    const rows = await selectRows<DustPipe>('ledger_dust_pipe');
    const filtered = (Array.isArray(rows) ? rows : [])
      .filter((row) => {
        if (department && (row.factory_department ?? '').trim() !== department) return false;
        if (plant && (row.branch_plant ?? '').trim() !== plant) return false;
        if (system && (row.system_name ?? '').trim() !== system) return false;
        if (hasValve !== null && row.has_control_valve !== hasValve) return false;
        if (hasHole !== null && row.has_flow_detection_hole !== hasHole) return false;
        if (diameterText) {
          if (diameterNumber !== null) {
            if (row.pipe_diameter_mm !== diameterNumber) return false;
          } else if (
            !(row.pipe_diameter_raw ?? '').toLowerCase().includes(diameterText.toLowerCase())
          ) {
            return false;
          }
        }
        if (keyword) {
          const text = [row.system_name, row.suction_point].join(' ').toLowerCase();
          if (!text.includes(keyword)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const byDept = (a.factory_department ?? '').localeCompare(
          b.factory_department ?? '',
          'zh-CN',
        );
        if (byDept !== 0) return byDept;
        const byPlant = (a.branch_plant ?? '').localeCompare(b.branch_plant ?? '', 'zh-CN');
        if (byPlant !== 0) return byPlant;
        const bySystem = (a.system_name ?? '').localeCompare(b.system_name ?? '', 'zh-CN');
        if (bySystem !== 0) return bySystem;
        return (a.suction_point ?? '').localeCompare(b.suction_point ?? '', 'zh-CN');
      });

    const page = Math.max(1, Number(params.get('page') ?? 1) || 1);
    const pageSize = Math.min(1000, Math.max(1, Number(params.get('pageSize') ?? 1000) || 1000));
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
    const values = pipeValues(body);
    if (!values.system_name || !values.suction_point) {
      return NextResponse.json(
        { error: '所属除尘系统和吸点位置不能为空' },
        { status: 400 },
      );
    }
    const now = new Date().toISOString();
    values.source_scope = values.source_scope || '除尘管道';
    values.equip_status = values.equip_status || '在用';
    values.created_at = now;
    values.updated_at = now;
    const id = await insertRowReturningId('ledger_dust_pipe', values);
    return NextResponse.json({ ok: true, id }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const id = new URL(request.url).searchParams.get('id')?.trim() ?? '';
    if (!id) return NextResponse.json({ error: '缺少管道 id' }, { status: 400 });
    const rows = await selectRows<DustPipe>('ledger_dust_pipe', { id });
    const previous = rows[0];
    if (!previous) return NextResponse.json({ error: '除尘管道不存在' }, { status: 404 });
    const body = (await request.json()) as Record<string, unknown>;
    const values = pipeValues(body, previous);
    if (!values.system_name || !values.suction_point) {
      return NextResponse.json(
        { error: '所属除尘系统和吸点位置不能为空' },
        { status: 400 },
      );
    }
    values.updated_at = new Date().toISOString();
    await updateRowById('ledger_dust_pipe', previous.id, values);
    return NextResponse.json({ ok: true, id: previous.id });
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const id = new URL(request.url).searchParams.get('id')?.trim() ?? '';
    if (!id) return NextResponse.json({ error: '缺少管道 id' }, { status: 400 });
    const rows = await selectRows<DustPipe>('ledger_dust_pipe', { id });
    if (!rows[0]) return NextResponse.json({ error: '除尘管道不存在' }, { status: 404 });
    await deleteRowById('ledger_dust_pipe', rows[0].id);
    return NextResponse.json({ ok: true, id: rows[0].id });
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}
