import type { DeviceRow } from './ledger';
import { getCloudBaseConfig } from './tcbClient';

/**
 * 当前后端：
 * - NEXT_PUBLIC_TARGET 显式指定时以它为准；
 * - 未指定时，如果只有 CloudBase 配置，则自动走 CloudBase；
 * - 其余情况默认 Supabase。
 */
export type BackendTarget = 'supabase' | 'cloudbase';

export function getBackendTarget(): BackendTarget {
  const target = (process.env.NEXT_PUBLIC_TARGET ?? '').trim().toLowerCase();

  const hasSupabase = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  );
  const hasCloudBase = getCloudBaseConfig().isConfigured;

  if (target === 'cloudbase') return 'cloudbase';

  // 只要 CloudBase 环境变量存在，就优先走 CloudBase。
  // 这样 CloudBase 部署即使残留 NEXT_PUBLIC_TARGET=supabase 或同时存在
  // Supabase 变量，也不会再进入 Supabase 登录分支。
  if (hasCloudBase) return 'cloudbase';

  if (target === 'supabase') {
    return hasSupabase ? 'supabase' : 'cloudbase';
  }
  if (hasSupabase) return 'supabase';

  // 没有任何显式配置时按 CloudBase 处理，避免云托管环境误弹 Supabase 登录
  return 'cloudbase';
}

type TcbModule = typeof import('@cloudbase/js-sdk');
type TcbApp = ReturnType<TcbModule['init']>;

let cloudbaseApp: TcbApp | null = null;

function errorMessageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  return '查询 ledger 失败';
}

/** Supabase 客户端按需加载，CloudBase 构建不需要 Supabase 环境变量 */
async function loadSupabaseClient() {
  const { getSupabaseClient } = await import('./supabaseClient');
  return getSupabaseClient();
}

/** CloudBase JS SDK 按需加载，避免在 Next.js 预渲染阶段执行 Node 适配器 */
async function getCloudBaseApp(): Promise<TcbApp> {
  if (cloudbaseApp) return cloudbaseApp;

  const { envId, publishableKey, region, dbMode } = getCloudBaseConfig();

  if (!envId || !publishableKey) {
    throw new Error(
      'CloudBase 配置缺失：请设置 NEXT_PUBLIC_CLOUDBASE_ENV_ID（或 NEXT_PUBLIC_TCB_ENV_ID）和 NEXT_PUBLIC_CLOUDBASE_PUBLISHABLE_KEY（或 NEXT_PUBLIC_TCB_KEY）',
    );
  }

  console.log('[CloudBase] 初始化 SDK', {
    envId,
    region,
    dbMode,
    keyLength: publishableKey.length,
  });

  const mod = await import('@cloudbase/js-sdk');
  const cloudbase = (mod as TcbModule & { default?: TcbModule }).default ?? mod;

  cloudbaseApp = cloudbase.init({
    env: envId,
    region,
    accessKey: publishableKey,
  });

  return cloudbaseApp;
}

/** CloudBase 匿名登录；失败时由页面决定是否继续使用 Publishable Key */
export async function signInCloudBaseAnonymously(): Promise<void> {
  const app = await getCloudBaseApp();

  // 已有会话就不重复创建匿名用户
  try {
    const { data, error } = await app.auth.getSession();
    if (!error && data.session) return;
  } catch {
    // 没有会话时继续走匿名登录
  }

  await app.auth.signInAnonymously({});
}

/**
 * 统一读取 ledger 整张表，返回数组给页面使用。
 *
 * Supabase:  supabase.from('ledger').select('*')
 * CloudBase: app.rdb().from('ledger').select()
 *
 * 注意：CloudBase 的 database().collection() 是文档型数据库写法；
 * PostgreSQL 版必须用 rdb()，两者不能混用。
 */
export async function fetchLedgerData(): Promise<DeviceRow[]> {
  if (getBackendTarget() === 'cloudbase') {
    const app = await getCloudBaseApp();

    // CloudBase 有两种数据库：PostgreSQL 用 rdb()，文档型才用 database().collection()
    const cloudbaseDb = getCloudBaseConfig().dbMode;

    if (cloudbaseDb === 'document') {
      const { data } = await app.database().collection('ledger').get();
      if (!Array.isArray(data)) return [];

      // 文档型数据库的主键可能叫 _id，统一补成 id 供表格/抽屉使用
      return data.map((row) => {
        const record = row as Record<string, unknown>;
        return { ...record, id: record.id ?? record._id } as unknown as DeviceRow;
      });
    }

    const { data, error } = await app.rdb().from('ledger').select();
    if (error) throw new Error(errorMessageOf(error));
    return Array.isArray(data) ? (data as DeviceRow[]) : [];
  }

  const supabase = await loadSupabaseClient();
  if (!supabase) {
    throw new Error(
      'Supabase 未配置：请设置 NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY，或改用 NEXT_PUBLIC_TARGET=cloudbase',
    );
  }

  const { data, error } = await supabase.from('ledger').select('*');

  if (error) throw new Error(errorMessageOf(error));
  return Array.isArray(data) ? (data as DeviceRow[]) : [];
}

/* ------------------------------ 写入 ------------------------------ */

export type LedgerWriteValues = Record<string, unknown>;
export type LedgerWriteRows = LedgerWriteValues | LedgerWriteValues[];

function isCloudBaseDocumentMode(): boolean {
  return getCloudBaseConfig().dbMode === 'document';
}

async function getSupabaseOrThrow() {
  const supabase = await loadSupabaseClient();
  if (!supabase) {
    throw new Error(
      'Supabase 未配置：请设置 NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY，或改用 NEXT_PUBLIC_TARGET=cloudbase',
    );
  }
  return supabase;
}

/** 新增一行或多行 ledger 数据 */
export async function createLedgerRows(rows: LedgerWriteRows): Promise<void> {
  if (getBackendTarget() === 'cloudbase') {
    const app = await getCloudBaseApp();

    if (isCloudBaseDocumentMode()) {
      const collection = app.database().collection('ledger');
      const list = Array.isArray(rows) ? rows : [rows];
      for (const row of list) {
        await collection.add(row);
      }
      return;
    }

    const query = Array.isArray(rows)
      ? app.rdb().from('ledger').insert(rows)
      : app.rdb().from('ledger').insert(rows);
    const { error } = await query;
    if (error) throw new Error(errorMessageOf(error));
    return;
  }

  const supabase = await getSupabaseOrThrow();
  const query = Array.isArray(rows)
    ? supabase.from('ledger').insert(rows)
    : supabase.from('ledger').insert(rows);
  const { error } = await query;
  if (error) throw new Error(errorMessageOf(error));
}

/** 按 id 更新一行 ledger 数据 */
export async function updateLedgerRow(
  id: string | number,
  values: LedgerWriteValues,
): Promise<void> {
  if (id === undefined || id === null || id === '') {
    throw new Error('缺少记录 id，无法更新。');
  }

  if (getBackendTarget() === 'cloudbase') {
    const app = await getCloudBaseApp();

    if (isCloudBaseDocumentMode()) {
      await app.database().collection('ledger').doc(String(id)).update(values);
      return;
    }

    const { error } = await app.rdb().from('ledger').update(values).eq('id', id);
    if (error) throw new Error(errorMessageOf(error));
    return;
  }

  const supabase = await getSupabaseOrThrow();
  const { error } = await supabase.from('ledger').update(values).eq('id', id);
  if (error) throw new Error(errorMessageOf(error));
}

/** 按 id 删除一行 ledger 数据 */
export async function deleteLedgerRow(id: string | number): Promise<void> {
  if (id === undefined || id === null || id === '') {
    throw new Error('缺少记录 id，无法删除。');
  }

  if (getBackendTarget() === 'cloudbase') {
    const app = await getCloudBaseApp();

    if (isCloudBaseDocumentMode()) {
      await app.database().collection('ledger').doc(String(id)).remove();
      return;
    }

    const { error } = await app.rdb().from('ledger').delete().eq('id', id);
    if (error) throw new Error(errorMessageOf(error));
    return;
  }

  const supabase = await getSupabaseOrThrow();
  const { error } = await supabase.from('ledger').delete().eq('id', id);
  if (error) throw new Error(errorMessageOf(error));
}
