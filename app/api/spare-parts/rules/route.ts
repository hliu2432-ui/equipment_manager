import { connection, NextResponse } from 'next/server';
import { getSpareRuleReadiness } from '@/lib/ruleRegistry';
import { ensureSpareRulesSeeded, getSpareRuleRows } from '@/lib/sparePartsRules';
import { updateRowsByColumn, type RowValues } from '@/lib/serverDb';

function errorMessageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  return '规则操作失败';
}

function parseNullableNumber(value: unknown, label: string): number | null {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  if (!Number.isFinite(number)) throw new Error(`${label} 必须是数字或留空`);
  return number;
}

function parseNullableText(value: unknown, label: string): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') throw new Error(`${label} 必须是文本`);
  return value.trim() || null;
}

function parseBoolean(value: unknown): boolean {
  if (typeof value === 'boolean') return value;
  if (value === 'true' || value === 1) return true;
  if (value === 'false' || value === 0) return false;
  throw new Error('enabled 必须是 true 或 false');
}

export async function GET() {
  try {
    await connection();
    await ensureSpareRulesSeeded();
    const rules = await getSpareRuleRows();
    return NextResponse.json({
      rules,
      items: rules,
      readiness: getSpareRuleReadiness(rules),
    });
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const searchParams = new URL(request.url).searchParams;
    const body = (await request.json()) as Record<string, unknown>;
    const ruleCode =
      searchParams.get('rule_code')?.trim() ||
      (typeof body.rule_code === 'string' ? body.rule_code.trim() : '');
    if (!ruleCode) {
      return NextResponse.json({ error: '缺少 rule_code' }, { status: 400 });
    }

    const values: RowValues = {};
    if (Object.prototype.hasOwnProperty.call(body, 'threshold')) {
      values.threshold = parseNullableNumber(body.threshold, 'threshold');
    }
    if (Object.prototype.hasOwnProperty.call(body, 'threshold_max')) {
      values.threshold_max = parseNullableNumber(body.threshold_max, 'threshold_max');
    }
    if (Object.prototype.hasOwnProperty.call(body, 'near_ratio')) {
      values.threshold_max = parseNullableNumber(body.near_ratio, 'near_ratio');
    }
    if (Object.prototype.hasOwnProperty.call(body, 'enabled')) {
      values.enabled = parseBoolean(body.enabled);
    }
    if (Object.prototype.hasOwnProperty.call(body, 'source_doc')) {
      values.source_doc = parseNullableText(body.source_doc, 'source_doc');
    }
    if (Object.prototype.hasOwnProperty.call(body, 'remark')) {
      values.remark = parseNullableText(body.remark, 'remark');
    }
    if (Object.keys(values).length === 0) {
      return NextResponse.json({ error: '没有可更新的字段' }, { status: 400 });
    }

    await ensureSpareRulesSeeded();
    const rules = await getSpareRuleRows();
    if (!rules.some((rule) => rule.rule_code === ruleCode)) {
      return NextResponse.json({ error: '规则不存在' }, { status: 404 });
    }

    await updateRowsByColumn('rule_definitions', 'rule_code', ruleCode, {
      ...values,
      updated_at: new Date().toISOString(),
    });
    const nextRules = await getSpareRuleRows();
    return NextResponse.json({
      ok: true,
      rule: nextRules.find((rule) => rule.rule_code === ruleCode) ?? null,
      items: nextRules,
      readiness: getSpareRuleReadiness(nextRules),
    });
  } catch (error) {
    const message = errorMessageOf(error);
    return NextResponse.json(
      { error: message },
      { status: /必须是/.test(message) ? 400 : 500 },
    );
  }
}
