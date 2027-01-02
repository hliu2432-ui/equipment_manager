import {
  COLLECTOR_RULES,
  COLLECTOR_RULE_CODES,
  getCollectorRuleReadiness,
  type FanMotorRule,
  type FanMotorRuleReadiness,
} from './ruleRegistry';
import { insertRows, selectRows } from './serverDb';

export type CollectorRuleRow = FanMotorRule & {
  id: string | number;
  remark: string | null;
  created_at: string | null;
  updated_at: string | null;
};

export async function ensureCollectorRulesSeeded(): Promise<void> {
  const existing = await selectRows<CollectorRuleRow>('rule_definitions');
  const existingCodes = new Set(existing.map((rule) => rule.rule_code));
  const missing = COLLECTOR_RULES.filter((rule) => !existingCodes.has(rule.rule_code));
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

export async function getCollectorRuleRows(): Promise<CollectorRuleRow[]> {
  await ensureCollectorRulesSeeded();
  const rows = (await selectRows<CollectorRuleRow>('rule_definitions')).filter((rule) =>
    COLLECTOR_RULE_CODES.has(rule.rule_code),
  );
  const order = new Map<string, number>(
    COLLECTOR_RULES.map((rule, index) => [rule.rule_code, index]),
  );
  return rows.sort((a, b) => {
    const byOrder =
      (order.get(a.rule_code) ?? 9999) - (order.get(b.rule_code) ?? 9999);
    if (byOrder !== 0) return byOrder;
    return a.rule_code.localeCompare(b.rule_code);
  });
}

export async function getCollectorRuleReadinessFromDb(): Promise<FanMotorRuleReadiness> {
  const rows = await getCollectorRuleRows();
  return getCollectorRuleReadiness(rows);
}
