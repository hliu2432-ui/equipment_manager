import { NextResponse } from 'next/server';
import type { EmissionMonthly } from '@/lib/emissionTypes';
import {
  insertRowReturningId,
  selectRows,
  updateRowById,
} from '@/lib/serverDb';

function errorMessageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  return '异常复测登记失败';
}

function normalizeDateText(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (!text || /^[\/\\\-—–]+$/.test(text)) return null;
  const match = /^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?$/.exec(text);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day
    ? `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    : null;
}

function textOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      monthly_id?: unknown;
      retest_time?: unknown;
      retest_result?: unknown;
      attachment_url?: unknown;
      remark?: unknown;
    };

    const monthlyId =
      typeof body.monthly_id === 'string' || typeof body.monthly_id === 'number'
        ? String(body.monthly_id)
        : '';
    if (!monthlyId) {
      return NextResponse.json({ error: 'monthly_id 不能为空' }, { status: 400 });
    }

    const hasRetestTime = typeof body.retest_time === 'string' && body.retest_time.trim() !== '';
    const retestTime = normalizeDateText(body.retest_time);
    if (hasRetestTime && !retestTime) {
      return NextResponse.json({ error: 'retest_time 格式应为 YYYY-MM-DD' }, { status: 400 });
    }
    const retestResult = textOrNull(body.retest_result);
    if (!retestTime && !retestResult) {
      return NextResponse.json(
        { error: '复测时间和复测结果至少填写一项' },
        { status: 400 },
      );
    }

    const monthly = await selectRows<EmissionMonthly>('run_emission_monthly', {
      id: monthlyId,
    });
    const record = monthly[0];
    if (!record) {
      return NextResponse.json({ error: '月度记录不存在' }, { status: 404 });
    }

    const attachmentUrl = textOrNull(body.attachment_url);
    const remark = textOrNull(body.remark);

    const id = await insertRowReturningId('run_emission_retest', {
      monthly_id: record.id,
      device_id: record.device_id,
      record_month: record.record_month,
      retest_time: retestTime,
      retest_result: retestResult,
      attachment_url: attachmentUrl,
      remark,
      created_at: new Date().toISOString(),
    });

    await updateRowById('run_emission_monthly', record.id, {
      abnormal_retest_time: retestTime ?? record.abnormal_retest_time,
      abnormal_retest_result: retestResult ?? record.abnormal_retest_result,
      updated_at: new Date().toISOString(),
    });

    return NextResponse.json({ ok: true, id }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}
