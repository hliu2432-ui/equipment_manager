import { connection, NextResponse } from 'next/server';
import type { SparePart, SparePartHistory } from '@/lib/sparePartsTypes';
import { SPARE_HISTORY_TYPE_LABELS } from '@/lib/sparePartsTypes';
import { csvText, enrichSpareHistory } from '@/lib/sparePartsService';
import { selectRows } from '@/lib/serverDb';

function errorMessageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  return '备件履历导出失败';
}

export async function GET(request: Request) {
  try {
    await connection();
    const installLocation = new URL(request.url).searchParams
      .get('install_location')
      ?.trim() ?? '';
    const [rows, partRows] = await Promise.all([
      selectRows<SparePartHistory>('spare_part_history'),
      selectRows<SparePart>('spare_parts'),
    ]);
    const history = enrichSpareHistory(
      Array.isArray(rows) ? rows : [],
      Array.isArray(partRows) ? partRows : [],
    )
      .filter(
        (row) =>
          !installLocation || (row.install_location ?? '').trim() === installLocation,
      )
      .sort((a, b) => {
        const byDate = (b.change_date ?? '').localeCompare(a.change_date ?? '');
        if (byDate !== 0) return byDate;
        return Number(b.id) - Number(a.id);
      });

    const csv = csvText(
      [
        '序号',
        '履历ID',
        '关联库存ID',
        '货位编码',
        '物料位置',
        '物料编号',
        '物料名称',
        '规格型号',
        '单位',
        '变动类型',
        '变动数量',
        '安装位置',
        '关联设备',
        '领用人/操作人',
        '变动日期',
        '备注',
      ],
      history.map((row, index) => [
        index + 1,
        row.id,
        row.spare_part_id ?? '',
        row.warehouse_code ?? '',
        row.warehouse_location ?? '',
        row.part_no ?? '',
        row.part_name ?? '',
        row.spec ?? '',
        row.unit ?? '',
        row.change_type ? (SPARE_HISTORY_TYPE_LABELS[row.change_type] ?? row.change_type) : '',
        row.qty ?? '',
        row.install_location ?? '',
        row.related_device ?? '',
        row.operator ?? '',
        row.change_date ?? '',
        row.remark ?? '',
      ]),
    );

    return new NextResponse(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="spare-part-history.csv"',
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}
