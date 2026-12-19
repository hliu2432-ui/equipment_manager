import { connection, NextResponse } from 'next/server';
import { fetchInspectors } from '@/lib/dbClient';

export async function GET() {
  await connection();

  try {
    const inspectors = await fetchInspectors();
    inspectors.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
    return NextResponse.json(inspectors);
  } catch (error) {
    const message = error instanceof Error ? error.message : '点检员加载失败';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
