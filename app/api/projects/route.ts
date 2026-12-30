import { connection, NextResponse } from 'next/server';
import type { MaintenanceProject, MaintenanceProjectInput } from '@/lib/dbClient';
import { createProjectsFromRaw } from '@/lib/projectBatch';
import {
  insertRows,
  selectRows,
  updateRowsByColumn,
  type RowValues,
} from '@/lib/serverDb';

function errorMessageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  return '检修项目操作失败';
}

function textOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function numberOrNull(value: unknown): number | null {
  if (value === undefined || value === null || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export async function GET() {
  await connection();

  try {
    const projects = await selectRows<MaintenanceProject>('maintenance_projects');
    projects.sort((a, b) => {
      const bySeq = Number(a.seq) - Number(b.seq);
      if (Number.isFinite(bySeq) && bySeq !== 0) return bySeq;
      return String(a.seq).localeCompare(String(b.seq));
    });
    return NextResponse.json(projects);
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as unknown;
    const record =
      body && typeof body === 'object' && !Array.isArray(body)
        ? (body as Record<string, unknown>)
        : null;
    const rawBatch = Array.isArray(body)
      ? body
      : record && Array.isArray(record.projects)
        ? record.projects
        : null;

    if (rawBatch) {
      const result = await createProjectsFromRaw(rawBatch);
      if ('error' in result) {
        return NextResponse.json({ error: result.error }, { status: 400 });
      }
      return NextResponse.json({ ok: true, count: result.projects.length }, { status: 201 });
    }

    if (!record) {
      return NextResponse.json({ error: '请求体必须是对象' }, { status: 400 });
    }

    const projectName = textOrNull(record.project_name);
    if (!projectName) {
      return NextResponse.json({ error: '项目名称不能为空' }, { status: 400 });
    }

    const all = await selectRows<MaintenanceProject>('maintenance_projects');
    const requestSeq = numberOrNull(record.seq);
    const maxSeq = all.reduce((max, item) => {
      const value = Number(item.seq);
      return Number.isFinite(value) && value > max ? value : max;
    }, 0);
    const seq = requestSeq && requestSeq > 0 ? requestSeq : maxSeq + 1;

    const laborMain = numberOrNull(record.labor_main);
    const laborSub = numberOrNull(record.labor_sub);
    const totalLabor =
      numberOrNull(record.total_labor) ?? (laborMain ?? 0) + (laborSub ?? 0);

    const input: MaintenanceProjectInput = {
      seq,
      order_no: textOrNull(record.order_no),
      project_name: projectName,
      project_category: textOrNull(record.project_category) ?? '其他',
      is_high_risk_work:
        record.is_high_risk_work === true ||
        record.is_high_risk_work === 'true' ||
        record.is_high_risk_work === 1,
      inspector: textOrNull(record.inspector),
      contractor: textOrNull(record.contractor),
      week_days: textOrNull(record.week_days),
      labor_main: laborMain,
      labor_sub: laborSub,
      total_labor: totalLabor,
      cost: numberOrNull(record.cost),
      risk_level: textOrNull(record.risk_level),
      remark: textOrNull(record.remark),
      week_range: textOrNull(record.week_range),
    };

    await insertRows('maintenance_projects', [input]);
    return NextResponse.json({ ok: true, seq }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const seq = new URL(request.url).searchParams.get('seq')?.trim() ?? '';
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
