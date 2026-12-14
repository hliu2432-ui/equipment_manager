import { NextResponse } from 'next/server';
import {
  deleteTodo,
  fetchTodos,
  updateTodo,
  updateTodoStatus,
  type TodoCycle,
  type TodoStatus,
} from '@/lib/dbClient';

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

function formatLocalDate(date: Date): string {
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 10);
}

function nextCycleDate(base: string, cycle: TodoCycle): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(base);
  const date = match
    ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12)
    : new Date();

  date.setHours(12, 0, 0, 0);
  if (cycle === 'daily') date.setDate(date.getDate() + 1);
  else if (cycle === 'weekly') date.setDate(date.getDate() + 7);
  else if (cycle === 'yearly') date.setFullYear(date.getFullYear() + 1);
  else date.setMonth(date.getMonth() + 1);

  return formatLocalDate(date);
}

function cycleOf(value: unknown): TodoCycle {
  return value === 'daily' ||
    value === 'weekly' ||
    value === 'monthly' ||
    value === 'yearly'
    ? value
    : 'weekly';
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

    const status = body.status as TodoStatus;

    if (status === 'done') {
      const todos = await fetchTodos();
      const todo = todos.find((item) => String(item.id) === String(id));

      if (!todo) {
        return NextResponse.json({ error: '待办不存在' }, { status: 404 });
      }

      if (todo.task_type === 'recurring') {
        const today = formatLocalDate(new Date());
        const due = todo.due_date?.slice(0, 10) ?? '';
        const base = due > today ? due : today;
        const nextDue = nextCycleDate(base, cycleOf(todo.cycle));

        await updateTodo(id, { status: 'pending', due_date: nextDue });

        return NextResponse.json({
          ok: true,
          recurring: true,
          due_date: nextDue,
        });
      }
    }

    await updateTodoStatus(id, status);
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
