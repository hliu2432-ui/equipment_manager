import type { DeviceRow } from './ledger';
import { getCloudBaseConfig } from './tcbClient';

type TcbModule = typeof import('@cloudbase/js-sdk');
type TcbApp = ReturnType<TcbModule['init']>;

let cloudbaseApp: TcbApp | null = null;

export type LedgerWriteValues = Record<string, unknown>;
export type LedgerWriteRows = LedgerWriteValues | LedgerWriteValues[];

function errorMessageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  return 'CloudBase 操作失败';
}

function isCloudBaseDocumentMode(): boolean {
  return getCloudBaseConfig().dbMode === 'document';
}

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

/** API Route 等 Node 环境使用 REST，避免 CloudBase JS SDK 的 Node 适配器报错 */
function shouldUseCloudBaseRest(): boolean {
  return getCloudBaseConfig().dbMode === 'postgres' && typeof window === 'undefined';
}

async function cloudBaseRestRequest<T>(
  table: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    query?: string;
    body?: unknown;
    headers?: Record<string, string>;
  } = {},
): Promise<T> {
  const { envId, publishableKey, region } = getCloudBaseConfig();
  const query = options.query ? `?${options.query}` : '';
  const url = `https://${envId}.api.tcloudbasegateway.com/v1/rdb/rest/${encodeURIComponent(
    table,
  )}${query}`;

  const headers: Record<string, string> = {
    Authorization: `Bearer ${publishableKey}`,
    'X-TCB-Region': region,
    Accept: 'application/json',
  };

  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  if (options.headers) Object.assign(headers, options.headers);

  const response = await fetch(url, {
    method: options.method ?? 'GET',
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    cache: 'no-store',
  });

  const text = await response.text();

  if (!response.ok) {
    let message = text;
    try {
      const parsed = JSON.parse(text) as { message?: unknown; error?: unknown };
      if (typeof parsed.message === 'string') message = parsed.message;
      else if (typeof parsed.error === 'string') message = parsed.error;
    } catch {
      // 保留原始文本
    }
    throw new Error(message || `CloudBase REST 请求失败（${response.status}）`);
  }

  if (response.status === 204 || !text) return null as T;
  return JSON.parse(text) as T;
}

export async function signInCloudBaseAnonymously(): Promise<void> {
  const app = await getCloudBaseApp();

  try {
    const { data, error } = await app.auth.getSession();
    if (!error && data.session) return;
  } catch {
    // 没有会话时继续走匿名登录
  }

  await app.auth.signInAnonymously({});
}

/**
 * 读取当前 CloudBase 会话中的用户姓名。
 * 未登录、匿名用户或会话中无姓名时返回 null，由前端提示先选择点检员。
 */
export async function getCurrentUserName(): Promise<string | null> {
  if (typeof window === 'undefined') return null;

  try {
    const app = await getCloudBaseApp();
    const { data } = await app.auth.getSession();
    const session = data?.session as unknown as {
      user?: {
        name?: unknown;
        nickname?: unknown;
        username?: unknown;
        user_metadata?: { name?: unknown };
      };
    } | null;
    const user = session?.user;
    const candidates = [user?.name, user?.nickname, user?.username, user?.user_metadata?.name];

    for (const value of candidates) {
      if (typeof value !== 'string') continue;
      const name = value.trim();
      if (name && name.toLowerCase() !== 'anonymous') return name;
    }
  } catch {
    // 忽略会话读取失败，返回 null
  }

  return null;
}

export type Inspector = {
  id: string | number;
  name: string;
  employee_no: string | null;
  department: string | null;
};

export async function fetchInspectors(): Promise<Inspector[]> {
  return fetchTableRows<Inspector>('inspectors');
}

export type InspectorInput = {
  name: string;
  employee_no?: string | null;
  department?: string | null;
};

export async function createInspector(
  input: InspectorInput,
): Promise<string | number | null> {
  return insertRecordReturningId('inspectors', input);
}

export type DeviceCategory = 'special' | 'emission' | 'motor';

type TableFilters = Record<string, string | number>;

async function fetchTableRows<T>(table: string, filters?: TableFilters): Promise<T[]> {
  if (isCloudBaseDocumentMode()) {
    const app = await getCloudBaseApp();
    const collection = app.database().collection(table);
    const { data } =
      filters && Object.keys(filters).length > 0
        ? await collection.where(filters).get()
        : await collection.get();
    if (!Array.isArray(data)) return [];

    return data.map((row) => {
      const record = row as Record<string, unknown>;
      return { ...record, id: record.id ?? record._id } as unknown as T;
    });
  }

  if (shouldUseCloudBaseRest()) {
    const params = new URLSearchParams({ select: '*' });
    if (filters) {
      for (const [key, value] of Object.entries(filters)) {
        params.set(key, `eq.${value}`);
      }
    }
    const rows = await cloudBaseRestRequest<T[]>(table, { query: params.toString() });
    return Array.isArray(rows) ? rows : [];
  }

  const app = await getCloudBaseApp();
  let query = app.rdb().from(table).select();
  if (filters) {
    for (const [key, value] of Object.entries(filters)) {
      query = query.eq(key, value);
    }
  }
  const { data, error } = await query;
  if (error) throw new Error(errorMessageOf(error));
  return Array.isArray(data) ? (data as T[]) : [];
}

async function insertTableRows(table: string, rows: LedgerWriteRows): Promise<void> {
  if (isCloudBaseDocumentMode()) {
    const app = await getCloudBaseApp();
    const collection = app.database().collection(table);
    const list = Array.isArray(rows) ? rows : [rows];
    for (const row of list) {
      await collection.add(row);
    }
    return;
  }

  if (shouldUseCloudBaseRest()) {
    await cloudBaseRestRequest(table, { method: 'POST', body: rows });
    return;
  }

  const app = await getCloudBaseApp();
  const query = Array.isArray(rows)
    ? app.rdb().from(table).insert(rows)
    : app.rdb().from(table).insert(rows);
  const { error } = await query;
  if (error) throw new Error(errorMessageOf(error));
}

async function updateTableRow(
  table: string,
  id: string | number,
  values: LedgerWriteValues,
): Promise<void> {
  if (id === undefined || id === null || id === '') {
    throw new Error('缺少记录 id，无法更新。');
  }

  if (isCloudBaseDocumentMode()) {
    const app = await getCloudBaseApp();
    await app.database().collection(table).doc(String(id)).update(values);
    return;
  }

  if (shouldUseCloudBaseRest()) {
    await cloudBaseRestRequest(table, {
      method: 'PATCH',
      query: `id=eq.${encodeURIComponent(String(id))}`,
      body: values,
    });
    return;
  }

  const app = await getCloudBaseApp();
  const { error } = await app.rdb().from(table).update(values).eq('id', id);
  if (error) throw new Error(errorMessageOf(error));
}

async function updateTableRowBy(
  table: string,
  column: string,
  value: string | number,
  values: LedgerWriteValues,
): Promise<void> {
  if (value === undefined || value === null || value === '') {
    throw new Error(`缺少记录 ${column}，无法更新。`);
  }

  if (isCloudBaseDocumentMode()) {
    const app = await getCloudBaseApp();
    await app.database().collection(table).doc(String(value)).update(values);
    return;
  }

  if (shouldUseCloudBaseRest()) {
    await cloudBaseRestRequest(table, {
      method: 'PATCH',
      query: `${encodeURIComponent(column)}=eq.${encodeURIComponent(String(value))}`,
      body: values,
    });
    return;
  }

  const app = await getCloudBaseApp();
  const { error } = await app.rdb().from(table).update(values).eq(column, value);
  if (error) throw new Error(errorMessageOf(error));
}

async function deleteTableRow(table: string, id: string | number): Promise<void> {
  if (id === undefined || id === null || id === '') {
    throw new Error('缺少记录 id，无法删除。');
  }

  if (isCloudBaseDocumentMode()) {
    const app = await getCloudBaseApp();
    await app.database().collection(table).doc(String(id)).remove();
    return;
  }

  if (shouldUseCloudBaseRest()) {
    await cloudBaseRestRequest(table, {
      method: 'DELETE',
      query: `id=eq.${encodeURIComponent(String(id))}`,
    });
    return;
  }

  const app = await getCloudBaseApp();
  const { error } = await app.rdb().from(table).delete().eq('id', id);
  if (error) throw new Error(errorMessageOf(error));
}

/* ------------------------------ Ledger ------------------------------ */

export async function fetchLedgerData(category?: DeviceCategory): Promise<DeviceRow[]> {
  return fetchTableRows<DeviceRow>(
    'ledger',
    category ? { device_category: category } : undefined,
  );
}

export async function createLedgerRows(rows: LedgerWriteRows): Promise<void> {
  await insertTableRows('ledger', rows);
}

export async function updateLedgerRow(
  id: string | number,
  values: LedgerWriteValues,
): Promise<void> {
  await updateTableRow('ledger', id, values);
}

export async function deleteLedgerRow(id: string | number): Promise<void> {
  await deleteTableRow('ledger', id);
}

/* ------------------------------ Maintenance Projects ------------------------------ */

export type MaintenanceProject = {
  id?: string | number | null;
  seq: string | number;
  order_no: string | null;
  project_name: string;
  project_category?: string | null;
  is_high_risk_work?: boolean | null;
  inspector: string | null;
  contractor: string | null;
  week_days: string | null;
  labor_main: number | null;
  labor_sub: number | null;
  total_labor: number | null;
  cost: number | null;
  risk_level: string | null;
  remark: string | null;
  week_range: string | null;
};

export type MaintenanceProjectInput = {
  seq?: string | number;
  order_no?: string | null;
  project_name: string;
  project_category?: string | null;
  is_high_risk_work?: boolean | null;
  inspector?: string | null;
  contractor?: string | null;
  week_days?: string | null;
  labor_main?: number | null;
  labor_sub?: number | null;
  total_labor?: number | null;
  cost?: number | null;
  risk_level?: string | null;
  remark?: string | null;
  week_range?: string | null;
};

export async function fetchProjects(): Promise<MaintenanceProject[]> {
  return fetchTableRows<MaintenanceProject>('maintenance_projects');
}

export async function createProject(values: MaintenanceProjectInput): Promise<void> {
  await insertTableRows('maintenance_projects', values);
}

export async function createProjects(values: MaintenanceProjectInput[]): Promise<void> {
  if (values.length === 0) return;
  await insertTableRows('maintenance_projects', values);
}

export async function updateProject(
  seq: string | number,
  values: LedgerWriteValues,
): Promise<void> {
  await updateTableRowBy('maintenance_projects', 'seq', seq, values);
}

/* ------------------------------ Todos ------------------------------ */

export type TodoStatus = 'pending' | 'done';
export type TodoPriority = 'urgent' | 'important' | 'normal';
export type TodoTaskType = 'single' | 'recurring';
export type TodoCycle = 'daily' | 'weekly' | 'monthly' | 'yearly';

export type TodoRow = {
  id: string | number;
  title: string;
  status: TodoStatus;
  priority: TodoPriority | null;
  assignee: string | null;
  inspector_id: string | number | null;
  task_type: TodoTaskType | null;
  cycle: TodoCycle | null;
  due_date: string | null;
  created_at: string | null;
};

export type CreateTodoInput = {
  title: string;
  due_date: string | null;
  status?: TodoStatus;
  priority?: TodoPriority;
  assignee?: string | null;
  inspector_id?: string | number | null;
  task_type?: TodoTaskType;
  cycle?: TodoCycle | null;
  created_at?: string;
};

export async function fetchTodos(): Promise<TodoRow[]> {
  return fetchTableRows<TodoRow>('todos');
}

export async function createTodo(input: CreateTodoInput): Promise<void> {
  await insertTableRows('todos', input);
}

async function insertRecordReturningId(
  table: string,
  input: object,
): Promise<string | number | null> {
  if (isCloudBaseDocumentMode()) {
    const app = await getCloudBaseApp();
    const result = await app.database().collection(table).add(input);
    const record = result as { id?: string | number; _id?: string | number };
    return record.id ?? record._id ?? null;
  }

  if (shouldUseCloudBaseRest()) {
    const rows = await cloudBaseRestRequest<Array<{ id?: string | number }>>(table, {
      method: 'POST',
      body: input,
      headers: { Prefer: 'return=representation' },
    });
    return Array.isArray(rows) ? rows[0]?.id ?? null : null;
  }

  const app = await getCloudBaseApp();
  const { data, error } = await app
    .rdb()
    .from(table)
    .insert(input as Record<string, unknown>)
    .select('id')
    .single();
  if (error) throw new Error(errorMessageOf(error));
  const record = data as { id?: string | number } | null;
  return record?.id ?? null;
}

export async function createTodoReturningId(
  input: CreateTodoInput,
): Promise<string | number | null> {
  return insertRecordReturningId('todos', input);
}

export type DailyReportInput = {
  report_date: string;
  content: string;
};

export async function createDailyReport(
  input: DailyReportInput,
): Promise<string | number | null> {
  return insertRecordReturningId('daily_reports', input);
}

export async function createTodos(inputs: CreateTodoInput[]): Promise<void> {
  if (inputs.length === 0) return;
  await insertTableRows('todos', inputs);
}

export async function updateTodoStatus(id: string | number, status: TodoStatus): Promise<void> {
  await updateTableRow('todos', id, { status });
}

export async function updateTodo(id: string | number, values: LedgerWriteValues): Promise<void> {
  await updateTableRow('todos', id, values);
}

export async function deleteTodo(id: string | number): Promise<void> {
  await deleteTableRow('todos', id);
}
