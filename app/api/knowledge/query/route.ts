import { connection, NextResponse } from 'next/server';
import { searchKnowledge } from '@/lib/knowledge';

function errorMessageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  return '知识库检索失败';
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { question?: unknown };
    const question = typeof body.question === 'string' ? body.question.trim() : '';

    if (!question) {
      return NextResponse.json({ error: 'question 不能为空' }, { status: 400 });
    }

    const hits = await searchKnowledge(question);
    return NextResponse.json(hits);
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}

export async function GET(request: Request) {
  await connection();

  try {
    const question = new URL(request.url).searchParams.get('question')?.trim() ?? '';

    if (!question) {
      return NextResponse.json({ error: 'question 不能为空' }, { status: 400 });
    }

    const hits = await searchKnowledge(question);
    return NextResponse.json(hits);
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}
