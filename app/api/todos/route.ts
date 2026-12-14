import { connection, NextResponse } from 'next/server';
import {
  createTodo,
  fetchTodos,
  type TodoCycle,
  type TodoPriority,
  type TodoTaskType,
} from '@/lib/dbClient';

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

function formatLocalDate(date: Date): string {
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 10);
}

function nextCycleDate(base: string | null, cycle: TodoCycle): string {
  const match = base ? /^(\d{4})-(\d{2})-(\d{2})/.exec(base) : null;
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

export async function GET(request: Request) {
  await connection();

  try {
    const assignee = new URL(request.url).searchParams.get('assignee')?.trim() ?? '';
    const todos = await fetchTodos();

    if (!assignee) return NextResponse.json(todos);

    const keyword = assignee.toLowerCase();
    const filtered = todos.filter(
      (todo) => todo.assignee?.trim().toLowerCase() === keyword,
    );

    return NextResponse.json(filtered);
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      title?: unknown;
      due_date?: unknown;
      assignee?: unknown;
      priority?: unknown;
      task_type?: unknown;
      cycle?: unknown;
    };

    const title = typeof body.title === 'string' ? body.title.trim() : '';
    if (!title) {
      return NextResponse.json({ error: '待办标题不能为空' }, { status: 400 });
    }

    const dueDate = normalizeDueDate(body.due_date);
    if (dueDate === undefined) {
      return NextResponse.json({ error: '截止日期格式应为 YYYY-MM-DD' }, { status: 400 });
    }

    const priority: TodoPriority =
      body.priority === 'urgent' || body.priority === 'important' || body.priority === 'normal'
        ? body.priority
        : 'normal';

    const assignee =
      typeof body.assignee === 'string' && body.assignee.trim()
        ? body.assignee.trim()
        : null;

    const taskType: TodoTaskType = body.task_type === 'recurring' ? 'recurring' : 'single';
    const cycle: TodoCycle =
      body.cycle === 'daily' ||
      body.cycle === 'weekly' ||
      body.cycle === 'monthly' ||
      body.cycle === 'yearly'
        ? body.cycle
        : 'weekly';

    const finalDueDate =
      taskType === 'recurring' && !dueDate ? nextCycleDate(null, cycle) : dueDate;

    await createTodo({
      title,
      due_date: finalDueDate,
      status: 'pending',
      priority,
      assignee,
      task_type: taskType,
      cycle: taskType === 'recurring' ? cycle : null,
      created_at: new Date().toISOString(),
    });

    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}
