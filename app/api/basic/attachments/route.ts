import { NextResponse } from 'next/server';
import type { BasicCheck } from '@/lib/basicTypes';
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
  return '基础管理附件登记失败';
}

function textOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

const ATTACHMENT_TYPES = new Set(['issue_photo', 'rectification_photo']);

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      check_id?: unknown;
      attachment_type?: unknown;
      attachment_url?: unknown;
      remark?: unknown;
    };

    const checkId =
      typeof body.check_id === 'string' || typeof body.check_id === 'number'
        ? String(body.check_id)
        : '';
    if (!checkId) {
      return NextResponse.json({ error: 'check_id 不能为空' }, { status: 400 });
    }

    const attachmentType = typeof body.attachment_type === 'string' ? body.attachment_type.trim() : '';
    if (!ATTACHMENT_TYPES.has(attachmentType)) {
      return NextResponse.json(
        { error: 'attachment_type 必须是 issue_photo 或 rectification_photo' },
        { status: 400 },
      );
    }

    const attachmentUrl = textOrNull(body.attachment_url);
    if (!attachmentUrl) {
      return NextResponse.json({ error: 'attachment_url 不能为空' }, { status: 400 });
    }

    const checks = await selectRows<BasicCheck>('run_basic_check', { id: checkId });
    const check = checks[0];
    if (!check) {
      return NextResponse.json({ error: '检查记录不存在' }, { status: 404 });
    }

    const existing = await selectRows<{
      id: string | number;
      check_id: string | number;
      area_id: string | number;
      attachment_type: string;
      attachment_url: string | null;
      remark: string | null;
      created_at: string | null;
    }>('run_basic_attachment', { check_id: checkId, attachment_type: attachmentType });

    if (existing[0]) {
      await updateRowById('run_basic_attachment', existing[0].id, {
        attachment_url: attachmentUrl,
        remark: textOrNull(body.remark),
      });
      return NextResponse.json({ ok: true, id: existing[0].id, updated: true });
    }

    const id = await insertRowReturningId('run_basic_attachment', {
      check_id: check.id,
      area_id: check.area_id,
      attachment_type: attachmentType,
      attachment_url: attachmentUrl,
      remark: textOrNull(body.remark),
      created_at: new Date().toISOString(),
    });

    return NextResponse.json({ ok: true, id, updated: false }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}
