import { connection, NextResponse } from 'next/server';
import {
  createTodo,
  fetchInspectors,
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

export async function GET(request: Request) {
  await connection();

  try {
    const searchParams = new URL(request.url).searchParams;
    const inspectorId = searchParams.get('inspector_id')?.trim() ?? '';
    const assignee = searchParams.get('assignee')?.trim() ?? '';
    const todos = await fetchTodos();

    if (!inspectorId && !assignee) return NextResponse.json(todos);

    const keyword = assignee.toLowerCase();
    const inspectors = inspectorId ? await fetchInspectors() : [];
    const selectedName = inspectors.find((item) => String(item.id) === inspectorId)?.name;

    const filtered = todos.filter((todo) => {
      if (inspectorId) {
        if (String(todo.inspector_id ?? '') === inspectorId) return true;
        return Boolean(
          !todo.inspector_id &&
            selectedName &&
            todo.assignee?.trim().toLowerCase() === selectedName.toLowerCase(),
        );
      }
      return todo.assignee?.trim().toLowerCase() === keyword;
    });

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
      inspector_id?: unknown;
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

    const inspectorId =
      typeof body.inspector_id === 'string' && body.inspector_id.trim()
        ? body.inspector_id.trim()
        : typeof body.inspector_id === 'number'
          ? body.inspector_id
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
      taskType === 'recurring' && !dueDate ? formatLocalDate(new Date()) : dueDate;

    await createTodo({
      title,
      due_date: finalDueDate,
      status: 'pending',
      priority,
      assignee,
      inspector_id: inspectorId,
      task_type: taskType,
      cycle: taskType === 'recurring' ? cycle : null,
      created_at: new Date().toISOString(),
    });

    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}
