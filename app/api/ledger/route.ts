import { connection, NextResponse } from 'next/server';
import type { DeviceRow } from '@/lib/ledger';
import {
  deleteRowById,
  insertRows,
  selectRows,
  updateRowById,
  type RowValues,
} from '@/lib/serverDb';

function errorMessageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  return '台账操作失败';
}

const CATEGORIES = new Set(['special', 'emission', 'motor']);

export async function GET(request: Request) {
  await connection();

  try {
    const category = new URL(request.url).searchParams.get('category')?.trim() ?? '';
    if (category && !CATEGORIES.has(category)) {
      return NextResponse.json({ error: 'category 必须是 special、emission 或 motor' }, { status: 400 });
    }

    const rows = await selectRows<DeviceRow>(
      'ledger',
      category ? { device_category: category } : undefined,
    );
    return NextResponse.json(rows);
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as unknown;
    const rows = Array.isArray(body)
      ? body
      : body && typeof body === 'object' && 'rows' in body
        ? (body as { rows?: unknown }).rows
        : [body];

    if (!Array.isArray(rows) || rows.length === 0) {
      return NextResponse.json({ error: '台账数据不能为空' }, { status: 400 });
    }

    await insertRows('ledger', rows as RowValues[]);
    return NextResponse.json({ ok: true, count: rows.length }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const id = new URL(request.url).searchParams.get('id')?.trim() ?? '';
    if (!id) return NextResponse.json({ error: '缺少 id' }, { status: 400 });

    const body = (await request.json()) as RowValues;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: '请求体必须是对象' }, { status: 400 });
    }

    await updateRowById('ledger', id, body);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const id = new URL(request.url).searchParams.get('id')?.trim() ?? '';
    if (!id) return NextResponse.json({ error: '缺少 id' }, { status: 400 });

    await deleteRowById('ledger', id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}
