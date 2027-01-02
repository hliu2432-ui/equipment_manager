import {
  SPARE_RULES,
  SPARE_RULE_CODES,
  getSpareRuleReadiness,
  type FanMotorRule,
  type FanMotorRuleReadiness,
} from './ruleRegistry';
import { insertRows, selectRows } from './serverDb';

export type SpareRuleRow = FanMotorRule & {
  id: string | number;
  near_ratio?: number | string | null;
  remark: string | null;
  created_at: string | null;
  updated_at: string | null;
};

export async function ensureSpareRulesSeeded(): Promise<void> {
  const existing = await selectRows<SpareRuleRow>('rule_definitions');
  const existingCodes = new Set(existing.map((rule) => rule.rule_code));
  const missing = SPARE_RULES.filter((rule) => !existingCodes.has(rule.rule_code));
  if (missing.length === 0) return;

  const now = new Date().toISOString();
  await insertRows(
    'rule_definitions',
    missing.map((rule) => ({
      ...rule,
      remark: null,
      created_at: now,
      updated_at: now,
    })),
  );
}

export async function getSpareRuleRows(): Promise<SpareRuleRow[]> {
  await ensureSpareRulesSeeded();
  const rows = (await selectRows<SpareRuleRow>('rule_definitions')).filter((rule) =>
    SPARE_RULE_CODES.has(rule.rule_code),
  );
  const order = new Map<string, number>(
    SPARE_RULES.map((rule, index) => [rule.rule_code, index]),
  );
  return rows
    .sort((a, b) => {
      const byOrder =
        (order.get(a.rule_code) ?? 9999) - (order.get(b.rule_code) ?? 9999);
      if (byOrder !== 0) return byOrder;
      return a.rule_code.localeCompare(b.rule_code);
    })
    .map((rule) => ({
      ...rule,
      near_ratio: rule.threshold_max ?? null,
    }));
}

export async function getSpareRuleReadinessFromDb(): Promise<FanMotorRuleReadiness> {
  const rows = await getSpareRuleRows();
  return getSpareRuleReadiness(rows);
}
