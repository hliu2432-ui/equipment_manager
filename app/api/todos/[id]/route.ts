import { NextResponse } from 'next/server';
import { deleteTodo, updateTodoStatus, type TodoStatus } from '@/lib/dbClient';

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

    await updateTodoStatus(id, body.status as TodoStatus);
    return NextResponse.json({ ok: true });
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

    await deleteTodo(id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}
