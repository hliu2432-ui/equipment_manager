import {
  PRESSURE_RULES,
  PRESSURE_RULE_CODES,
  getPressureRuleReadiness,
  type FanMotorRule,
  type FanMotorRuleReadiness,
} from './ruleRegistry';
import { insertRows, selectRows } from './serverDb';

export type PressureRuleRow = FanMotorRule & {
  id: string | number;
  remark: string | null;
  created_at: string | null;
  updated_at: string | null;
};

export async function ensurePressureRulesSeeded(): Promise<void> {
  const existing = await selectRows<PressureRuleRow>('rule_definitions');
  const existingCodes = new Set(existing.map((rule) => rule.rule_code));
  const missing = PRESSURE_RULES.filter((rule) => !existingCodes.has(rule.rule_code));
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

export async function getPressureRuleRows(): Promise<PressureRuleRow[]> {
  await ensurePressureRulesSeeded();
  const rows = (await selectRows<PressureRuleRow>('rule_definitions')).filter((rule) =>
    PRESSURE_RULE_CODES.has(rule.rule_code),
  );
  const order = new Map<string, number>(
    PRESSURE_RULES.map((rule, index) => [rule.rule_code, index]),
  );

  return rows.sort((a, b) => {
    const byOrder =
      (order.get(a.rule_code) ?? 9999) - (order.get(b.rule_code) ?? 9999);
    if (byOrder !== 0) return byOrder;
    return a.rule_code.localeCompare(b.rule_code);
  });
}

export async function getPressureRuleReadinessFromDb(): Promise<FanMotorRuleReadiness> {
  const rows = await getPressureRuleRows();
  return getPressureRuleReadiness(rows);
}
