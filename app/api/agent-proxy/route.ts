import { connection, NextResponse } from 'next/server';
import type { CreateTodoInput, TodoPriority } from '@/lib/dbClient';
import { getDeviceStatus, type DeviceRow } from '@/lib/ledger';
import { insertRowReturningId, insertRows, selectRows, type RowValues } from '@/lib/serverDb';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Requested-With',
  'Access-Control-Max-Age': '86400',
} as const;

function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: CORS_HEADERS });
}

function errorDetails(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object') {
    const record = error as {
      message?: unknown;
      code?: unknown;
      details?: unknown;
      hint?: unknown;
    };
    const parts = [record.message, record.details, record.code, record.hint].filter(
      (item): item is string => typeof item === 'string' && item.trim().length > 0,
    );
    if (parts.length > 0) return parts.join(' | ');
  }
  return String(error);
}

function fail(error: unknown, status = 500) {
  const message = errorDetails(error);
  return json({ ok: false, error: message, detail: message }, status);
}

function textOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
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

function buildTodoInput(
  record: Record<string, unknown>,
  prefix = '',
): { todo: CreateTodoInput } | { error: string } {
  const title = typeof record.title === 'string' ? record.title.trim() : '';
  if (!title) return { error: `${prefix}title 不能为空` };

  const dueDate = normalizeDueDate(record.due_date);
  if (dueDate === undefined) {
    return { error: `${prefix}due_date 格式应为 YYYY-MM-DD` };
  }

  return {
    todo: {
      title,
      due_date: dueDate,
      status: 'pending',
      priority: normalizePriority(record.priority),
      assignee: textOrNull(record.assignee),
      task_type: 'single',
      cycle: null,
      created_at: new Date().toISOString(),
    },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(request: Request) {
  await connection();

  try {
    const url = new URL(request.url);
    const action = url.searchParams.get('action');

    if (action === 'query_ledger') {
      const status = (url.searchParams.get('status') ?? 'all').trim().toLowerCase();
      if (status !== 'expired' && status !== 'soon' && status !== 'all') {
        return fail(new Error('status 必须是 expired、soon 或 all'), 400);
      }

      const assignee = (
        url.searchParams.get('assignee') ??
        url.searchParams.get('inspector') ??
        ''
      ).trim();

      const rows = await selectRows<DeviceRow>('ledger');
      const filtered = rows.filter((row) => {
        if (status !== 'all' && getDeviceStatus(row).tone !== status) return false;
        if (assignee && (row.inspector?.trim() ?? '') !== assignee) return false;
        return true;
      });

      return json(filtered);
    }

    if (action === 'query_expired') {
      const rows = await selectRows<DeviceRow>('ledger');
      const expired = rows
        .filter((row) => getDeviceStatus(row).tone === 'expired')
        .map((row) => ({
          device_no: row.device_no,
          device_name: row.device_name,
          inspector: row.inspector,
          tank_date: row.tank_date,
          safety_valve_date: row.safety_valve_date,
          pressure_gauge_date: row.pressure_gauge_date,
        }));

      return json(expired);
    }

    return fail(
      new Error('未知 action，支持 query_ledger、query_expired'),
      400,
    );
  } catch (error) {
    return fail(error, 500);
  }
}

export async function POST(request: Request) {
  try {
    const url = new URL(request.url);
    const action = url.searchParams.get('action');
    const body: unknown = await request.json();

    if (action === 'create_todo') {
      if (!isRecord(body)) {
        return fail(new Error('请求体必须是 JSON 对象'), 400);
      }

      const built = buildTodoInput(body);
      if ('error' in built) return fail(new Error(built.error), 400);

      const id = await insertRowReturningId('todos', built.todo as unknown as RowValues);
      return json({ ok: true, id }, 201);
    }

    if (action === 'batch_create_todos') {
      const raw = Array.isArray(body)
        ? body
        : isRecord(body)
          ? body.todos ?? body.tasks
          : undefined;

      if (!Array.isArray(raw) || raw.length === 0) {
        return fail(new Error('任务数组不能为空'), 400);
      }

      if (raw.length > 500) {
        return fail(new Error('单次最多创建 500 条待办'), 400);
      }

      const todos: CreateTodoInput[] = [];

      for (let index = 0; index < raw.length; index += 1) {
        const item = raw[index];
        if (!isRecord(item)) {
          return fail(new Error(`第 ${index + 1} 条任务格式不正确`), 400);
        }

        const built = buildTodoInput(item, `第 ${index + 1} 条：`);
        if ('error' in built) return fail(new Error(built.error), 400);
        todos.push(built.todo);
      }

      await insertRows('todos', todos as unknown as RowValues[]);
      return json({ ok: true, count: todos.length }, 201);
    }

    if (action === 'write_daily_report') {
      if (!isRecord(body)) {
        return fail(new Error('请求体必须是 JSON 对象'), 400);
      }

      const content = textOrNull(body.content ?? body.text ?? body.report_content);
      if (!content) {
        return fail(new Error('日报内容不能为空'), 400);
      }

      const dateValue = body.date ?? body.report_date;
      const date = typeof dateValue === 'string' ? dateValue.trim() : '';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        return fail(new Error('date 格式应为 YYYY-MM-DD'), 400);
      }

      const id = await insertRowReturningId('daily_reports', {
        report_date: date,
        content,
      });
      return json({ ok: true, id }, 201);
    }

    return fail(
      new Error('未知 action，支持 create_todo、batch_create_todos、write_daily_report'),
      400,
    );
  } catch (error) {
    return fail(error, 500);
  }
}
