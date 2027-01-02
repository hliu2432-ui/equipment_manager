import { connection, NextResponse } from 'next/server';
import type { PurchasePlan } from '@/lib/sparePartsTypes';
import { selectRows } from '@/lib/serverDb';

function errorMessageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  return '采购计划加载失败';
}

export async function GET(request: Request) {
  try {
    await connection();
    const quarter = new URL(request.url).searchParams.get('quarter')?.trim() ?? '';
    const rows = await selectRows<PurchasePlan>('purchase_plan');
    const plans = (Array.isArray(rows) ? rows : [])
      .filter((plan) => !quarter || plan.quarter === quarter)
      .sort((a, b) => {
        const byQuarter = (b.quarter ?? '').localeCompare(a.quarter ?? '');
        if (byQuarter !== 0) return byQuarter;
        return (a.part_no ?? '').localeCompare(b.part_no ?? '', 'zh-CN');
      });
    return NextResponse.json(plans);
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}
