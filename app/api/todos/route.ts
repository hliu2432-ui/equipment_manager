import { connection, NextResponse } from 'next/server';
import { createTodo, fetchTodos } from '@/lib/dbClient';

function errorMessageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  return '待办操作失败';
}

function normalizeDueDate(value: unknown): string | null | undefined {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') return undefined;

  const text = value.trim();
  if (!text) return null;
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : undefined;
}

export async function GET() {
  await connection();

  try {
    const todos = await fetchTodos();
    return NextResponse.json(todos);
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      title?: unknown;
      due_date?: unknown;
    };

    const title = typeof body.title === 'string' ? body.title.trim() : '';
    if (!title) {
      return NextResponse.json({ error: '待办标题不能为空' }, { status: 400 });
    }

    const dueDate = normalizeDueDate(body.due_date);
    if (dueDate === undefined) {
      return NextResponse.json({ error: '截止日期格式应为 YYYY-MM-DD' }, { status: 400 });
    }

    await createTodo({
      title,
      due_date: dueDate,
      status: 'pending',
      created_at: new Date().toISOString(),
    });

    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}
