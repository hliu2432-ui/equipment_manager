import type { CreateTodoInput, TodoPriority } from './dbClient';
import { insertRows } from './serverDb';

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

export async function createTodosFromRaw(
  raw: unknown,
): Promise<{ todos: CreateTodoInput[] } | { error: string }> {
  if (!Array.isArray(raw) || raw.length === 0) {
    return { error: '待办数据不能为空' };
  }

  if (raw.length > 500) {
    return { error: '单次最多生成 500 条待办' };
  }

  const createdAt = new Date().toISOString();
  const todos: CreateTodoInput[] = [];

  for (let index = 0; index < raw.length; index += 1) {
    const item = raw[index];
    if (!item || typeof item !== 'object') {
      return { error: `第 ${index + 1} 条数据格式不正确` };
    }

    const record = item as Record<string, unknown>;
    const title = typeof record.title === 'string' ? record.title.trim() : '';
    if (!title) {
      return { error: `第 ${index + 1} 条缺少任务标题` };
    }

    const dueDate = normalizeDueDate(record.due_date);
    if (dueDate === undefined) {
      return { error: `第 ${index + 1} 条截止日期格式应为 YYYY-MM-DD` };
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

  await insertRows('todos', todos);
  return { todos };
}
