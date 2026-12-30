import { connection, NextResponse } from 'next/server';
import type {
  Inspector,
  TodoCycle,
  TodoPriority,
  TodoRow,
  TodoStatus,
  TodoTaskType,
} from '@/lib/dbClient';
import {
  deleteRowById,
  insertRowReturningId,
  selectRows,
  updateRowById,
  type RowValues,
} from '@/lib/serverDb';
import { createTodosFromRaw } from '@/lib/todoBatch';
import { updateTodoByStatus } from '@/lib/todoServer';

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

function normalizePriority(value: unknown): TodoPriority {
  return value === 'urgent' || value === 'important' || value === 'normal'
    ? value
    : 'normal';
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
    const todos = await selectRows<TodoRow>('todos');

    if (!inspectorId && !assignee) return NextResponse.json(todos);

    const keyword = assignee.toLowerCase();
    const inspectors = inspectorId
      ? await selectRows<Inspector>('inspectors')
      : [];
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
    const body = (await request.json()) as unknown;
    const record =
      body && typeof body === 'object' && !Array.isArray(body)
        ? (body as Record<string, unknown>)
        : null;
    const rawBatch = Array.isArray(body)
      ? body
      : record && Array.isArray(record.todos)
        ? record.todos
        : null;

    if (rawBatch) {
      const result = await createTodosFromRaw(rawBatch);
      if ('error' in result) {
        return NextResponse.json({ error: result.error }, { status: 400 });
      }
      return NextResponse.json({ ok: true, count: result.todos.length }, { status: 201 });
    }

    if (!record) {
      return NextResponse.json({ error: '请求体必须是对象' }, { status: 400 });
    }

    const title = typeof record.title === 'string' ? record.title.trim() : '';
    if (!title) {
      return NextResponse.json({ error: '待办标题不能为空' }, { status: 400 });
    }

    const dueDate = normalizeDueDate(record.due_date);
    if (dueDate === undefined) {
      return NextResponse.json({ error: '截止日期格式应为 YYYY-MM-DD' }, { status: 400 });
    }

    const priority = normalizePriority(record.priority);
    const assignee =
      typeof record.assignee === 'string' && record.assignee.trim()
        ? record.assignee.trim()
        : null;

    const inspectorId =
      typeof record.inspector_id === 'string' && record.inspector_id.trim()
        ? record.inspector_id.trim()
        : typeof record.inspector_id === 'number'
          ? record.inspector_id
          : null;

    const taskType: TodoTaskType = record.task_type === 'recurring' ? 'recurring' : 'single';
    const cycle: TodoCycle =
      record.cycle === 'daily' ||
      record.cycle === 'weekly' ||
      record.cycle === 'monthly' ||
      record.cycle === 'yearly'
        ? record.cycle
        : 'weekly';

    const finalDueDate =
      taskType === 'recurring' && !dueDate ? formatLocalDate(new Date()) : dueDate;

    const id = await insertRowReturningId('todos', {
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

    return NextResponse.json({ ok: true, id }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const id = new URL(request.url).searchParams.get('id')?.trim() ?? '';
    if (!id) {
      return NextResponse.json({ error: '缺少待办 id' }, { status: 400 });
    }

    const body = (await request.json()) as unknown;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: '请求体必须是对象' }, { status: 400 });
    }

    const record = body as Record<string, unknown>;
    const keys = Object.keys(record);
    const isStatusOnly = keys.length === 1 && keys[0] === 'status';

    if (isStatusOnly) {
      if (record.status !== 'pending' && record.status !== 'done') {
        return NextResponse.json({ error: 'status 必须是 pending 或 done' }, { status: 400 });
      }

      const result = await updateTodoByStatus(id, record.status as TodoStatus);
      if ('notFound' in result) {
        return NextResponse.json({ error: '待办不存在' }, { status: 404 });
      }
      return NextResponse.json(result);
    }

    if (keys.length === 0) {
      return NextResponse.json({ error: '没有可更新的字段' }, { status: 400 });
    }

    await updateRowById('todos', id, record as RowValues);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const id = new URL(request.url).searchParams.get('id')?.trim() ?? '';
    if (!id) {
      return NextResponse.json({ error: '缺少待办 id' }, { status: 400 });
    }

    await deleteRowById('todos', id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}
