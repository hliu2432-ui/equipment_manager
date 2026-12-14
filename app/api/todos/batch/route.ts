import { NextResponse } from 'next/server';
import { createTodos, type CreateTodoInput, type TodoPriority } from '@/lib/dbClient';

function errorMessageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  return '批量生成待办失败';
}

function normalizeDueDate(value: unknown): string | null | undefined {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') return undefined;

  const text = value.trim();
  if (!text) return null;
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : undefined;
}

function normalizePriority(value: unknown): TodoPriority {
  return value === 'urgent' || value === 'important' || value === 'normal'
    ? value
    : 'normal';
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { todos?: unknown } | unknown[];
    const raw = Array.isArray(body) ? body : body?.todos;

    if (!Array.isArray(raw) || raw.length === 0) {
      return NextResponse.json({ error: '待办数据不能为空' }, { status: 400 });
    }

    if (raw.length > 500) {
      return NextResponse.json({ error: '单次最多生成 500 条待办' }, { status: 400 });
    }

    const createdAt = new Date().toISOString();
    const todos: CreateTodoInput[] = [];

    for (let index = 0; index < raw.length; index += 1) {
      const item = raw[index];
      if (!item || typeof item !== 'object') {
        return NextResponse.json({ error: `第 ${index + 1} 条数据格式不正确` }, { status: 400 });
      }

      const record = item as Record<string, unknown>;
      const title = typeof record.title === 'string' ? record.title.trim() : '';
      if (!title) {
        return NextResponse.json({ error: `第 ${index + 1} 条缺少任务标题` }, { status: 400 });
      }

      const dueDate = normalizeDueDate(record.due_date);
      if (dueDate === undefined) {
        return NextResponse.json(
          { error: `第 ${index + 1} 条截止日期格式应为 YYYY-MM-DD` },
          { status: 400 },
        );
      }

      const assignee =
        typeof record.assignee === 'string' && record.assignee.trim()
          ? record.assignee.trim()
          : null;

      todos.push({
        title,
        due_date: dueDate,
        status: 'pending',
        priority: normalizePriority(record.priority),
        assignee,
        created_at: createdAt,
      });
    }

    await createTodos(todos);
    return NextResponse.json({ ok: true, count: todos.length }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}
