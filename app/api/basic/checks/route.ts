import { connection, NextResponse } from 'next/server';
import type {
  BasicArea,
  BasicAttachment,
  BasicCheck,
  BasicCheckEnriched,
} from '@/lib/basicTypes';
import {
  isBasicCompleted,
  normalizeBasicFinishStatus,
} from '@/lib/basicTypes';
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
  return '基础管理检查问题操作失败';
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

function statusFilter(value: string): '已完成' | '未完成' | null {
  if (!value) return null;
  if (value === '已完成' || value === 'completed' || value === 'done') return '已完成';
  if (value === '未完成' || value === 'open' || value === 'pending') return '未完成';
  return null;
}

function enrichChecks(
  checks: BasicCheck[],
  areas: BasicArea[],
  attachments: BasicAttachment[],
): BasicCheckEnriched[] {
  const areaMap = new Map(areas.map((area) => [String(area.id), area]));
  const attachmentMap = new Map<string, BasicAttachment[]>();
  for (const attachment of attachments) {
    const key = String(attachment.check_id);
    attachmentMap.set(key, [...(attachmentMap.get(key) ?? []), attachment]);
  }

  return checks.map((check) => {
    const area = areaMap.get(String(check.area_id));
    const checkAttachments = attachmentMap.get(String(check.id)) ?? [];
    const hasIssuePhoto = checkAttachments.some(
      (attachment) => attachment.attachment_type === 'issue_photo',
    );
    const hasRectificationPhoto = checkAttachments.some(
      (attachment) => attachment.attachment_type === 'rectification_photo',
    );
    return {
      ...check,
      area_code: area?.area_code ?? null,
      workshop: area?.workshop ?? null,
      is_completed: isBasicCompleted(check.finish_status),
      has_issue_photo: hasIssuePhoto,
      has_rectification_photo: hasRectificationPhoto,
      missing_photo: !hasIssuePhoto || !hasRectificationPhoto,
      attachments: checkAttachments,
    };
  });
}

export async function GET(request: Request) {
  await connection();

  try {
    const searchParams = new URL(request.url).searchParams;
    const areaId = searchParams.get('area_id')?.trim() ?? '';
    const responsiblePerson = searchParams.get('responsible_person')?.trim() ?? '';
    const finishStatusRaw = searchParams.get('finish_status')?.trim() ?? '';
    const dateFrom = searchParams.get('date_from')?.trim() ?? '';
    const dateTo = searchParams.get('date_to')?.trim() ?? '';
    const keyword = searchParams.get('keyword')?.trim().toLowerCase() ?? '';
    const finishStatus = statusFilter(finishStatusRaw);

    if (finishStatusRaw && !finishStatus) {
      return NextResponse.json({ error: 'finish_status 不合法' }, { status: 400 });
    }
    if (
      (dateFrom && !/^\d{4}-\d{2}-\d{2}$/.test(dateFrom)) ||
      (dateTo && !/^\d{4}-\d{2}-\d{2}$/.test(dateTo))
    ) {
      return NextResponse.json({ error: '日期格式应为 YYYY-MM-DD' }, { status: 400 });
    }

    const [checks, areas, attachments] = await Promise.all([
      selectRows<BasicCheck>('run_basic_check'),
      selectRows<BasicArea>('run_basic_area'),
      selectRows<BasicAttachment>('run_basic_attachment'),
    ]);

    const enriched = enrichChecks(checks, areas, attachments)
      .filter((check) => {
        if (areaId && String(check.area_id) !== areaId) return false;
        if (responsiblePerson && (check.responsible_person ?? '') !== responsiblePerson) {
          return false;
        }
        if (finishStatus && normalizeBasicFinishStatus(check.finish_status) !== finishStatus) {
          return false;
        }
        if (check.check_date) {
          if (dateFrom && check.check_date < dateFrom) return false;
          if (dateTo && check.check_date > dateTo) return false;
        }
        if (keyword) {
          const text = [
            check.area_name,
            check.issue_content,
            check.responsible_person,
            check.process_opinion,
            check.remark,
            check.attachments.map((attachment) => attachment.attachment_url).join(' '),
          ]
            .join(' ')
            .toLowerCase();
          if (!text.includes(keyword)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const byDate = (b.check_date ?? '').localeCompare(a.check_date ?? '');
        if (byDate !== 0) return byDate;
        return Number(b.id) - Number(a.id);
      });

    return NextResponse.json(enriched);
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      area_id?: unknown;
      area_name?: unknown;
      area_code?: unknown;
      workshop?: unknown;
      issue_content?: unknown;
      check_date?: unknown;
      responsible_person?: unknown;
      finish_status?: unknown;
      process_opinion?: unknown;
      remark?: unknown;
    };

    const issueContent = textOrNull(body.issue_content);
    if (!issueContent) {
      return NextResponse.json({ error: '问题内容不能为空' }, { status: 400 });
    }

    const checkDate = normalizeDateText(body.check_date);
    if (!checkDate) {
      return NextResponse.json({ error: '检查日期格式应为 YYYY-MM-DD' }, { status: 400 });
    }

    const areas = await selectRows<BasicArea>('run_basic_area');
    let area: BasicArea | undefined;
    const areaId =
      typeof body.area_id === 'string' || typeof body.area_id === 'number'
        ? String(body.area_id)
        : '';
    const areaName = textOrNull(body.area_name) ?? '';

    if (areaId) {
      area = areas.find((item) => String(item.id) === areaId);
    } else if (areaName) {
      area = areas.find(
        (item) => item.area_name.trim().toLowerCase() === areaName.toLowerCase(),
      );
    }

    if (!area) {
      if (!areaName) {
        return NextResponse.json({ error: '区域不能为空' }, { status: 400 });
      }
      const id = await insertRowReturningId('run_basic_area', {
        area_code: textOrNull(body.area_code) ?? areaName,
        main_system_code: null,
        area_name: areaName,
        workshop: textOrNull(body.workshop),
        inspector: textOrNull(body.responsible_person),
        equip_status: '在用',
        remark: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
      if (id === null) {
        return NextResponse.json({ error: '创建区域失败' }, { status: 500 });
      }
      area = {
        id,
        area_code: textOrNull(body.area_code) ?? areaName,
        main_system_code: null,
        area_name: areaName,
        workshop: textOrNull(body.workshop),
        inspector: textOrNull(body.responsible_person),
        equip_status: '在用',
        remark: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
    }

    const checkId = await insertRowReturningId('run_basic_check', {
      area_id: area.id,
      area_name: area.area_name,
      issue_content: issueContent,
      check_date: checkDate,
      responsible_person: textOrNull(body.responsible_person),
      finish_status: normalizeBasicFinishStatus(body.finish_status),
      process_opinion: textOrNull(body.process_opinion),
      remark: textOrNull(body.remark),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });

    return NextResponse.json({ ok: true, id: checkId }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const body = (await request.json()) as {
      id?: unknown;
      finish_status?: unknown;
      process_opinion?: unknown;
      responsible_person?: unknown;
      remark?: unknown;
    };
    const id =
      typeof body.id === 'string' || typeof body.id === 'number' ? String(body.id) : '';
    if (!id) return NextResponse.json({ error: '缺少检查记录 id' }, { status: 400 });

    const values: Record<string, unknown> = {};
    if (Object.prototype.hasOwnProperty.call(body, 'finish_status')) {
      values.finish_status = normalizeBasicFinishStatus(body.finish_status);
    }
    if (Object.prototype.hasOwnProperty.call(body, 'process_opinion')) {
      values.process_opinion = textOrNull(body.process_opinion);
    }
    if (Object.prototype.hasOwnProperty.call(body, 'responsible_person')) {
      values.responsible_person = textOrNull(body.responsible_person);
    }
    if (Object.prototype.hasOwnProperty.call(body, 'remark')) {
      values.remark = textOrNull(body.remark);
    }

    if (Object.keys(values).length === 0) {
      return NextResponse.json({ error: '没有可更新的字段' }, { status: 400 });
    }

    const rows = await selectRows<BasicCheck>('run_basic_check', { id });
    if (!rows[0]) {
      return NextResponse.json({ error: '检查记录不存在' }, { status: 404 });
    }

    await updateRowById('run_basic_check', id, {
      ...values,
      updated_at: new Date().toISOString(),
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}
