import type { DeviceRow } from './ledger';

export type LedgerWriteValues = Record<string, unknown>;
export type LedgerWriteRows = LedgerWriteValues | LedgerWriteValues[];

async function readApiError(response: Response): Promise<string> {
  try {
    const text = await response.text();
    if (!text) return `请求失败（${response.status}）`;
    try {
      const body = JSON.parse(text) as { error?: unknown; message?: unknown; detail?: unknown };
      if (typeof body.error === 'string' && body.error) return body.error;
      if (typeof body.message === 'string' && body.message) return body.message;
      if (typeof body.detail === 'string' && body.detail) return body.detail;
      return text;
    } catch {
      return text;
    }
  } catch {
    return `请求失败（${response.status}）`;
  }
}

async function requestApi<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    cache: 'no-store',
    ...init,
  });

  if (!response.ok) {
    throw new Error(await readApiError(response));
  }

  if (response.status === 204) return null as T;

  const text = await response.text();
  if (!text) return null as T;
  return JSON.parse(text) as T;
}

function jsonRequest(method: 'POST' | 'PATCH', body: unknown): RequestInit {
  return {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  };
}

/**
 * 当前页面不再依赖 CloudBase 浏览器会话。
 * 兼容原有签名，改为从本地存储读取点检员姓名。
 */
export async function getCurrentUserName(): Promise<string | null> {
  if (typeof window === 'undefined') return null;

  try {
    for (const key of ['currentUserName', 'userName', 'dsh_user_name']) {
      const value = window.localStorage.getItem(key)?.trim();
      if (value) return value;
    }
  } catch {
    // localStorage 不可用时返回 null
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
  return requestApi<Inspector[]>('/api/inspectors');
}

export type InspectorInput = {
  name: string;
  employee_no?: string | null;
  department?: string | null;
};

export async function createInspector(
  input: InspectorInput,
): Promise<string | number | null> {
  const result = await requestApi<{ id?: string | number | null }>(
    '/api/inspectors',
    jsonRequest('POST', input),
  );
  return result.id ?? null;
}

export type DeviceCategory = 'special' | 'emission' | 'motor';

/* ------------------------------ Ledger ------------------------------ */

export async function fetchLedgerData(category?: DeviceCategory): Promise<DeviceRow[]> {
  const query = category ? `?category=${encodeURIComponent(category)}` : '';
  return requestApi<DeviceRow[]>(`/api/ledger${query}`);
}

export async function createLedgerRows(rows: LedgerWriteRows): Promise<void> {
  const body = Array.isArray(rows) ? rows : [rows];
  await requestApi<{ ok?: boolean }>('/api/ledger', jsonRequest('POST', body));
}

export async function updateLedgerRow(
  id: string | number,
  values: LedgerWriteValues,
): Promise<void> {
  await requestApi<{ ok?: boolean }>(
    `/api/ledger?id=${encodeURIComponent(String(id))}`,
    jsonRequest('PATCH', values),
  );
}

export async function deleteLedgerRow(id: string | number): Promise<void> {
  await requestApi<{ ok?: boolean }>(
    `/api/ledger?id=${encodeURIComponent(String(id))}`,
    { method: 'DELETE' },
  );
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
  return requestApi<MaintenanceProject[]>('/api/projects');
}

export async function createProject(values: MaintenanceProjectInput): Promise<void> {
  await requestApi<{ ok?: boolean }>('/api/projects', jsonRequest('POST', values));
}

export async function createProjects(values: MaintenanceProjectInput[]): Promise<void> {
  if (values.length === 0) return;
  await requestApi<{ ok?: boolean }>(
    '/api/projects',
    jsonRequest('POST', { projects: values }),
  );
}

export async function updateProject(
  seq: string | number,
  values: LedgerWriteValues,
): Promise<void> {
  await requestApi<{ ok?: boolean }>(
    `/api/projects?seq=${encodeURIComponent(String(seq))}`,
    jsonRequest('PATCH', values),
  );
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
  return requestApi<TodoRow[]>('/api/todos');
}

export async function createTodo(input: CreateTodoInput): Promise<void> {
  await requestApi<{ ok?: boolean }>('/api/todos', jsonRequest('POST', input));
}

export async function createTodoReturningId(
  input: CreateTodoInput,
): Promise<string | number | null> {
  const result = await requestApi<{ id?: string | number | null }>(
    '/api/todos',
    jsonRequest('POST', input),
  );
  return result.id ?? null;
}

export type DailyReportInput = {
  report_date: string;
  content: string;
};

export async function createDailyReport(
  input: DailyReportInput,
): Promise<string | number | null> {
  const result = await requestApi<{ id?: string | number | null }>(
    '/api/daily-reports',
    jsonRequest('POST', input),
  );
  return result.id ?? null;
}

export async function createTodos(inputs: CreateTodoInput[]): Promise<void> {
  if (inputs.length === 0) return;
  await requestApi<{ ok?: boolean }>(
    '/api/todos',
    jsonRequest('POST', { todos: inputs }),
  );
}

export async function updateTodoStatus(id: string | number, status: TodoStatus): Promise<void> {
  await requestApi<{ ok?: boolean }>(
    `/api/todos?id=${encodeURIComponent(String(id))}`,
    jsonRequest('PATCH', { status }),
  );
}

export async function updateTodo(id: string | number, values: LedgerWriteValues): Promise<void> {
  await requestApi<{ ok?: boolean }>(
    `/api/todos?id=${encodeURIComponent(String(id))}`,
    jsonRequest('PATCH', values),
  );
}

export async function deleteTodo(id: string | number): Promise<void> {
  await requestApi<{ ok?: boolean }>(
    `/api/todos?id=${encodeURIComponent(String(id))}`,
    { method: 'DELETE' },
  );
}
