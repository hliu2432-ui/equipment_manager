import { connection, NextResponse } from 'next/server';
import {
  createProject,
  fetchProjects,
  type MaintenanceProjectInput,
} from '@/lib/dbClient';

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
    const projects = await fetchProjects();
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
    const body = (await request.json()) as Record<string, unknown>;

    const projectName = textOrNull(body.project_name);
    if (!projectName) {
      return NextResponse.json({ error: '项目名称不能为空' }, { status: 400 });
    }

    const all = await fetchProjects();
    const requestSeq = numberOrNull(body.seq);
    const maxSeq = all.reduce((max, item) => {
      const value = Number(item.seq);
      return Number.isFinite(value) && value > max ? value : max;
    }, 0);
    const seq = requestSeq && requestSeq > 0 ? requestSeq : maxSeq + 1;

    const laborMain = numberOrNull(body.labor_main);
    const laborSub = numberOrNull(body.labor_sub);
    const totalLabor =
      numberOrNull(body.total_labor) ?? (laborMain ?? 0) + (laborSub ?? 0);

    const input: MaintenanceProjectInput = {
      seq,
      order_no: textOrNull(body.order_no),
      project_name: projectName,
      project_category: textOrNull(body.project_category) ?? '其他',
      is_high_risk_work:
        body.is_high_risk_work === true ||
        body.is_high_risk_work === 'true' ||
        body.is_high_risk_work === 1,
      inspector: textOrNull(body.inspector),
      contractor: textOrNull(body.contractor),
      week_days: textOrNull(body.week_days),
      labor_main: laborMain,
      labor_sub: laborSub,
      total_labor: totalLabor,
      cost: numberOrNull(body.cost),
      risk_level: textOrNull(body.risk_level),
      remark: textOrNull(body.remark),
      week_range: textOrNull(body.week_range),
    };

    await createProject(input);
    return NextResponse.json({ ok: true, seq }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}
