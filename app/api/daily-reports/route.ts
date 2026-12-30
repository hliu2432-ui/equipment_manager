import { NextResponse } from 'next/server';
import { insertRowReturningId } from '@/lib/serverDb';

function errorMessageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  return '日报保存失败';
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      report_date?: unknown;
      content?: unknown;
    };

    const reportDate =
      typeof body.report_date === 'string' ? body.report_date.trim() : '';
    const content = typeof body.content === 'string' ? body.content.trim() : '';

    if (!/^\d{4}-\d{2}-\d{2}$/.test(reportDate)) {
      return NextResponse.json({ error: 'report_date 格式应为 YYYY-MM-DD' }, { status: 400 });
    }
    if (!content) {
      return NextResponse.json({ error: 'content 不能为空' }, { status: 400 });
    }

    const id = await insertRowReturningId('daily_reports', {
      report_date: reportDate,
      content,
    });

    return NextResponse.json({ ok: true, id }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}
