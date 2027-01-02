import { connection, NextResponse } from 'next/server';
import type { BasicArea } from '@/lib/basicTypes';
import { selectRows } from '@/lib/serverDb';

function errorMessageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  return '基础管理区域加载失败';
}

export async function GET() {
  await connection();

  try {
    const areas = await selectRows<BasicArea>('run_basic_area');
    areas.sort((a, b) =>
      (a.area_name ?? '').localeCompare(b.area_name ?? '', 'zh-CN'),
    );
    return NextResponse.json(areas);
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}
