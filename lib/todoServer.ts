import type { TodoCycle, TodoRow, TodoStatus } from './dbClient';
import { selectRows, updateRowById } from './serverDb';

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

export type TodoStatusUpdateResult =
  | { ok: true; recurring?: true; due_date?: string }
  | { notFound: true };

export async function updateTodoByStatus(
  id: string | number,
  status: TodoStatus,
): Promise<TodoStatusUpdateResult> {
  if (status === 'done') {
    const todos = await selectRows<TodoRow>('todos');
    const todo = todos.find((item) => String(item.id) === String(id));

    if (!todo) return { notFound: true };

    if (todo.task_type === 'recurring') {
      const today = formatLocalDate(new Date());
      const due = todo.due_date?.slice(0, 10) ?? '';
      const base = due || today;
      const nextDue = nextCycleDate(base, cycleOf(todo.cycle));

      await updateRowById('todos', id, { status: 'pending', due_date: nextDue });
      return { ok: true, recurring: true, due_date: nextDue };
    }
  }

  await updateRowById('todos', id, { status });
  return { ok: true };
}
