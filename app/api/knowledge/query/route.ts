import { connection, NextResponse } from 'next/server';
import { kbPath, proxyKbJson } from '@/lib/kbService';

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { question?: unknown };
    const question = typeof body.question === 'string' ? body.question.trim() : '';

    if (!question) {
      return NextResponse.json({ error: 'question 不能为空' }, { status: 400 });
    }

    return proxyKbJson(kbPath('query'), {
      method: 'POST',
      body: { question },
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : '请求格式错误' },
      { status: 400 },
    );
  }
}

export async function GET(request: Request) {
  await connection();

  const question = new URL(request.url).searchParams.get('question')?.trim() ?? '';
  if (!question) {
    return NextResponse.json({ error: 'question 不能为空' }, { status: 400 });
  }

  return proxyKbJson(kbPath('query'), {
    method: 'POST',
    body: { question },
  });
}
