'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import type { MaintenanceProject } from '@/lib/dbClient';
import { parseDelimited } from '@/lib/importLedger';
import { parseProjectTable } from '@/lib/projectImport';
import { parseWorkbookToTable } from '@/lib/xlsxImport';
import Toast, { type ToastMessage } from '@/components/Toast';

type PageTab = 'dashboard' | 'balance' | 'all';

type ProjectForm = {
  order_no: string;
  project_name: string;
  project_category: string;
  is_high_risk_work: boolean;
  inspector: string;
  contractor: string;
  week_days: string;
  labor_main: string;
  labor_sub: string;
  total_labor: string;
  cost: string;
  risk_level: string;
  remark: string;
  week_range: string;
};

const EMPTY_FORM: ProjectForm = {
  order_no: '',
  project_name: '',
  project_category: '其他',
  is_high_risk_work: false,
  inspector: '',
  contractor: '',
  week_days: '',
  labor_main: '',
  labor_sub: '',
  total_labor: '',
  cost: '',
  risk_level: '',
  remark: '',
  week_range: '',
};

const TABS: Array<{ key: PageTab; label: string }> = [
  { key: 'dashboard', label: '项目看板' },
  { key: 'balance', label: '周计划平衡' },
  { key: 'all', label: '全部项目' },
];

const WEEKDAY_OPTIONS = [
  { value: '1', label: '周一' },
  { value: '2', label: '周二' },
  { value: '3', label: '周三' },
  { value: '4', label: '周四' },
  { value: '5', label: '周五' },
  { value: '6', label: '周六' },
  { value: '7', label: '周七' },
] as const;

const CHINESE_WEEKDAY: Record<string, string> = {
  一: '1',
  二: '2',
  三: '3',
  四: '4',
  五: '5',
  六: '6',
  日: '7',
  天: '7',
  七: '7',
};

function parseWeekDays(value: string | null | undefined): Set<string> {
  const result = new Set<string>();
  const tokens = (value ?? '').split(/[,，、\s]+/).filter(Boolean);

  for (const token of tokens) {
    if (/^[1-7]$/.test(token)) {
      result.add(token);
      continue;
    }

    const normalized = token.replace(/^星期/, '').replace(/^周/, '');
    const numeric = CHINESE_WEEKDAY[normalized];
    if (numeric) result.add(numeric);
  }

  return result;
}

function formatWeekDays(days: Set<string>): string {
  return [...days].sort((a, b) => Number(a) - Number(b)).join(',');
}

function todayLocal(): string {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60_000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}

function dateFromToken(token: string, year: number): Date | null {
  const full = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(token.trim());
  if (full) {
    return new Date(Number(full[1]), Number(full[2]) - 1, Number(full[3]), 12);
  }

  const short = /^(\d{1,2})[-/.](\d{1,2})$/.exec(token.trim());
  if (short) {
    return new Date(year, Number(short[1]) - 1, Number(short[2]), 12);
  }

  return null;
}

function parseWeekRange(range: string, todayDate: Date): [Date, Date] | null {
  const year = todayDate.getFullYear();
  const fullRange = /^(\d{4}[-/.]\d{1,2}[-/.]\d{1,2})\s*(?:~|至|—|–|--|-)\s*(\d{4}[-/.]\d{1,2}[-/.]\d{1,2})$/.exec(range);
  const shortRange = /^(\d{1,2}[-/.]\d{1,2})\s*(?:~|至|—|–|--|-)\s*(\d{1,2}[-/.]\d{1,2})$/.exec(range);

  if (fullRange) {
    const start = dateFromToken(fullRange[1], year);
    const end = dateFromToken(fullRange[2], year);
    if (!start || !end) return null;
    return [start, end < start ? new Date(end.getFullYear() + 1, end.getMonth(), end.getDate(), 12) : end];
  }

  if (shortRange) {
    for (const offset of [0, -1]) {
      const start = dateFromToken(shortRange[1], year + offset);
      const end = dateFromToken(shortRange[2], year + offset);
      if (!start || !end) continue;
      return [start, end < start ? new Date(end.getFullYear() + 1, end.getMonth(), end.getDate(), 12) : end];
    }
  }

  return null;
}

function currentMonday(todayDate: Date): Date {
  const date = new Date(todayDate);
  const day = (date.getDay() + 6) % 7;
  date.setDate(date.getDate() - day);
  date.setHours(12, 0, 0, 0);
  return date;
}

function isInCurrentWeek(project: MaintenanceProject, today: string): boolean {
  const range = project.week_range?.trim();
  if (!range) return Boolean(project.week_days?.trim());

  const todayDate = new Date(`${today}T12:00:00`);
  const bounds = parseWeekRange(range, todayDate);
  if (!bounds) return Boolean(project.week_days?.trim());

  return todayDate >= bounds[0] && todayDate <= bounds[1];
}

function isPreviousWeek(project: MaintenanceProject, today: string): boolean {
  const range = project.week_range?.trim();
  if (!range) return false;

  const todayDate = new Date(`${today}T12:00:00`);
  const bounds = parseWeekRange(range, todayDate);
  if (!bounds) return false;

  const monday = currentMonday(todayDate);
  const previousStart = new Date(monday);
  previousStart.setDate(monday.getDate() - 7);
  const previousEnd = new Date(previousStart);
  previousEnd.setDate(previousStart.getDate() + 6);

  return bounds[0] <= previousEnd && bounds[1] >= previousStart;
}

function isHighRiskProject(project: MaintenanceProject): boolean {
  const risk = (project.risk_level ?? '').trim();
  const name = project.project_name ?? '';
  return Boolean(
    (risk && risk !== '非高危') ||
      project.is_high_risk_work === true ||
      name.includes('脚手架') ||
      name.includes('升降车'),
  );
}

function highRiskLabels(project: MaintenanceProject): string[] {
  const labels: string[] = [];
  const risk = (project.risk_level ?? '').trim();
  const name = project.project_name ?? '';

  if (project.is_high_risk_work) labels.push('高危作业');
  if (name.includes('脚手架')) labels.push('脚手架');
  if (name.includes('升降车')) labels.push('升降车');
  if (risk && risk !== '非高危') labels.push(risk);
  if (labels.length === 0) labels.push('高危');

  return [...new Set(labels)];
}

function numberValue(value: number | string | null | undefined): number {
  const result = Number(value ?? 0);
  return Number.isFinite(result) ? result : 0;
}

function formatNumber(value: number): string {
  return value.toLocaleString('zh-CN', { maximumFractionDigits: 2 });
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

export default function ProjectsPage() {
  const [projects, setProjects] = useState<MaintenanceProject[]>([]);
  const [tab, setTab] = useState<PageTab>('dashboard');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [today, setToday] = useState('');

  const [inspectorFilter, setInspectorFilter] = useState('');
  const [riskFilter, setRiskFilter] = useState('');
  const [weeklyLimit, setWeeklyLimit] = useState(40);

  const [remarkEdits, setRemarkEdits] = useState<Record<string, string>>({});
  const [savingKey, setSavingKey] = useState<string | null>(null);

  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState<ProjectForm>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 6000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setToday(todayLocal());
  }, []);

  const loadProjects = useCallback(async () => {
    try {
      const response = await fetch('/api/projects', { cache: 'no-store' });
      if (!response.ok) throw new Error(await readError(response));
      const data = (await response.json()) as MaintenanceProject[];
      setProjects(Array.isArray(data) ? data : []);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : '检修项目加载失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadProjects();
  }, [loadProjects]);

  const handleRefresh = async () => {
    setRefreshing(true);
    await loadProjects();
    setRefreshing(false);
  };

  const handleProjectFile = async (file: File | undefined) => {
    if (!file) return;

    setImporting(true);
    setToast(null);

    try {
      const isExcel =
        /\.(xlsx|xls)$/i.test(file.name) ||
        file.type === 'application/vnd.ms-excel' ||
        file.type === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

      const table = isExcel
        ? await parseWorkbookToTable(await file.arrayBuffer())
        : parseDelimited(await file.text());

      const parsed = parseProjectTable(table);

      if (parsed.rows.length === 0) {
        throw new Error(
          parsed.skipped.length > 0
            ? `没有可导入的有效行：${parsed.skipped[0].reason}`
            : '文件里没有数据行，请确认第一行是表头。',
        );
      }

      const response = await fetch('/api/projects/batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projects: parsed.rows }),
      });
      if (!response.ok) throw new Error(await readError(response));

      const result = (await response.json()) as { count?: number };
      const count = typeof result.count === 'number' ? result.count : parsed.rows.length;

      await loadProjects();
      setTab('all');
      setToast({
        tone: 'success',
        message: `成功导入 ${count} 条检修项目${
          parsed.skipped.length > 0 ? `，跳过 ${parsed.skipped.length} 行` : ''
        }`,
      });
    } catch (err) {
      setToast({
        tone: 'error',
        message: err instanceof Error ? err.message : '导入检修项目失败',
      });
    } finally {
      setImporting(false);
    }
  };

  const inspectorOptions = useMemo(
    () =>
      [...new Set(projects.map((item) => item.inspector?.trim()).filter(Boolean) as string[])].sort(
        (a, b) => a.localeCompare(b, 'zh-CN'),
      ),
    [projects],
  );

  const riskOptions = useMemo(
    () =>
      [...new Set(projects.map((item) => item.risk_level?.trim()).filter(Boolean) as string[])].sort(
        (a, b) => a.localeCompare(b, 'zh-CN'),
      ),
    [projects],
  );

  const stats = useMemo(
    () => ({
      total: projects.length,
      lastWeekRemaining: projects.filter(
        (item) =>
          (item.remark ?? '').includes('遗留') || (Boolean(today) && isPreviousWeek(item, today)),
      ).length,
      highRisk: projects.filter(isHighRiskProject).length,
    }),
    [projects, today],
  );

  const categoryRows = useMemo(() => {
    const map = new Map<string, number>();
    for (const project of projects) {
      const name = project.project_category?.trim() || '未分类';
      map.set(name, (map.get(name) ?? 0) + 1);
    }
    const total = projects.length || 1;
    return [...map.entries()]
      .map(([name, count]) => ({
        name,
        count,
        percent: Math.round((count / total) * 1000) / 10,
      }))
      .sort((a, b) => b.count - a.count);
  }, [projects]);

  const thisWeekProjects = useMemo(
    () => (today ? projects.filter((item) => isInCurrentWeek(item, today)) : projects),
    [projects, today],
  );

  const balanceRows = useMemo(() => {
    const map = new Map<string, { name: string; totalLabor: number; count: number }>();

    for (const project of thisWeekProjects) {
      const name = project.inspector?.trim() || '未指定';
      const current = map.get(name) ?? { name, totalLabor: 0, count: 0 };
      current.totalLabor += numberValue(project.total_labor);
      current.count += 1;
      map.set(name, current);
    }

    return [...map.values()].sort((a, b) => b.totalLabor - a.totalLabor);
  }, [thisWeekProjects]);

  const filteredProjects = useMemo(() => {
    return projects.filter((project) => {
      if (inspectorFilter && (project.inspector?.trim() ?? '') !== inspectorFilter) return false;
      if (riskFilter === '__high__') return isHighRiskProject(project);
      if (riskFilter && (project.risk_level?.trim() ?? '') !== riskFilter) return false;
      return true;
    });
  }, [projects, inspectorFilter, riskFilter]);

  const maxBalance = Math.max(weeklyLimit, ...balanceRows.map((row) => row.totalLabor), 1);

  const handleToggleWeekDay = async (project: MaintenanceProject, day: string) => {
    const key = String(project.seq);
    if (savingKey) return;

    const days = parseWeekDays(project.week_days);
    if (days.has(day)) days.delete(day);
    else days.add(day);

    const nextValue = formatWeekDays(days);

    setSavingKey(`week:${key}`);
    try {
      const response = await fetch(`/api/projects/${encodeURIComponent(key)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ week_days: nextValue || null }),
      });
      if (!response.ok) throw new Error(await readError(response));

      setProjects((previous) =>
        previous.map((item) =>
          String(item.seq) === key ? { ...item, week_days: nextValue || null } : item,
        ),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : '预计星期保存失败');
    } finally {
      setSavingKey(null);
    }
  };

  const handleRemarkBlur = async (project: MaintenanceProject) => {
    const key = String(project.seq);
    const nextValue = (remarkEdits[key] ?? project.remark ?? '').trim();
    const currentValue = (project.remark ?? '').trim();

    if (nextValue === currentValue) {
      setRemarkEdits((previous) => {
        const next = { ...previous };
        delete next[key];
        return next;
      });
      return;
    }

    setSavingKey(`remark:${key}`);
    try {
      const response = await fetch(`/api/projects/${encodeURIComponent(key)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ remark: nextValue || null }),
      });
      if (!response.ok) throw new Error(await readError(response));

      setProjects((previous) =>
        previous.map((item) =>
          String(item.seq) === key ? { ...item, remark: nextValue || null } : item,
        ),
      );
      setRemarkEdits((previous) => {
        const next = { ...previous };
        delete next[key];
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : '备注保存失败');
    } finally {
      setSavingKey(null);
    }
  };

  const updateForm = (key: keyof ProjectForm, value: string) => {
    setForm((previous) => {
      const next = { ...previous, [key]: value };
      if (key === 'labor_main' || key === 'labor_sub') {
        const total = Number(next.labor_main || 0) + Number(next.labor_sub || 0);
        next.total_labor = Number.isFinite(total) ? String(total) : '';
      }
      return next;
    });
  };

  const handleAdd = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;

    if (!form.project_name.trim()) {
      setError('请填写项目名称');
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const response = await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      if (!response.ok) throw new Error(await readError(response));

      setForm(EMPTY_FORM);
      setShowAdd(false);
      await loadProjects();
      setTab('all');
    } catch (err) {
      setError(err instanceof Error ? err.message : '新增项目失败');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <main className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">
              检修项目
            </h1>
            <p className="mt-1 text-sm text-slate-500">项目看板、周计划负荷和维修项目明细。</p>
          </div>
          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.xlsx,.xls,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                void handleProjectFile(file);
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={importing}
              className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-sm font-medium text-emerald-700 shadow-sm transition hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {importing ? '导入中…' : '导入 Excel/CSV'}
            </button>
            <button
              type="button"
              onClick={() => void handleRefresh()}
              disabled={refreshing || loading}
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:opacity-60"
            >
              {refreshing ? '刷新中…' : '刷新'}
            </button>
            <button
              type="button"
              onClick={() => {
                setForm(EMPTY_FORM);
                setShowAdd(true);
              }}
              className="rounded-lg bg-blue-600 px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700"
            >
              新增项目
            </button>
          </div>
        </div>

        <div className="mt-6 flex w-fit max-w-full gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
          {TABS.map((item) => {
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                aria-pressed={active}
                className={`whitespace-nowrap rounded-lg px-4 py-2 text-sm font-medium transition ${
                  active ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-500 hover:bg-slate-50'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        {error ? (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            <span className="mt-0.5">⚠</span>
            <p className="min-w-0 break-all">{error}</p>
          </div>
        ) : null}

        {loading ? (
          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, index) => (
              <div
                key={index}
                className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white"
              />
            ))}
          </div>
        ) : (
          <>
            {tab === 'dashboard' ? (
              <div className="mt-6 space-y-6">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <StatCard
                    label="总项目数"
                    value={String(stats.total)}
                    hint="维护项目总数"
                    tone="blue"
                  />
                  <StatCard
                    label="上周遗留项目数"
                    value={String(stats.lastWeekRemaining)}
                    hint="remark 含遗留 / 上周周范围"
                    tone="amber"
                  />
                  <StatCard
                    label="高危作业项目数 ⚠"
                    value={String(stats.highRisk)}
                    hint="高危 / 脚手架 / 升降车"
                    tone="red"
                  />

                  <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                    <p className="text-xs font-medium text-slate-500">项目类型比重</p>
                    {categoryRows.length === 0 ? (
                      <p className="mt-3 text-xs text-slate-400">暂无分类数据</p>
                    ) : (
                      <ul className="mt-3 space-y-2.5">
                        {categoryRows.map((row, index) => (
                          <li key={row.name}>
                            <div className="flex items-center justify-between gap-2 text-[11px]">
                              <span className="truncate font-medium text-slate-600">{row.name}</span>
                              <span className="tabular-nums text-slate-400">
                                {row.percent}% · {row.count}
                              </span>
                            </div>
                            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100">
                              <div
                                className={`h-full rounded-full ${
                                  ['bg-blue-500', 'bg-emerald-500', 'bg-amber-500', 'bg-violet-500', 'bg-slate-400'][
                                    index % 5
                                  ]
                                }`}
                                style={{ width: `${Math.max(row.percent, 2)}%` }}
                              />
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>

                <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <h2 className="text-sm font-semibold text-slate-700">高危项目</h2>
                  {projects.filter(isHighRiskProject).length === 0 ? (
                    <p className="py-8 text-center text-xs text-slate-400">暂无高危项目</p>
                  ) : (
                    <ul className="mt-3 space-y-2">
                      {projects
                        .filter(isHighRiskProject)
                        .map((item) => (
                          <li
                            key={String(item.seq)}
                            className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-red-100 bg-red-50/60 px-3 py-2 text-sm"
                          >
                            <span className="font-mono text-xs text-slate-400">{item.seq}</span>
                            <span className="font-medium text-slate-800">{item.project_name}</span>
                            <span className="text-xs text-slate-500">点检方：{item.inspector || '—'}</span>
                            <span className="text-xs text-slate-500">检修方：{item.contractor || '—'}</span>
                            <div className="ml-auto flex flex-wrap gap-1">
                              {highRiskLabels(item).map((label) => (
                                <span
                                  key={label}
                                  className="rounded bg-red-100 px-1.5 py-0.5 text-[11px] font-semibold text-red-700"
                                >
                                  {label}
                                </span>
                              ))}
                            </div>
                          </li>
                        ))}
                    </ul>
                  )}
                </section>
              </div>
            ) : null}

            {tab === 'balance' ? (
              <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-700">周计划平衡</h2>
                    <p className="mt-1 text-xs text-slate-400">按点检方汇总 total_labor，超过上限标红。</p>
                  </div>
                  <label className="flex items-center gap-2 text-xs text-slate-500">
                    周工时上限
                    <input
                      type="number"
                      min={0}
                      value={weeklyLimit}
                      onChange={(event) => setWeeklyLimit(Number(event.target.value) || 0)}
                      className="w-20 rounded-lg border border-slate-200 px-2 py-1.5 text-sm text-slate-700 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                    />
                  </label>
                </div>

                {balanceRows.length === 0 ? (
                  <p className="py-12 text-center text-sm text-slate-400">暂无项目数据</p>
                ) : (
                  <ul className="mt-5 space-y-4">
                    {balanceRows.map((row) => {
                      const over = row.totalLabor > weeklyLimit;
                      const width = Math.min(100, (row.totalLabor / maxBalance) * 100);
                      return (
                        <li key={row.name}>
                          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                            <span className="font-medium text-slate-800">{row.name}</span>
                            <span className={over ? 'font-semibold text-red-600' : 'text-slate-500'}>
                              {formatNumber(row.totalLabor)} 工时 / {row.count} 个项目
                              {over ? (
                                <span className="ml-2 rounded bg-red-100 px-1.5 py-0.5 text-[11px] font-semibold text-red-700">
                                  超限
                                </span>
                              ) : null}
                            </span>
                          </div>
                          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100">
                            <div
                              className={`h-full rounded-full ${over ? 'bg-red-500' : 'bg-blue-500'}`}
                              style={{ width: `${width}%` }}
                            />
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            ) : null}

            {tab === 'all' ? (
              <section className="mt-6 space-y-4">
                <div className="flex flex-wrap gap-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
                  <select
                    value={inspectorFilter}
                    onChange={(event) => setInspectorFilter(event.target.value)}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                  >
                    <option value="">全部点检方</option>
                    {inspectorOptions.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>

                  <select
                    value={riskFilter}
                    onChange={(event) => setRiskFilter(event.target.value)}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                  >
                    <option value="">全部风险等级</option>
                    <option value="__high__">仅高危</option>
                    {riskOptions.map((level) => (
                      <option key={level} value={level}>
                        {level}
                      </option>
                    ))}
                  </select>

                  <span className="ml-auto self-center text-xs text-slate-400">
                    共 {filteredProjects.length} 个项目
                  </span>
                </div>

                <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
                  <table className="w-full min-w-[1400px] border-collapse text-left text-sm">
                    <thead className="bg-slate-100 text-xs text-slate-600">
                      <tr>
                        <th className="w-12 min-w-[48px] border-r border-slate-200 px-3 py-3 font-bold">序号</th>
                        <th className="min-w-[150px] border-r border-slate-200 px-3 py-3 font-bold">委托单号</th>
                        <th className="min-w-[240px] border-r border-slate-200 px-3 py-3 font-bold">项目名称</th>
                        <th className="min-w-[100px] border-r border-slate-200 px-3 py-3 font-bold">点检方</th>
                        <th className="min-w-[100px] border-r border-slate-200 px-3 py-3 font-bold">检修方</th>
                        <th className="min-w-[180px] border-r border-slate-200 px-3 py-3 font-bold">预计星期</th>
                        <th className="min-w-[80px] border-r border-slate-200 px-3 py-3 font-bold">总人工</th>
                        <th className="min-w-[100px] border-r border-slate-200 px-3 py-3 font-bold">费用</th>
                        <th className="min-w-[110px] border-r border-slate-200 px-3 py-3 font-bold">高危等级</th>
                        <th className="min-w-[200px] border-r-0 px-3 py-3 font-bold">备注</th>
                      </tr>
                    </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredProjects.length === 0 ? (
                          <tr>
                            <td colSpan={10} className="px-4 py-12 text-center text-sm text-slate-400">
                              暂无检修项目
                            </td>
                          </tr>
                        ) : (
                          filteredProjects.map((project) => {
                            const key = String(project.seq);
                            const days = parseWeekDays(project.week_days);
                            const remarkValue = remarkEdits[key] ?? project.remark ?? '';
                            const high = isHighRiskProject(project);

                            return (
                              <tr key={key} className="hover:bg-slate-50/70">
                                <td className="w-12 min-w-[48px] border-r border-slate-100 px-3 py-3 align-top font-mono text-xs text-slate-500">
                                  {project.seq}
                                </td>
                                <td className="min-w-[150px] border-r border-slate-100 px-3 py-3 align-top text-xs text-slate-600">
                                  {project.order_no || '—'}
                                </td>
                                <td className="min-w-[240px] border-r border-slate-100 px-3 py-3 align-top">
                                  <p className="max-w-[240px] break-words font-medium text-slate-800">
                                    {project.project_name}
                                  </p>
                                </td>
                                <td className="min-w-[100px] border-r border-slate-100 px-3 py-3 align-top text-xs text-slate-600">
                                  {project.inspector || '—'}
                                </td>
                                <td className="min-w-[100px] border-r border-slate-100 px-3 py-3 align-top text-xs text-slate-600">
                                  {project.contractor || '—'}
                                </td>
                                <td className="min-w-[180px] border-r border-slate-100 px-3 py-3 align-top">
                                  <div className="flex flex-wrap gap-x-2 gap-y-1">
                                    {WEEKDAY_OPTIONS.map((day) => (
                                      <label
                                        key={day.value}
                                        className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap text-[11px] text-slate-600"
                                      >
                                        <input
                                          type="checkbox"
                                          checked={days.has(day.value)}
                                          disabled={savingKey !== null}
                                          onChange={() => void handleToggleWeekDay(project, day.value)}
                                          className="h-3.5 w-3.5 cursor-pointer rounded border-slate-300 accent-blue-600 disabled:cursor-not-allowed"
                                        />
                                        {day.label}
                                      </label>
                                    ))}
                                  </div>
                                </td>
                                <td className="min-w-[80px] border-r border-slate-100 px-3 py-3 align-top text-xs tabular-nums text-slate-600">
                                  {project.total_labor ?? '—'}
                                </td>
                                <td className="min-w-[100px] border-r border-slate-100 px-3 py-3 align-top text-xs tabular-nums text-slate-600">
                                  {project.cost != null ? `¥${formatNumber(numberValue(project.cost))}` : '—'}
                                </td>
                                <td className="min-w-[110px] border-r border-slate-100 px-3 py-3 align-top">
                                  {project.risk_level ? (
                                    <span
                                      className={`inline-flex rounded px-1.5 py-0.5 text-[11px] font-semibold ${
                                        high ? 'bg-red-100 text-red-700' : 'bg-slate-100 text-slate-600'
                                      }`}
                                    >
                                      {project.risk_level}
                                    </span>
                                  ) : (
                                    <span className="text-xs text-slate-400">—</span>
                                  )}
                                </td>
                                <td className="min-w-[200px] border-r-0 px-3 py-3 align-top">
                                  <input
                                    value={remarkValue}
                                    disabled={savingKey === `remark:${key}`}
                                    onChange={(event) =>
                                      setRemarkEdits((previous) => ({
                                        ...previous,
                                        [key]: event.target.value,
                                      }))
                                    }
                                    onBlur={() => void handleRemarkBlur(project)}
                                    onKeyDown={(event) => {
                                      if (event.key === 'Enter') {
                                        event.preventDefault();
                                        event.currentTarget.blur();
                                      }
                                    }}
                                    placeholder="回车或失焦保存"
                                    className="w-full min-w-[160px] rounded-md border border-transparent bg-transparent px-2 py-1 text-xs text-slate-600 outline-none transition hover:border-slate-200 focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-100 disabled:opacity-60"
                                  />
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                </div>
              </section>
            ) : null}
          </>
        )}
      </main>

      {showAdd ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={() => setShowAdd(false)} />
          <form
            onSubmit={(event) => void handleAdd(event)}
            className="relative max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">新增检修项目</h2>
                <p className="mt-0.5 text-xs text-slate-400">序号会自动按当前最大 seq 递增。</p>
              </div>
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="rounded-lg p-2 text-slate-400 hover:bg-slate-100"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2">
              <FormField label="委托单号">
                <input value={form.order_no} onChange={(e) => updateForm('order_no', e.target.value)} className={INPUT_CLASS} />
              </FormField>
              <FormField label="项目名称" required>
                <input
                  value={form.project_name}
                  onChange={(e) => updateForm('project_name', e.target.value)}
                  className={INPUT_CLASS}
                  placeholder="如：1# 储气罐安全阀更换"
                />
              </FormField>
              <FormField label="项目分类">
                <input
                  value={form.project_category}
                  onChange={(e) => updateForm('project_category', e.target.value)}
                  className={INPUT_CLASS}
                  placeholder="管道修理 / 布袋更换 / 其他"
                />
              </FormField>
              <FormField label="点检方">
                <input value={form.inspector} onChange={(e) => updateForm('inspector', e.target.value)} className={INPUT_CLASS} />
              </FormField>
              <FormField label="检修方">
                <input value={form.contractor} onChange={(e) => updateForm('contractor', e.target.value)} className={INPUT_CLASS} />
              </FormField>
              <FormField label="预计星期">
                <input value={form.week_days} onChange={(e) => updateForm('week_days', e.target.value)} className={INPUT_CLASS} placeholder="如：周一、周三" />
              </FormField>
              <FormField label="周范围">
                <input value={form.week_range} onChange={(e) => updateForm('week_range', e.target.value)} className={INPUT_CLASS} placeholder="如：12.15-12.21" />
              </FormField>
              <FormField label="主修人工">
                <input type="number" step="0.5" value={form.labor_main} onChange={(e) => updateForm('labor_main', e.target.value)} className={INPUT_CLASS} />
              </FormField>
              <FormField label="辅修人工">
                <input type="number" step="0.5" value={form.labor_sub} onChange={(e) => updateForm('labor_sub', e.target.value)} className={INPUT_CLASS} />
              </FormField>
              <FormField label="总人工">
                <input type="number" step="0.5" value={form.total_labor} onChange={(e) => updateForm('total_labor', e.target.value)} className={INPUT_CLASS} />
              </FormField>
              <FormField label="费用">
                <input type="number" step="0.01" value={form.cost} onChange={(e) => updateForm('cost', e.target.value)} className={INPUT_CLASS} />
              </FormField>
              <FormField label="高危等级">
                <input value={form.risk_level} onChange={(e) => updateForm('risk_level', e.target.value)} className={INPUT_CLASS} placeholder="高危 / 中危 / 低危" />
              </FormField>
              <FormField label="备注">
                <input value={form.remark} onChange={(e) => updateForm('remark', e.target.value)} className={INPUT_CLASS} />
              </FormField>
              <label className="flex items-center gap-2 sm:col-span-2">
                <input
                  type="checkbox"
                  checked={form.is_high_risk_work}
                  onChange={(event) =>
                    setForm((previous) => ({
                      ...previous,
                      is_high_risk_work: event.target.checked,
                    }))
                  }
                  className="h-4 w-4 rounded border-slate-300 accent-red-600"
                />
                <span className="text-sm text-slate-600">高危作业（脚手架 / 升降车等）</span>
              </label>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-slate-100 px-5 py-4">
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:opacity-60"
              >
                {saving ? '保存中…' : '保存项目'}
              </button>
            </div>
          </form>
        </div>
      ) : null}
      {toast ? <Toast toast={toast} onClose={() => setToast(null)} /> : null}
    </div>
  );
}

const INPUT_CLASS =
  'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 shadow-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100';

function FormField({
  label,
  required,
  children,
}: {
  label: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-semibold text-slate-600">
        {label}
        {required ? <span className="ml-0.5 text-red-500">*</span> : null}
      </span>
      {children}
    </label>
  );
}

function StatCard({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: string;
  hint: string;
  tone: 'blue' | 'emerald' | 'red' | 'amber';
}) {
  const styles = {
    blue: 'bg-blue-50 text-blue-600',
    emerald: 'bg-emerald-50 text-emerald-600',
    red: 'bg-red-50 text-red-600',
    amber: 'bg-amber-50 text-amber-600',
  }[tone];

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className="mt-2 text-2xl font-semibold tabular-nums text-slate-900">{value}</p>
      <p className={`mt-2 inline-flex rounded-md px-2 py-0.5 text-[11px] ${styles}`}>{hint}</p>
    </div>
  );
}
