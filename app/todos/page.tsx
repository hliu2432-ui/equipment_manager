'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  getCurrentUserName,
  type Inspector,
  type TodoCycle,
  type TodoPriority,
  type TodoRow,
  type TodoStatus,
  type TodoTaskType,
} from '@/lib/dbClient';
import TodoChatDrawer from '@/components/TodoChatDrawer';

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

function parseInspectorName(value: string): string {
  const text = value.trim();
  if (!text) return '';
  if (text.includes('-')) return text.slice(text.indexOf('-') + 1).trim();
  return text;
}

function storedCurrentUserName(): string | null {
  if (typeof window === 'undefined') return null;
  for (const key of ['currentUserName', 'userName', 'dsh_user_name']) {
    const value = window.localStorage.getItem(key)?.trim();
    if (value) return parseInspectorName(value);
  }
  return null;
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
            {recurring ? '下次执行：' : '截止：'}
            {todo.due_date ? todo.due_date.slice(0, 10) : '未设置'}
          </span>
          <span className="text-slate-400">
            责任点检：{todo.assignee?.trim() ? parseInspectorName(todo.assignee) : '未分配'}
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
  const [inspectors, setInspectors] = useState<Inspector[]>([]);
  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [priority, setPriority] = useState<TodoPriority>('normal');
  const [activeInspectorId, setActiveInspectorId] = useState('');
  const [taskType, setTaskType] = useState<TodoTaskType>('single');
  const [cycle, setCycle] = useState<TodoCycle>('weekly');
  const [showDone, setShowDone] = useState(false);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [today, setToday] = useState('');
  const [showAddInspector, setShowAddInspector] = useState(false);
  const [newInspector, setNewInspector] = useState({
    name: '',
    employee_no: '',
    department: '',
  });
  const [savingInspector, setSavingInspector] = useState(false);
  const [inspectorError, setInspectorError] = useState<string | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setToday(todayLocal());
  }, []);

  const loadInspectors = useCallback(async () => {
    try {
      const response = await fetch('/api/inspectors', { cache: 'no-store' });
      if (!response.ok) return;
      const data = (await response.json()) as Inspector[];
      setInspectors(Array.isArray(data) ? data : []);
    } catch {
      // 点检员下拉加载失败不阻塞任务列表
    }
  }, []);

  const loadTodos = useCallback(async () => {
    try {
      const query = activeInspectorId
        ? `?inspector_id=${encodeURIComponent(activeInspectorId)}`
        : '';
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
  }, [activeInspectorId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadInspectors();
  }, [loadInspectors]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadTodos();
  }, [loadTodos]);

  const selectedInspector = useMemo(
    () => inspectors.find((item) => String(item.id) === activeInspectorId) ?? null,
    [inspectors, activeInspectorId],
  );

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

  const handleInspectorChange = (value: string) => {
    setActiveInspectorId(value);
    setLoading(true);
    setShowDone(false);
  };

  const handleTaskTypeChange = (nextType: TodoTaskType) => {
    setTaskType(nextType);
    if (nextType === 'recurring') {
      setDueDate(today || todayLocal());
    }
  };

  const handleCycleChange = (nextCycle: TodoCycle) => {
    setCycle(nextCycle);
  };

  const handleAdd = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (adding) return;

    const nextTitle = title.trim();
    if (!nextTitle) {
      setError('请填写待办内容');
      return;
    }

    let assigneeName = selectedInspector
      ? parseInspectorName(selectedInspector.name)
      : '';
    let inspectorId: string | number | null = selectedInspector?.id ?? null;

    if (!assigneeName) {
      const currentUser =
        (await getCurrentUserName()) ?? storedCurrentUserName();
      if (!currentUser) {
        setError('请先选择点检员');
        return;
      }
      assigneeName = parseInspectorName(currentUser);
      const matched = inspectors.find(
        (item) => parseInspectorName(item.name) === assigneeName,
      );
      inspectorId = matched?.id ?? null;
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
          assignee: assigneeName || null,
          inspector_id: inspectorId,
          task_type: taskType,
          cycle: taskType === 'recurring' ? cycle : null,
        }),
      });
      if (!response.ok) throw new Error(await readError(response));

      setTitle('');
      setDueDate('');
      setPriority('normal');
      setTaskType('single');
      setCycle('weekly');
      await Promise.all([loadTodos(), loadInspectors()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : '新增待办失败');
    } finally {
      setAdding(false);
    }
  };

  const handleAddInspector = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (savingInspector) return;

    const name = parseInspectorName(newInspector.name);
    if (!name) {
      setInspectorError('请填写点检员姓名');
      return;
    }

    setSavingInspector(true);
    setInspectorError(null);

    try {
      const response = await fetch('/api/inspectors', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          employee_no: newInspector.employee_no.trim() || null,
          department: newInspector.department.trim() || null,
        }),
      });
      if (!response.ok) throw new Error(await readError(response));

      const result = (await response.json()) as { id?: string | number };
      await loadInspectors();
      if (result.id !== undefined && result.id !== null) {
        setActiveInspectorId(String(result.id));
        setLoading(true);
        setShowDone(false);
      }
      setShowAddInspector(false);
      setNewInspector({ name: '', employee_no: '', department: '' });
    } catch (err) {
      setInspectorError(err instanceof Error ? err.message : '新增点检员失败');
    } finally {
      setSavingInspector(false);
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
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-0 flex-1 sm:max-w-xs">
              <label htmlFor="assignee-filter" className="mb-1.5 block text-xs font-semibold text-slate-600">
                点检员
              </label>
              <select
                id="assignee-filter"
                value={activeInspectorId}
                onChange={(event) => handleInspectorChange(event.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 shadow-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
              >
                <option value="">全部点检员</option>
                {inspectors.map((inspector) => (
                  <option key={String(inspector.id)} value={String(inspector.id)}>
                    {parseInspectorName(inspector.name)}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => {
                setNewInspector({ name: '', employee_no: '', department: '' });
                setInspectorError(null);
                setShowAddInspector(true);
              }}
              className="inline-flex h-[38px] items-center justify-center rounded-lg border border-blue-200 bg-blue-50 px-3 text-sm font-semibold text-blue-700 transition hover:bg-blue-100"
            >
              + 新增点检员
            </button>
          </div>

          <p className="mt-1.5 text-[11px] text-slate-400">
            选项来自 inspectors 表，仅显示姓名。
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

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_110px_140px_105px_auto] xl:items-end">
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
                {taskType === 'single' ? '截止日期' : '首次执行日期'}
              </label>
              <input
                id="todo-due"
                type="date"
                value={dueDate}
                onChange={(event) => setDueDate(event.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 shadow-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
              />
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

      {showAddInspector ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm"
            onClick={() => {
              if (!savingInspector) setShowAddInspector(false);
            }}
          />

          <form
            onSubmit={(event) => void handleAddInspector(event)}
            className="relative w-full max-w-md rounded-2xl bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">新增点检员</h2>
                <p className="mt-0.5 text-xs text-slate-400">写入 inspectors 表。</p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddInspector(false)}
                disabled={savingInspector}
                aria-label="关闭新增点检员"
                className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 disabled:opacity-50"
              >
                ✕
              </button>
            </div>

            <div className="space-y-4 p-5">
              <div>
                <label htmlFor="new-inspector-name" className="mb-1.5 block text-xs font-semibold text-slate-600">
                  姓名 <span className="text-red-500">*</span>
                </label>
                <input
                  id="new-inspector-name"
                  value={newInspector.name}
                  onChange={(event) =>
                    setNewInspector((previous) => ({ ...previous, name: event.target.value }))
                  }
                  autoFocus
                  placeholder="例如：刘虎"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                />
              </div>

              <div>
                <label htmlFor="new-inspector-employee" className="mb-1.5 block text-xs font-semibold text-slate-600">
                  工号
                </label>
                <input
                  id="new-inspector-employee"
                  value={newInspector.employee_no}
                  onChange={(event) =>
                    setNewInspector((previous) => ({
                      ...previous,
                      employee_no: event.target.value,
                    }))
                  }
                  placeholder="可选"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                />
              </div>

              <div>
                <label htmlFor="new-inspector-department" className="mb-1.5 block text-xs font-semibold text-slate-600">
                  部门
                </label>
                <input
                  id="new-inspector-department"
                  value={newInspector.department}
                  onChange={(event) =>
                    setNewInspector((previous) => ({
                      ...previous,
                      department: event.target.value,
                    }))
                  }
                  placeholder="可选"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                />
              </div>

              {inspectorError ? (
                <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                  {inspectorError}
                </p>
              ) : null}
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-100 px-5 py-4">
              <button
                type="button"
                onClick={() => setShowAddInspector(false)}
                disabled={savingInspector}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-60"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={savingInspector || !newInspector.name.trim()}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {savingInspector ? '保存中…' : '保存'}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      <TodoChatDrawer
        inspectorId={activeInspectorId}
        inspectorName={selectedInspector ? parseInspectorName(selectedInspector.name) : ''}
      />
    </div>
  );
}
