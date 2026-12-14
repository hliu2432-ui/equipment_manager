'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { fetchLedgerData, signInCloudBaseAnonymously, type DeviceCategory } from '@/lib/dbClient';
import {
  getDepartments,
  getDeviceStatus,
  getInspectors,
  getStats,
  type DeviceRow,
} from '@/lib/ledger';
import StatsBoard from '@/components/StatsBoard';
import DeviceTable from '@/components/DeviceTable';
import DeviceDrawer from '@/components/DeviceDrawer';
import ImportDialog from '@/components/ImportDialog';
import Toast, { type ToastMessage } from '@/components/Toast';

type TabKey = 'all' | 'expired' | 'soon' | 'ok';
type DatabaseSection = 'equipment' | 'emission' | 'fan';

const DATABASE_TABS: Array<{ key: DatabaseSection; label: string }> = [
  { key: 'equipment', label: '特种设备' },
  { key: 'emission', label: '排放检测' },
  { key: 'fan', label: '风机电机' },
];

const SECTION_CATEGORY: Record<DatabaseSection, DeviceCategory> = {
  equipment: 'special',
  emission: 'emission',
  fan: 'motor',
};

const BACKEND_LABEL = 'CloudBase';

const RANK: Record<string, number> = { expired: 0, soon: 1, ok: 2, unknown: 3 };

function errorMessageOf(error: unknown): string {
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  if (error instanceof Error) return error.message;
  return '请求失败，请稍后重试。';
}

function todayLocalDate(): string {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60_000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}

function TableSkeleton() {
  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-100 bg-slate-50/70 px-5 py-4">
        <div className="h-4 w-24 animate-pulse rounded bg-slate-200/70" />
      </div>
      {Array.from({ length: 6 }).map((_, index) => (
        <div key={index} className="flex items-center gap-4 border-b border-slate-100 px-5 py-4 last:border-0">
          <div className="h-9 w-9 shrink-0 animate-pulse rounded-lg bg-slate-100" />
          <div className="flex-1 space-y-2">
            <div className="h-3 w-1/3 animate-pulse rounded bg-slate-100" />
            <div className="h-3 w-1/5 animate-pulse rounded bg-slate-100" />
          </div>
          <div className="hidden h-3 w-20 animate-pulse rounded bg-slate-100 sm:block" />
          <div className="hidden h-3 w-20 animate-pulse rounded bg-slate-100 lg:block" />
          <div className="h-6 w-16 animate-pulse rounded-full bg-slate-100" />
        </div>
      ))}
    </div>
  );
}

export default function Home() {
  const [rows, setRows] = useState<DeviceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);

  const [tab, setTab] = useState<TabKey>('all');
  const [section, setSection] = useState<DatabaseSection>('equipment');
  const [dept, setDept] = useState('');
  const [inspector, setInspector] = useState('');
  const [keyword, setKeyword] = useState('');

  const [selected, setSelected] = useState<DeviceRow | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [generatingTodos, setGeneratingTodos] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 6000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const loadRows = useCallback(async () => {
    setLoading(true);

    try {
      const list = await fetchLedgerData(SECTION_CATEGORY[section]);
      if (list.length === 0) {
        console.warn(`[ledger] ${section} 分类查询返回 0 行。`);
      }

      setRows(list);
      setUpdatedAt(new Date());
      setError(null);
    } catch (err) {
      setError(errorMessageOf(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [section]);

  useEffect(() => {
    // 全量 CloudBase：先匿名登录，失败也继续用 Publishable Key 进入看板
    void (async () => {
      try {
        await signInCloudBaseAnonymously();
      } catch (err) {
        console.warn('[cloudbase] 匿名登录失败，继续使用 Publishable Key 访问', err);
      }
      await loadRows();
    })();
  }, [loadRows]);

  const stats = useMemo(() => getStats(rows), [rows]);
  const deptOptions = useMemo(() => getDepartments(rows), [rows]);
  const inspectorOptions = useMemo(() => getInspectors(rows), [rows]);

  const visibleRows = useMemo(() => {
    const query = keyword.trim().toLowerCase();

    return rows
      .filter((row) => {
        if (tab !== 'all' && getDeviceStatus(row).tone !== tab) return false;
        if (dept && (row.use_dept ?? '') !== dept) return false;
        if (inspector && (row.inspector ?? '') !== inspector) return false;

        if (query) {
          const haystack = `${row.device_name ?? ''} ${row.device_no ?? ''}`.toLowerCase();
          if (!haystack.includes(query)) return false;
        }

        return true;
      })
      .sort((a, b) => RANK[getDeviceStatus(a).tone] - RANK[getDeviceStatus(b).tone]);
  }, [rows, tab, dept, inspector, keyword]);

  const hasFilters = Boolean(dept || inspector || keyword.trim());

  const sectionLabel =
    DATABASE_TABS.find((item) => item.key === section)?.label ?? '特种设备';

  const handleSectionChange = (nextSection: DatabaseSection) => {
    if (nextSection === section) return;

    setSection(nextSection);
    setLoading(true);
    setTab('all');
    setDept('');
    setInspector('');
    setKeyword('');
    setSelected(null);
    setDrawerOpen(false);
    setImportOpen(false);
  };

  const tabs: Array<{ key: TabKey; label: string; count: number }> = [
    { key: 'all', label: '全部', count: stats.total },
    { key: 'expired', label: '过期', count: stats.expired },
    { key: 'soon', label: '临期', count: stats.soon },
    { key: 'ok', label: '正常', count: stats.ok },
  ];

  const updatedLabel = updatedAt
    ? `更新于 ${updatedAt.toLocaleTimeString('zh-CN', { hour12: false })}`
    : '尚未加载';

  const handleRefresh = () => {
    setRefreshing(true);
    void loadRows();
  };

  const clearFilters = () => {
    setDept('');
    setInspector('');
    setKeyword('');
  };

  const handleGenerateTodos = async () => {
    if (section !== 'equipment') return;

    if (!inspector.trim()) {
      setToast({ tone: 'error', message: '请先选择责任点检' });
      return;
    }

    const expiredDevices = visibleRows.filter(
      (row) => getDeviceStatus(row).tone === 'expired',
    );

    if (expiredDevices.length === 0) {
      setToast({ tone: 'error', message: '当前点检人暂无过期设备' });
      return;
    }

    setGeneratingTodos(true);

    try {
      const today = todayLocalDate();
      const todos = expiredDevices.map((row) => ({
        title: `检查 ${row.device_name || row.device_no || '设备'}`,
        assignee: inspector.trim(),
        priority: 'urgent',
        due_date: today,
        status: 'pending',
      }));

      const response = await fetch('/api/todos/batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ todos }),
      });

      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: unknown } | null;
        throw new Error(
          typeof body?.error === 'string' ? body.error : `生成失败（${response.status}）`,
        );
      }

      const result = (await response.json()) as { count?: number };
      const count = typeof result.count === 'number' ? result.count : todos.length;

      setToast({
        tone: 'success',
        message: `成功为 ${inspector.trim()} 生成 ${count} 条过期设备点检任务！`,
        actionHref: '/todos',
        actionLabel: '去点检待办查看',
      });
    } catch (err) {
      setToast({
        tone: 'error',
        message: err instanceof Error ? err.message : '生成点检任务失败',
      });
    } finally {
      setGeneratingTodos(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/80 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.8}
                strokeLinecap="round"
                strokeLinejoin="round"
                className="h-5 w-5"
                aria-hidden="true"
              >
                <path d="M4 21V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v16M15 9h4a1 1 0 0 1 1 1v11M8 8h3M8 12h3M8 16h3M2 21h20" />
              </svg>
            </span>
            <div className="min-w-0">
              <h1 className="truncate text-base font-semibold tracking-tight text-slate-900 sm:text-lg">
                数据库
              </h1>
              <p className="truncate text-xs text-slate-500">
                {sectionLabel} · {BACKEND_LABEL} 实时数据
              </p>
            </div>
          </div>

          <div className="ml-auto flex flex-wrap items-center gap-2 sm:gap-3">
            <span className="hidden text-xs text-slate-400 lg:inline">{updatedLabel}</span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 ring-1 ring-inset ring-emerald-200">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
              {BACKEND_LABEL} · 匿名访问
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-5">
          <div className="flex w-fit max-w-full gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
            {DATABASE_TABS.map((item) => {
              const active = section === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => handleSectionChange(item.key)}
                  aria-pressed={active}
                  className={`whitespace-nowrap rounded-lg px-4 py-2 text-sm font-medium transition ${
                    active
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'text-slate-500 hover:bg-slate-50 hover:text-slate-800'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          {error ? (
            <div className="flex flex-col gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 sm:flex-row sm:items-center">
              <div className="flex items-start gap-2">
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={1.8}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="12" r="9" />
                  <path d="M12 8v5m0 3h.01" />
                </svg>
                <div className="min-w-0">
                  <p className="font-medium">数据加载失败</p>
                  <p className="mt-0.5 break-all text-xs text-red-600/90">{error}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleRefresh}
                className="shrink-0 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 transition hover:bg-red-100 sm:ml-auto"
              >
                重试
              </button>
            </div>
          ) : null}

          <StatsBoard stats={stats} loading={loading} />

          <section className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4">
            <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
              <div className="flex shrink-0 gap-1 overflow-x-auto rounded-lg bg-slate-100 p-1">
                {tabs.map((item) => {
                  const active = tab === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => setTab(item.key)}
                      className={`whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium transition ${
                        active
                          ? 'bg-white text-blue-600 shadow-sm'
                          : 'text-slate-500 hover:text-slate-700'
                      }`}
                    >
                      {item.label}
                      <span className="ml-1.5 text-[11px] opacity-70">{item.count}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-1 flex-wrap items-center gap-2">
                <select
                  value={dept}
                  onChange={(event) => setDept(event.target.value)}
                  aria-label="按使用部门筛选"
                  className="min-w-[130px] rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 shadow-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                >
                  <option value="">使用部门</option>
                  {deptOptions.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>

                <select
                  value={inspector}
                  onChange={(event) => setInspector(event.target.value)}
                  aria-label="按责任点检筛选"
                  className="min-w-[130px] rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 shadow-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                >
                  <option value="">责任点检</option>
                  {inspectorOptions.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>

                <div className="relative min-w-[180px] flex-1">
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={1.8}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  >
                    <circle cx="11" cy="11" r="7" />
                    <path d="m20 20-3.5-3.5" />
                  </svg>
                  <input
                    value={keyword}
                    onChange={(event) => setKeyword(event.target.value)}
                    placeholder="搜索设备名称 / 编号"
                    className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-700 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                  />
                </div>

                <button
                  type="button"
                  onClick={handleRefresh}
                  disabled={refreshing || loading}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={1.8}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  >
                    <path d="M20 11a8 8 0 1 0-.7 4.5" />
                    <path d="M20 4v7h-7" />
                  </svg>
                  刷新
                </button>

                {section === 'equipment' ? (
                  <button
                    type="button"
                    onClick={() => void handleGenerateTodos()}
                    disabled={generatingTodos || loading}
                    className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-amber-600 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <span aria-hidden="true">⚡</span>
                    {generatingTodos ? '生成中…' : '一键生成点检任务'}
                  </button>
                ) : null}

                <button
                  type="button"
                  onClick={() => setImportOpen(true)}
                  className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50"
                >
                  批量导入
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSelected(null);
                    setDrawerOpen(true);
                  }}
                  className="rounded-lg bg-blue-600 px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700"
                >
                  新增设备
                </button>

                <span className="whitespace-nowrap text-xs text-slate-400">共 {visibleRows.length} 条</span>
              </div>
            </div>

            {hasFilters ? (
              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500">
                <span>筛选：</span>
                {dept ? <span className="rounded-full bg-slate-100 px-2 py-0.5">部门 {dept}</span> : null}
                {inspector ? (
                  <span className="rounded-full bg-slate-100 px-2 py-0.5">点检 {inspector}</span>
                ) : null}
                {keyword.trim() ? (
                  <span className="rounded-full bg-slate-100 px-2 py-0.5">关键词 {keyword.trim()}</span>
                ) : null}
                <button
                  type="button"
                  onClick={clearFilters}
                  className="ml-1 font-medium text-blue-600 transition hover:text-blue-700"
                >
                  清除
                </button>
              </div>
            ) : null}
          </section>

          {loading ? (
            <TableSkeleton />
          ) : (
            <DeviceTable
              data={visibleRows}
              onView={(row) => {
                setSelected(row);
                setDrawerOpen(true);
              }}
              emptyTitle={rows.length === 0 ? '未查询到数据' : '没有符合条件的设备'}
              emptyHint={
                rows.length === 0
                  ? `${sectionLabel}暂无数据：ledger 中 device_category='${SECTION_CATEGORY[section]}' 暂无记录。`
                  : '试试切换筛选条件、使用部门或清空搜索关键词。'
              }
            />
          )}

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 px-1 text-xs text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-red-500" aria-hidden="true" />
              已过期
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-amber-500" aria-hidden="true" />
              30 天内到期
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
              检验有效
            </span>
            <span className="sm:ml-auto">整机状态取三类检验中最紧急的一项</span>
          </div>

          <p className="text-center text-xs text-slate-400">数据来源：{BACKEND_LABEL} · ledger 表</p>
        </div>
      </main>

      {drawerOpen ? (
        <DeviceDrawer
          device={selected}
          deviceCategory={SECTION_CATEGORY[section]}
          mode={selected ? 'edit' : 'create'}
          onClose={() => {
            setDrawerOpen(false);
            setSelected(null);
          }}
          onRefresh={loadRows}
        />
      ) : null}
      {importOpen ? (
        <ImportDialog
          deviceCategory={SECTION_CATEGORY[section]}
          onClose={() => setImportOpen(false)}
          onRefresh={loadRows}
        />
      ) : null}
      {toast ? <Toast toast={toast} onClose={() => setToast(null)} /> : null}
    </div>
  );
}
