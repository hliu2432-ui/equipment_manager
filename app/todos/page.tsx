'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import type { TodoRow, TodoStatus } from '@/lib/dbClient';

function todayLocal(): string {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60_000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}

function isOverdue(todo: TodoRow, today: string): boolean {
  if (todo.status !== 'pending' || !todo.due_date) return false;
  return todo.due_date.slice(0, 10) < today;
}

async function readError(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: unknown };
    if (typeof body.error === 'string' && body.error) return body.error;
  } catch {
    // ignore
  }
  return `请求失败（${response.status}）`;
}

export default function TodosPage() {
  const [todos, setTodos] = useState<TodoRow[]>([]);
  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [today, setToday] = useState('');

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setToday(todayLocal());
  }, []);

  const loadTodos = useCallback(async () => {
    try {
      const response = await fetch('/api/todos', { cache: 'no-store' });
      if (!response.ok) throw new Error(await readError(response));

      const data = (await response.json()) as TodoRow[];
      setTodos(Array.isArray(data) ? data : []);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : '待办加载失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadTodos();
  }, [loadTodos]);

  const pendingTodos = useMemo(
    () =>
      todos
        .filter((todo) => todo.status !== 'done')
        .sort((a, b) => (a.due_date ?? '9999-12-31').localeCompare(b.due_date ?? '9999-12-31')),
    [todos],
  );

  const doneTodos = useMemo(
    () =>
      todos
        .filter((todo) => todo.status === 'done')
        .sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? '')),
    [todos],
  );

  const handleAdd = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (adding) return;

    const nextTitle = title.trim();
    if (!nextTitle) {
      setError('请填写待办内容');
      return;
    }

    setAdding(true);
    setError(null);

    try {
      const response = await fetch('/api/todos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: nextTitle, due_date: dueDate || null }),
      });
      if (!response.ok) throw new Error(await readError(response));

      setTitle('');
      setDueDate('');
      await loadTodos();
    } catch (err) {
      setError(err instanceof Error ? err.message : '新增待办失败');
    } finally {
      setAdding(false);
    }
  };

  const toggleTodo = async (todo: TodoRow) => {
    const id = String(todo.id);
    if (busyId) return;

    setBusyId(id);
    setError(null);

    try {
      const nextStatus: TodoStatus = todo.status === 'done' ? 'pending' : 'done';
      const response = await fetch(`/api/todos/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (!response.ok) throw new Error(await readError(response));

      await loadTodos();
    } catch (err) {
      setError(err instanceof Error ? err.message : '更新待办失败');
    } finally {
      setBusyId(null);
    }
  };

  const removeTodo = async (todo: TodoRow) => {
    if (busyId) return;
    if (!window.confirm(`确定删除「${todo.title}」吗？`)) return;

    const id = String(todo.id);
    setBusyId(id);
    setError(null);

    try {
      const response = await fetch(`/api/todos/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (!response.ok) throw new Error(await readError(response));

      await loadTodos();
    } catch (err) {
      setError(err instanceof Error ? err.message : '删除待办失败');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <main className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">
              点检待办
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              记录设备点检事项，按截止日期跟踪进度。
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span className="rounded-full bg-amber-50 px-2.5 py-1 font-medium text-amber-700 ring-1 ring-inset ring-amber-200">
              未完成 {pendingTodos.length}
            </span>
            <span className="rounded-full bg-emerald-50 px-2.5 py-1 font-medium text-emerald-700 ring-1 ring-inset ring-emerald-200">
              已完成 {doneTodos.length}
            </span>
          </div>
        </div>

        <form
          onSubmit={(event) => void handleAdd(event)}
          className="mt-6 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="min-w-0 flex-1">
              <label htmlFor="todo-title" className="mb-1.5 block text-xs font-semibold text-slate-600">
                待办内容
              </label>
              <input
                id="todo-title"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="例如：检查 1# 储气罐安全阀"
                maxLength={200}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
              />
            </div>

            <div className="w-full sm:w-44">
              <label htmlFor="todo-due" className="mb-1.5 block text-xs font-semibold text-slate-600">
                截止日期
              </label>
              <input
                id="todo-due"
                type="date"
                value={dueDate}
                onChange={(event) => setDueDate(event.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 shadow-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
              />
            </div>

            <button
              type="submit"
              disabled={adding || !title.trim()}
              className="inline-flex h-[38px] items-center justify-center rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {adding ? '添加中…' : '添加待办'}
            </button>
          </div>
        </form>

        {error ? (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            <span className="mt-0.5">⚠</span>
            <p className="min-w-0 break-all">{error}</p>
          </div>
        ) : null}

        {loading ? (
          <div className="mt-6 space-y-3">
            {Array.from({ length: 4 }).map((_, index) => (
              <div
                key={index}
                className="h-16 animate-pulse rounded-xl border border-slate-200 bg-white"
              />
            ))}
          </div>
        ) : (
          <div className="mt-6 space-y-6">
            <section>
              <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-700">
                未完成
                <span className="text-xs font-normal text-slate-400">{pendingTodos.length}</span>
              </h2>

              {pendingTodos.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-200 bg-white px-4 py-8 text-center text-sm text-slate-400">
                  暂无未完成待办
                </p>
              ) : (
                <ul className="space-y-2">
                  {pendingTodos.map((todo) => {
                    const overdue = isOverdue(todo, today);
                    const busy = busyId === String(todo.id);

                    return (
                      <li
                        key={String(todo.id)}
                        className={`flex items-start gap-3 rounded-xl border p-4 shadow-sm transition ${
                          overdue
                            ? 'border-red-200 bg-red-50/70'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                        } ${busy ? 'opacity-60' : ''}`}
                      >
                        <input
                          type="checkbox"
                          checked={false}
                          disabled={busy}
                          onChange={() => void toggleTodo(todo)}
                          aria-label={`标记「${todo.title}」为已完成`}
                          className="mt-1 h-4 w-4 shrink-0 cursor-pointer rounded border-slate-300 accent-blue-600 disabled:cursor-not-allowed"
                        />

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p
                              className={`break-words text-sm font-medium ${
                                overdue ? 'text-red-700' : 'text-slate-900'
                              }`}
                            >
                              {todo.title}
                            </p>
                            {overdue ? (
                              <span className="rounded bg-red-100 px-1.5 py-0.5 text-[11px] font-semibold text-red-700">
                                已逾期
                              </span>
                            ) : null}
                          </div>

                          <p
                            className={`mt-1 text-xs ${
                              overdue ? 'font-medium text-red-600' : 'text-slate-400'
                            }`}
                          >
                            {todo.due_date ? `截止 ${todo.due_date.slice(0, 10)}` : '无截止日期'}
                          </p>
                        </div>

                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void removeTodo(todo)}
                          className="shrink-0 rounded-lg px-2 py-1 text-xs font-medium text-slate-400 transition hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          删除
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section>
              <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-700">
                已完成
                <span className="text-xs font-normal text-slate-400">{doneTodos.length}</span>
              </h2>

              {doneTodos.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-200 bg-white px-4 py-6 text-center text-sm text-slate-400">
                  暂无已完成待办
                </p>
              ) : (
                <ul className="space-y-2">
                  {doneTodos.map((todo) => {
                    const busy = busyId === String(todo.id);

                    return (
                      <li
                        key={String(todo.id)}
                        className={`flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm ${
                          busy ? 'opacity-60' : ''
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked
                          disabled={busy}
                          onChange={() => void toggleTodo(todo)}
                          aria-label={`将「${todo.title}」恢复为未完成`}
                          className="mt-1 h-4 w-4 shrink-0 cursor-pointer rounded border-slate-300 accent-blue-600 disabled:cursor-not-allowed"
                        />

                        <div className="min-w-0 flex-1">
                          <p className="break-words text-sm font-medium text-slate-400 line-through">
                            {todo.title}
                          </p>
                          <p className="mt-1 text-xs text-slate-400">
                            {todo.due_date ? `截止 ${todo.due_date.slice(0, 10)}` : '无截止日期'}
                          </p>
                        </div>

                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void removeTodo(todo)}
                          className="shrink-0 rounded-lg px-2 py-1 text-xs font-medium text-slate-400 transition hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          删除
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
