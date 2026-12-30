import { NextResponse } from 'next/server';
import { createProjectsFromRaw } from '@/lib/projectBatch';

function errorMessageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  return '批量导入检修项目失败';
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { projects?: unknown } | unknown[];
    const raw = Array.isArray(body) ? body : body?.projects;
    const result = await createProjectsFromRaw(raw);

    if ('error' in result) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }

    return NextResponse.json({ ok: true, count: result.projects.length }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}
