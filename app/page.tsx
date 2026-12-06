'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { getSupabaseClient } from '@/lib/supabaseClient';
import { fetchLedgerData, getBackendTarget, signInCloudBaseAnonymously } from '@/lib/dbClient';
import { getCloudBaseConfig } from '@/lib/tcbClient';
import {
  getDepartments,
  getDeviceStatus,
  getInspectors,
  getStats,
  type DeviceRow,
} from '@/lib/ledger';
import LoginScreen from '@/components/LoginScreen';
import ChangePasswordDialog from '@/components/ChangePasswordDialog';
import StatsBoard from '@/components/StatsBoard';
import DeviceTable from '@/components/DeviceTable';
import DeviceDrawer from '@/components/DeviceDrawer';
import ImportDialog from '@/components/ImportDialog';

type TabKey = 'all' | 'expired' | 'soon' | 'ok';

const BACKEND = getBackendTarget();
const EXPLICIT_CLOUDBASE =
  (process.env.NEXT_PUBLIC_TARGET ?? '').trim().toLowerCase() === 'cloudbase';
const HAS_SUPABASE_ENV = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
);
const EXPLICIT_SUPABASE =
  (process.env.NEXT_PUBLIC_TARGET ?? '').trim().toLowerCase() === 'supabase' && HAS_SUPABASE_ENV;
const HAS_CLOUDBASE_ENV = getCloudBaseConfig().isConfigured;
const CLOUDBASE_MODE =
  EXPLICIT_CLOUDBASE ||
  (!EXPLICIT_SUPABASE && (HAS_CLOUDBASE_ENV || BACKEND === 'cloudbase'));

if (EXPLICIT_CLOUDBASE) {
  console.log('当前为 CloudBase 模式，直接进入看板');
}

const BACKEND_LABEL = BACKEND === 'cloudbase' ? 'CloudBase' : 'Supabase';

const RANK: Record<string, number> = { expired: 0, soon: 1, ok: 2, unknown: 3 };

function errorMessageOf(error: unknown): string {
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  if (error instanceof Error) return error.message;
  return '请求失败，请稍后重试。';
}

function FullScreenLoader() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50">
      <div className="flex flex-col items-center gap-3 text-slate-500">
        <span className="h-8 w-8 animate-spin rounded-full border-2 border-slate-200 border-t-blue-600" />
        <p className="text-sm">正在检查登录状态…</p>
      </div>
    </div>
  );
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
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [rows, setRows] = useState<DeviceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);

  const [tab, setTab] = useState<TabKey>('all');
  const [dept, setDept] = useState('');
  const [inspector, setInspector] = useState('');
  const [keyword, setKeyword] = useState('');

  const [selected, setSelected] = useState<DeviceRow | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [pwdOpen, setPwdOpen] = useState(false);

  const applySession = useCallback((next: Session | null) => {
    setSession((previous) => {
      if (previous === next) return previous;
      if (previous && next && previous.access_token === next.access_token) return previous;
      return next;
    });
  }, []);

  useEffect(() => {
    if (CLOUDBASE_MODE) return;

    let active = true;
    const supabase = getSupabaseClient();

    if (!supabase) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSession(null);
      return;
    }

    void supabase.auth.getSession().then(({ data }) => {
      if (active) applySession(data.session);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      applySession(nextSession);
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [applySession]);

  const loadRows = useCallback(async () => {
    try {
      // 根据 NEXT_PUBLIC_TARGET 统一走 Supabase 或 CloudBase
      const list = await fetchLedgerData();
      if (list.length === 0) {
        console.warn('[ledger] 查询返回 0 行，请检查表数据与访问权限。');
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
  }, []);

  useEffect(() => {
    if (!CLOUDBASE_MODE) {
      if (!session) return;
      // eslint-disable-next-line react-hooks/set-state-in-effect
      void loadRows();
      return;
    }

    // CloudBase 模式：先匿名登录，失败也继续用 Publishable Key 进入看板
    void (async () => {
      try {
        await signInCloudBaseAnonymously();
      } catch (err) {
        console.warn('[cloudbase] 匿名登录失败，继续使用 Publishable Key 访问', err);
      }
      await loadRows();
    })();
  }, [session, loadRows]);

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

  const email = session?.user.email ?? '已登录用户';
  const initial = email.slice(0, 1).toUpperCase();
  const hasFilters = Boolean(dept || inspector || keyword.trim());

  const tabs: Array<{ key: TabKey; label: string; count: number }> = [
    { key: 'all', label: '全部', count: stats.total },
    { key: 'expired', label: '过期', count: stats.expired },
    { key: 'soon', label: '临期', count: stats.soon },
    { key: 'ok', label: '正常', count: stats.ok },
  ];

  const updatedLabel = updatedAt
    ? `更新于 ${updatedAt.toLocaleTimeString('zh-CN', { hour12: false })}`
    : '尚未加载';

  const handleSignedIn = (nextSession: Session) => {
    applySession(nextSession);
    setLoading(true);
  };

  const handleRefresh = () => {
    setRefreshing(true);
    void loadRows();
  };

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      const supabase = getSupabaseClient();
      if (supabase) await supabase.auth.signOut();
    } catch {
      // 网络异常时仍然清理本地界面状态
    }
    setSession(null);
    setRows([]);
    setSelected(null);
    setDrawerOpen(false);
    setImportOpen(false);
    setPwdOpen(false);
    setSigningOut(false);
  };

  const clearFilters = () => {
    setDept('');
    setInspector('');
    setKeyword('');
  };

  if (!CLOUDBASE_MODE) {
    if (session === undefined) return <FullScreenLoader />;
    if (!session) return <LoginScreen onSuccess={handleSignedIn} />;
  }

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
                宝钢除尘特种设备台账
              </h1>
              <p className="truncate text-xs text-slate-500">到期看板 · {BACKEND_LABEL} 实时数据</p>
            </div>
          </div>

          <div className="ml-auto flex flex-wrap items-center gap-2 sm:gap-3">
            <span className="hidden text-xs text-slate-400 lg:inline">{updatedLabel}</span>

            {!CLOUDBASE_MODE ? (
              <>
                <div className="hidden items-center gap-2 md:flex">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-50 text-xs font-semibold text-blue-600">
                    {initial}
                  </span>
                  <span className="max-w-[180px] truncate text-xs text-slate-500">{email}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setPwdOpen(true)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 shadow-sm transition hover:border-slate-300 hover:bg-slate-50"
                >
                  修改密码
                </button>
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  disabled={signingOut}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 shadow-sm transition hover:border-red-200 hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {signingOut ? '退出中…' : '退出登录'}
                </button>
              </>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 ring-1 ring-inset ring-emerald-200">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                CloudBase · 匿名访问
              </span>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-5">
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
                  ? `已登录但查询返回 0 条：请检查 ${BACKEND_LABEL} 的 ledger 表与数据访问权限。`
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
          mode={selected ? 'edit' : 'create'}
          onClose={() => {
            setDrawerOpen(false);
            setSelected(null);
          }}
          onRefresh={loadRows}
        />
      ) : null}
      {importOpen ? <ImportDialog onClose={() => setImportOpen(false)} onRefresh={loadRows} /> : null}
      {!CLOUDBASE_MODE && pwdOpen ? (
        <ChangePasswordDialog email={email} onClose={() => setPwdOpen(false)} />
      ) : null}
    </div>
  );
}
