'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import type {
  TodoCycle,
  TodoPriority,
  TodoRow,
  TodoStatus,
  TodoTaskType,
} from '@/lib/dbClient';

const PRIORITY_META: Record<TodoPriority, { label: string; dot: string; badge: string }> = {
  urgent: { label: '紧急', dot: 'bg-red-500', badge: 'bg-red-50 text-red-700' },
  important: { label: '重要', dot: 'bg-amber-500', badge: 'bg-amber-50 text-amber-700' },
  normal: { label: '普通', dot: 'bg-emerald-500', badge: 'bg-emerald-50 text-emerald-700' },
};

const PRIORITY_ORDER: Record<TodoPriority, number> = {
  urgent: 0,
  important: 1,
  normal: 2,
};

const CYCLE_META: Record<TodoCycle, string> = {
  daily: '每天',
  weekly: '每周',
  monthly: '每月',
  yearly: '每年',
};

function todayLocal(): string {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60_000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}

function addCycleDate(base: string, cycle: TodoCycle): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(base);
  const date = match
    ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12)
    : new Date();

  date.setHours(12, 0, 0, 0);
  if (cycle === 'daily') date.setDate(date.getDate() + 1);
  else if (cycle === 'weekly') date.setDate(date.getDate() + 7);
  else if (cycle === 'yearly') date.setFullYear(date.getFullYear() + 1);
  else date.setMonth(date.getMonth() + 1);

  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 10);
}

function priorityOf(todo: TodoRow): TodoPriority {
  return todo.priority === 'urgent' || todo.priority === 'important' || todo.priority === 'normal'
    ? todo.priority
    : 'normal';
}

function isOverdue(todo: TodoRow, today: string): boolean {
  if (todo.status !== 'pending' || !todo.due_date) return false;
  return todo.due_date.slice(0, 10) < today;
}

function cycleOf(todo: TodoRow): TodoCycle | null {
  return todo.cycle === 'daily' ||
    todo.cycle === 'weekly' ||
    todo.cycle === 'monthly' ||
    todo.cycle === 'yearly'
    ? todo.cycle
    : null;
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

function TaskItem({
  todo,
  today,
  busy,
  onToggle,
  onDelete,
}: {
  todo: TodoRow;
  today: string;
  busy: boolean;
  onToggle: (todo: TodoRow) => void;
  onDelete: (todo: TodoRow) => void;
}) {
  const done = todo.status === 'done';
  const overdue = isOverdue(todo, today);
  const priority = priorityOf(todo);
  const meta = PRIORITY_META[priority];
  const recurring = todo.task_type === 'recurring';
  const cycle = cycleOf(todo);

  return (
    <li
      className={`flex items-start gap-3 rounded-xl border p-4 shadow-sm transition ${
        done
          ? 'border-slate-200 bg-white'
          : overdue
            ? 'border-red-200 bg-red-50/70'
            : 'border-slate-200 bg-white hover:border-slate-300'
      } ${busy ? 'opacity-60' : ''}`}
    >
      <input
        type="checkbox"
        checked={done}
        disabled={busy}
        onChange={() => onToggle(todo)}
        aria-label={done ? `将「${todo.title}」恢复为未完成` : `完成「${todo.title}」`}
        className="mt-1 h-4 w-4 shrink-0 cursor-pointer rounded border-slate-300 accent-blue-600 disabled:cursor-not-allowed"
      />

      <span
        className={`mt-[7px] h-2.5 w-2.5 shrink-0 rounded-full ${meta.dot}`}
        title={`优先级：${meta.label}`}
        aria-label={`优先级：${meta.label}`}
      />

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p
            className={`break-words text-sm font-medium ${
              done
                ? 'text-slate-400 line-through'
                : overdue
                  ? 'text-red-700'
                  : 'text-slate-900'
            }`}
          >
            {todo.title}
          </p>

          <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${meta.badge}`}>
            {meta.label}
          </span>

          {recurring ? (
            <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[11px] font-medium text-blue-600">
              定时 · {cycle ? CYCLE_META[cycle] : '每周'}
            </span>
          ) : null}

          {overdue ? (
            <span className="rounded bg-red-100 px-1.5 py-0.5 text-[11px] font-semibold text-red-700">
              已逾期
            </span>
          ) : null}
        </div>

        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          <span className={overdue ? 'font-medium text-red-600' : 'text-slate-400'}>
            {recurring ? '下次执行' : '截止'}{' '}
            {todo.due_date ? todo.due_date.slice(0, 10) : '未设置'}
          </span>
          <span className="text-slate-400">
            责任点检：{todo.assignee?.trim() ? todo.assignee : '未分配'}
          </span>
        </div>
      </div>

      <button
        type="button"
        disabled={busy}
        onClick={() => onDelete(todo)}
        className="shrink-0 rounded-lg px-2 py-1 text-xs font-medium text-slate-400 transition hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-50"
      >
        删除
      </button>
    </li>
  );
}

export default function TodosPage() {
  const [todos, setTodos] = useState<TodoRow[]>([]);
  const [assigneeOptions, setAssigneeOptions] = useState<string[]>([]);
  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [priority, setPriority] = useState<TodoPriority>('normal');
  const [assignee, setAssignee] = useState('');
  const [activeAssignee, setActiveAssignee] = useState('');
  const [taskType, setTaskType] = useState<TodoTaskType>('single');
  const [cycle, setCycle] = useState<TodoCycle>('weekly');
  const [showDone, setShowDone] = useState(false);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [today, setToday] = useState('');

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setToday(todayLocal());
  }, []);

  const loadAssignees = useCallback(async () => {
    try {
      const response = await fetch('/api/todos/assignees', { cache: 'no-store' });
      if (!response.ok) return;
      const data = (await response.json()) as string[];
      setAssigneeOptions(Array.isArray(data) ? data : []);
    } catch {
      // 点检员下拉加载失败不阻塞任务列表
    }
  }, []);

  const loadTodos = useCallback(async () => {
    try {
      const query = activeAssignee ? `?assignee=${encodeURIComponent(activeAssignee)}` : '';
      const response = await fetch(`/api/todos${query}`, { cache: 'no-store' });
      if (!response.ok) throw new Error(await readError(response));

      const data = (await response.json()) as TodoRow[];
      setTodos(Array.isArray(data) ? data : []);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : '待办加载失败');
    } finally {
      setLoading(false);
    }
  }, [activeAssignee]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadAssignees();
  }, [loadAssignees]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadTodos();
  }, [loadTodos]);

  const pendingTodos = useMemo(
    () =>
      todos
        .filter((todo) => todo.status !== 'done')
        .sort((a, b) => {
          const byDue = (a.due_date ?? '9999-12-31').localeCompare(b.due_date ?? '9999-12-31');
          if (byDue !== 0) return byDue;
          return PRIORITY_ORDER[priorityOf(a)] - PRIORITY_ORDER[priorityOf(b)];
        }),
    [todos],
  );

  const doneTodos = useMemo(
    () =>
      todos
        .filter((todo) => todo.status === 'done')
        .sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? '')),
    [todos],
  );

  const handleAssigneeChange = (value: string) => {
    setActiveAssignee(value);
    setLoading(true);
    setShowDone(false);
  };

  const handleTaskTypeChange = (nextType: TodoTaskType) => {
    setTaskType(nextType);
    if (nextType === 'recurring') {
      setDueDate(addCycleDate(today || todayLocal(), cycle));
    }
  };

  const handleCycleChange = (nextCycle: TodoCycle) => {
    setCycle(nextCycle);
    setDueDate(addCycleDate(today || todayLocal(), nextCycle));
  };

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
        body: JSON.stringify({
          title: nextTitle,
          due_date: dueDate || null,
          priority,
          assignee: assignee.trim() || activeAssignee || null,
          task_type: taskType,
          cycle: taskType === 'recurring' ? cycle : null,
        }),
      });
      if (!response.ok) throw new Error(await readError(response));

      setTitle('');
      setDueDate('');
      setPriority('normal');
      setAssignee('');
      setTaskType('single');
      setCycle('weekly');
      await Promise.all([loadTodos(), loadAssignees()]);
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

      await Promise.all([loadTodos(), loadAssignees()]);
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
            <p className="mt-1 text-sm text-slate-500">按点检员和优先级跟踪任务。</p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="rounded-full bg-amber-50 px-2.5 py-1 font-medium text-amber-700 ring-1 ring-inset ring-amber-200">
              未完成 {pendingTodos.length}
            </span>
            <span className="rounded-full bg-emerald-50 px-2.5 py-1 font-medium text-emerald-700 ring-1 ring-inset ring-emerald-200">
              已完成 {doneTodos.length}
            </span>
          </div>
        </div>

        <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <label htmlFor="assignee-filter" className="mb-1.5 block text-xs font-semibold text-slate-600">
            点检员
          </label>
          <select
            id="assignee-filter"
            value={activeAssignee}
            onChange={(event) => handleAssigneeChange(event.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 shadow-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100 sm:max-w-xs"
          >
            <option value="">全部点检员</option>
            {assigneeOptions.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
          <p className="mt-1.5 text-[11px] text-slate-400">
            选项来自 todos 表中已有的责任点检名字。
          </p>
        </div>

        <form
          onSubmit={(event) => void handleAdd(event)}
          className="mt-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"
        >
          <div className="mb-4 inline-flex rounded-lg bg-slate-100 p-1">
            {[
              { key: 'single' as const, label: '单次任务' },
              { key: 'recurring' as const, label: '定时任务' },
            ].map((item) => {
              const active = taskType === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => handleTaskTypeChange(item.key)}
                  aria-pressed={active}
                  className={`rounded-md px-3 py-1.5 text-sm font-medium transition ${
                    active ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_110px_140px_105px_120px_auto] xl:items-end">
            <div className="min-w-0">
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

            {taskType === 'recurring' ? (
              <div>
                <label htmlFor="todo-cycle" className="mb-1.5 block text-xs font-semibold text-slate-600">
                  重复周期
                </label>
                <select
                  id="todo-cycle"
                  value={cycle}
                  onChange={(event) => handleCycleChange(event.target.value as TodoCycle)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 shadow-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                >
                  <option value="daily">每天</option>
                  <option value="weekly">每周</option>
                  <option value="monthly">每月</option>
                  <option value="yearly">每年</option>
                </select>
              </div>
            ) : null}

            <div>
              <label htmlFor="todo-due" className="mb-1.5 block text-xs font-semibold text-slate-600">
                {taskType === 'single' ? '截止日期' : '下次执行'}
              </label>
              <input
                id="todo-due"
                type="date"
                value={dueDate}
                readOnly={taskType === 'recurring' && cycle !== 'yearly'}
                onChange={(event) => setDueDate(event.target.value)}
                className={`w-full rounded-lg border px-3 py-2 text-sm shadow-sm outline-none transition ${
                  taskType === 'recurring' && cycle !== 'yearly'
                    ? 'border-slate-200 bg-slate-50 text-slate-600'
                    : 'border-slate-200 bg-white text-slate-700 focus:border-blue-500 focus:ring-4 focus:ring-blue-100'
                }`}
              />
              {taskType === 'recurring' && cycle !== 'yearly' ? (
                <p className="mt-1 text-[11px] text-slate-400">按重复周期自动推算</p>
              ) : taskType === 'recurring' && cycle === 'yearly' ? (
                <p className="mt-1 text-[11px] text-slate-400">可手动调整首次执行日期</p>
              ) : null}
            </div>

            <div>
              <label htmlFor="todo-priority" className="mb-1.5 block text-xs font-semibold text-slate-600">
                优先级
              </label>
              <select
                id="todo-priority"
                value={priority}
                onChange={(event) => setPriority(event.target.value as TodoPriority)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 shadow-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
              >
                <option value="urgent">🔴 紧急</option>
                <option value="important">🟡 重要</option>
                <option value="normal">🟢 普通</option>
              </select>
            </div>

            <div>
              <label htmlFor="todo-assignee" className="mb-1.5 block text-xs font-semibold text-slate-600">
                责任点检
              </label>
              <input
                id="todo-assignee"
                value={assignee}
                onChange={(event) => setAssignee(event.target.value)}
                placeholder={activeAssignee || '可选'}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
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
                className="h-20 animate-pulse rounded-xl border border-slate-200 bg-white"
              />
            ))}
          </div>
        ) : (
          <div className="mt-6 space-y-5">
            <section>
              <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-700">
                未完成
                <span className="text-xs font-normal text-slate-400">{pendingTodos.length}</span>
              </h2>

              {pendingTodos.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-emerald-200 bg-white px-6 py-14 text-center shadow-sm">
                  <span className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-50 text-emerald-500">
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={1.7}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="h-8 w-8"
                      aria-hidden="true"
                    >
                      <path d="M9 11.5 11.5 14l4.5-5" />
                      <path d="M5 4h14a1 1 0 0 1 1 1v15l-3-2-3 2-3-2-3 2-3-2V5a1 1 0 0 1 1-1Z" />
                    </svg>
                  </span>
                  <p className="mt-4 text-sm font-semibold text-slate-700">太棒了，暂无待办任务</p>
                  <p className="mt-1 text-xs text-slate-400">点击上方「添加待办」创建第一条任务。</p>
                </div>
              ) : (
                <ul className="space-y-2">
                  {pendingTodos.map((todo) => (
                    <TaskItem
                      key={String(todo.id)}
                      todo={todo}
                      today={today}
                      busy={busyId === String(todo.id)}
                      onToggle={(item) => void toggleTodo(item)}
                      onDelete={(item) => void removeTodo(item)}
                    />
                  ))}
                </ul>
              )}
            </section>

            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <button
                type="button"
                onClick={() => setShowDone((previous) => !previous)}
                aria-expanded={showDone}
                className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-slate-50"
              >
                <span className="flex items-center gap-2 text-sm font-semibold text-slate-700">
                  已完成
                  <span className="text-xs font-normal text-slate-400">{doneTodos.length}</span>
                </span>
                <span className="text-xs font-medium text-blue-600">
                  {showDone ? '收起 ▲' : '展开 ▼'}
                </span>
              </button>

              {showDone ? (
                <div className="border-t border-slate-100 p-3">
                  {doneTodos.length === 0 ? (
                    <p className="px-2 py-6 text-center text-xs text-slate-400">暂无已完成任务</p>
                  ) : (
                    <ul className="space-y-2">
                      {doneTodos.map((todo) => (
                        <TaskItem
                          key={String(todo.id)}
                          todo={todo}
                          today={today}
                          busy={busyId === String(todo.id)}
                          onToggle={(item) => void toggleTodo(item)}
                          onDelete={(item) => void removeTodo(item)}
                        />
                      ))}
                    </ul>
                  )}
                </div>
              ) : null}
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
