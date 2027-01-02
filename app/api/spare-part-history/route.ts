import { connection, NextResponse } from 'next/server';
import type { SparePart, SparePartHistory } from '@/lib/sparePartsTypes';
import { enrichSpareHistory } from '@/lib/sparePartsService';
import { selectRows } from '@/lib/serverDb';

function errorMessageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  return '备件履历加载失败';
}

export async function GET(request: Request) {
  try {
    await connection();
    const params = new URL(request.url).searchParams;
    const installLocation = params.get('install_location')?.trim() ?? '';
    const partNo = params.get('part_no')?.trim().toLowerCase() ?? '';
    const changeType = params.get('change_type')?.trim() ?? '';

    const [rows, partRows] = await Promise.all([
      selectRows<SparePartHistory>('spare_part_history'),
      selectRows<SparePart>('spare_parts'),
    ]);
    const history = enrichSpareHistory(
      Array.isArray(rows) ? rows : [],
      Array.isArray(partRows) ? partRows : [],
    )
      .filter((row) => {
        if (installLocation && (row.install_location ?? '').trim() !== installLocation) {
          return false;
        }
        if (partNo && !(row.part_no ?? '').toLowerCase().includes(partNo)) return false;
        if (changeType && row.change_type !== changeType) return false;
        return true;
      })
      .sort((a, b) => {
        const byDate = (b.change_date ?? '').localeCompare(a.change_date ?? '');
        if (byDate !== 0) return byDate;
        return Number(b.id) - Number(a.id);
      });

    return NextResponse.json(history);
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}
