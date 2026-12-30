import { NextResponse } from 'next/server';
import type { TodoStatus } from '@/lib/dbClient';
import { deleteRowById } from '@/lib/serverDb';
import { updateTodoByStatus } from '@/lib/todoServer';

type RouteContext = {
  params: Promise<{ id: string }>;
};

function errorMessageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  return '待办操作失败';
}

export async function PATCH(request: Request, { params }: RouteContext) {
  try {
    const { id } = await params;
    if (!id) {
      return NextResponse.json({ error: '缺少待办 id' }, { status: 400 });
    }

    const body = (await request.json()) as { status?: unknown };
    if (body.status !== 'pending' && body.status !== 'done') {
      return NextResponse.json({ error: 'status 必须是 pending 或 done' }, { status: 400 });
    }

    const result = await updateTodoByStatus(id, body.status as TodoStatus);
    if ('notFound' in result) {
      return NextResponse.json({ error: '待办不存在' }, { status: 404 });
    }

    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}

export async function DELETE(_request: Request, { params }: RouteContext) {
  try {
    const { id } = await params;
    if (!id) {
      return NextResponse.json({ error: '缺少待办 id' }, { status: 400 });
    }

    await deleteRowById('todos', id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}
