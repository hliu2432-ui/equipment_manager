import { getServerRdb } from './cloudbaseServer';

export type RowFilters = Record<string, string | number | boolean | null>;
export type RowValues = Record<string, unknown>;

function sdkError(error: unknown): string {
  if (typeof error === 'string') return error;
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  try {
    return JSON.stringify(error);
  } catch {
    return String(error);
  }
}

export async function selectRows<T>(
  table: string,
  filters?: RowFilters,
): Promise<T[]> {
  try {
    const db = getServerRdb();
    let query = db.from(table).select('*');

    if (filters) {
      for (const [column, value] of Object.entries(filters)) {
        if (value === null) {
          query = query.is(column, null);
        } else {
          query = query.eq(column, value);
        }
      }
    }

    const { data, error } = await query;
    if (error) throw new Error(sdkError(error));
    return Array.isArray(data) ? (data as T[]) : [];
  } catch (error) {
    throw error instanceof Error ? error : new Error(sdkError(error));
  }
}

export async function insertRows(
  table: string,
  rows: RowValues | RowValues[],
): Promise<void> {
  try {
    const db = getServerRdb();
    const { error } = await db.from(table).insert(rows);
    if (error) throw new Error(sdkError(error));
  } catch (error) {
    throw error instanceof Error ? error : new Error(sdkError(error));
  }
}

export async function insertRowReturningId(
  table: string,
  row: RowValues,
): Promise<string | number | null> {
  try {
    const db = getServerRdb();
    const { data, error } = await db.from(table).insert(row).select('id');
    if (error) throw new Error(sdkError(error));

    const record = Array.isArray(data) ? data[0] : data;
    if (record && typeof record === 'object' && 'id' in record) {
      const id = (record as { id?: unknown }).id;
      if (typeof id === 'string' || typeof id === 'number') return id;
    }
    return null;
  } catch (error) {
    throw error instanceof Error ? error : new Error(sdkError(error));
  }
}

export async function updateRowById(
  table: string,
  id: string | number,
  values: RowValues,
): Promise<void> {
  if (id === undefined || id === null || id === '') {
    throw new Error('缺少记录 id，无法更新');
  }

  try {
    const db = getServerRdb();
    const { error } = await db.from(table).update(values).eq('id', id);
    if (error) throw new Error(sdkError(error));
  } catch (error) {
    throw error instanceof Error ? error : new Error(sdkError(error));
  }
}

export async function updateRowsByColumn(
  table: string,
  column: string,
  value: string | number,
  values: RowValues,
): Promise<void> {
  if (value === undefined || value === null || value === '') {
    throw new Error(`缺少记录 ${column}，无法更新`);
  }

  try {
    const db = getServerRdb();
    const { error } = await db.from(table).update(values).eq(column, value);
    if (error) throw new Error(sdkError(error));
  } catch (error) {
    throw error instanceof Error ? error : new Error(sdkError(error));
  }
}

export async function deleteRowsByColumn(
  table: string,
  column: string,
  value: string | number,
): Promise<void> {
  if (value === undefined || value === null || value === '') {
    throw new Error(`缺少记录 ${column}，无法删除`);
  }

  try {
    const db = getServerRdb();
    const { error } = await db.from(table).delete().eq(column, value);
    if (error) throw new Error(sdkError(error));
  } catch (error) {
    throw error instanceof Error ? error : new Error(sdkError(error));
  }
}

export async function deleteRowById(
  table: string,
  id: string | number,
): Promise<void> {
  if (id === undefined || id === null || id === '') {
    throw new Error('缺少记录 id，无法删除');
  }

  try {
    const db = getServerRdb();
    const { error } = await db.from(table).delete().eq('id', id);
    if (error) throw new Error(sdkError(error));
  } catch (error) {
    throw error instanceof Error ? error : new Error(sdkError(error));
  }
}
