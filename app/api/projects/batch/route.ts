import { NextResponse } from 'next/server';
import {
  createProjects,
  fetchProjects,
  type MaintenanceProjectInput,
} from '@/lib/dbClient';

function errorMessageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  return '批量导入检修项目失败';
}

function textOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function numberOrNull(value: unknown): number | null {
  if (value === undefined || value === null || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function booleanValue(value: unknown): boolean {
  return value === true || value === 'true' || value === 1 || value === '是';
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { projects?: unknown } | unknown[];
    const raw = Array.isArray(body) ? body : body?.projects;

    if (!Array.isArray(raw) || raw.length === 0) {
      return NextResponse.json({ error: '导入数据不能为空' }, { status: 400 });
    }

    if (raw.length > 500) {
      return NextResponse.json({ error: '单次最多导入 500 条项目' }, { status: 400 });
    }

    const existing = await fetchProjects();
    const usedSequences = new Set<number>();
    let maxSequence = 0;

    for (const project of existing) {
      const sequence = Number(project.seq);
      if (Number.isFinite(sequence)) {
        usedSequences.add(sequence);
        if (sequence > maxSequence) maxSequence = sequence;
      }
    }

    const nextFreeSequence = (): number => {
      let sequence = maxSequence + 1;
      while (usedSequences.has(sequence)) sequence += 1;
      maxSequence = sequence;
      usedSequences.add(sequence);
      return sequence;
    };

    const projects: MaintenanceProjectInput[] = [];

    for (let index = 0; index < raw.length; index += 1) {
      const item = raw[index];
      if (!item || typeof item !== 'object') {
        return NextResponse.json({ error: `第 ${index + 1} 条数据格式不正确` }, { status: 400 });
      }

      const record = item as Record<string, unknown>;
      const projectName = textOrNull(record.project_name);
      if (!projectName) {
        return NextResponse.json({ error: `第 ${index + 1} 条缺少项目名称` }, { status: 400 });
      }

      const requestedSequence = numberOrNull(record.seq);
      const sequence =
        requestedSequence && requestedSequence > 0 && !usedSequences.has(requestedSequence)
          ? (() => {
              usedSequences.add(requestedSequence);
              if (requestedSequence > maxSequence) maxSequence = requestedSequence;
              return requestedSequence;
            })()
          : nextFreeSequence();

      const laborMain = numberOrNull(record.labor_main);
      const laborSub = numberOrNull(record.labor_sub);
      const totalLabor =
        numberOrNull(record.total_labor) ?? (laborMain ?? 0) + (laborSub ?? 0);

      projects.push({
        seq: sequence,
        order_no: textOrNull(record.order_no),
        project_name: projectName,
        project_category: textOrNull(record.project_category) ?? '其他',
        is_high_risk_work: booleanValue(record.is_high_risk_work),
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
      });
    }

    await createProjects(projects);
    return NextResponse.json({ ok: true, count: projects.length }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}
