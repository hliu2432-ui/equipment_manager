import { NextResponse } from 'next/server';
import { updateRowsByColumn, type RowValues } from '@/lib/serverDb';

type RouteContext = {
  params: Promise<{ seq: string }>;
};

function errorMessageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  return '检修项目更新失败';
}

function textOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function numberOrNull(value: unknown): number | null {
  if (value === undefined || value === null || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export async function PATCH(request: Request, { params }: RouteContext) {
  try {
    const { seq } = await params;
    if (!seq) {
      return NextResponse.json({ error: '缺少项目 seq' }, { status: 400 });
    }

    const body = (await request.json()) as Record<string, unknown>;
    const values: RowValues = {};

    const textFields = [
      'order_no',
      'project_name',
      'project_category',
      'inspector',
      'contractor',
      'week_days',
      'risk_level',
      'remark',
      'week_range',
    ];

    for (const field of textFields) {
      if (Object.prototype.hasOwnProperty.call(body, field)) {
        const value = textOrNull(body[field]);
        if (field === 'project_name' && !value) {
          return NextResponse.json({ error: '项目名称不能为空' }, { status: 400 });
        }
        values[field] = value;
      }
    }

    for (const field of ['labor_main', 'labor_sub', 'total_labor', 'cost']) {
      if (Object.prototype.hasOwnProperty.call(body, field)) {
        values[field] = numberOrNull(body[field]);
      }
    }

    if (Object.prototype.hasOwnProperty.call(body, 'is_high_risk_work')) {
      values.is_high_risk_work =
        body.is_high_risk_work === true ||
        body.is_high_risk_work === 'true' ||
        body.is_high_risk_work === 1;
    }

    if (Object.keys(values).length === 0) {
      return NextResponse.json({ error: '没有可更新的字段' }, { status: 400 });
    }

    await updateRowsByColumn('maintenance_projects', 'seq', seq, values);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}
