import { connection, NextResponse } from 'next/server';
import type { Inspector } from '@/lib/dbClient';
import { insertRowReturningId, selectRows } from '@/lib/serverDb';

function textOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function pureName(value: string): string {
  const text = value.trim();
  return text.includes('-') ? text.slice(text.indexOf('-') + 1).trim() : text;
}

function errorMessageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  return '点检员保存失败';
}

export async function GET() {
  await connection();

  try {
    const inspectors = await selectRows<Inspector>('inspectors');
    inspectors.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
    return NextResponse.json(inspectors);
  } catch (error) {
    const message = error instanceof Error ? error.message : '点检员加载失败';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      name?: unknown;
      employee_no?: unknown;
      department?: unknown;
    };

    const rawName = typeof body.name === 'string' ? body.name.trim() : '';
    if (!rawName) {
      return NextResponse.json({ error: '姓名不能为空' }, { status: 400 });
    }

    const name = pureName(rawName);
    if (!name) {
      return NextResponse.json({ error: '姓名不能为空' }, { status: 400 });
    }

    const prefix =
      rawName.includes('-') ? rawName.slice(0, rawName.indexOf('-')).trim() : '';
    const employeeNo = textOrNull(body.employee_no) ?? (prefix || null);
    const department = textOrNull(body.department);

    const inspectors = await selectRows<Inspector>('inspectors');
    const duplicated = inspectors.some(
      (inspector) => pureName(inspector.name).toLowerCase() === name.toLowerCase(),
    );
    if (duplicated) {
      return NextResponse.json({ error: '该点检员已存在' }, { status: 409 });
    }

    const id = await insertRowReturningId('inspectors', {
      name,
      employee_no: employeeNo,
      department,
    });

    return NextResponse.json({ ok: true, id }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}
