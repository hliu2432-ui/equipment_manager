import {
  POWER_RULES,
  POWER_RULE_CODES,
  getPowerRuleReadiness,
  type FanMotorRule,
  type FanMotorRuleReadiness,
} from './ruleRegistry';
import { insertRows, selectRows } from './serverDb';

export type PowerRuleRow = FanMotorRule & {
  id: string | number;
  remark: string | null;
  created_at: string | null;
  updated_at: string | null;
};

export async function ensurePowerRulesSeeded(): Promise<void> {
  const existing = await selectRows<PowerRuleRow>('rule_definitions');
  const existingCodes = new Set(existing.map((rule) => rule.rule_code));
  const missing = POWER_RULES.filter((rule) => !existingCodes.has(rule.rule_code));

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

export async function getPowerRuleRows(): Promise<PowerRuleRow[]> {
  await ensurePowerRulesSeeded();
  const rows = (await selectRows<PowerRuleRow>('rule_definitions')).filter((rule) =>
    POWER_RULE_CODES.has(rule.rule_code),
  );
  const order = new Map<string, number>(
    POWER_RULES.map((rule, index) => [rule.rule_code, index]),
  );

  return rows.sort((a, b) => {
    const byOrder =
      (order.get(a.rule_code) ?? 9999) - (order.get(b.rule_code) ?? 9999);
    if (byOrder !== 0) return byOrder;
    return a.rule_code.localeCompare(b.rule_code);
  });
}

export async function getPowerRuleReadinessFromDb(): Promise<FanMotorRuleReadiness> {
  const rows = await getPowerRuleRows();
  return getPowerRuleReadiness(rows);
}
