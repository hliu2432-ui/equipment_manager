import {
  FAN_MOTOR_RULES,
  FAN_MOTOR_RULE_CODES,
  getFanMotorRuleReadiness,
  type FanMotorRule,
  type FanMotorRuleReadiness,
} from './ruleRegistry';
import { insertRows, selectRows } from './serverDb';

export type RuleDefinitionRow = FanMotorRule & {
  id: string | number;
  remark: string | null;
  created_at: string | null;
  updated_at: string | null;
};

/**
 * 首次调用时把规则骨架中缺失的规则写入 rule_definitions。
 * 已存在的规则不覆盖，保留用户在页面中修改的阈值、启用状态和备注。
 */
export async function ensureFanMotorRulesSeeded(): Promise<void> {
  const existing = await selectRows<RuleDefinitionRow>('rule_definitions');
  const existingCodes = new Set(existing.map((rule) => rule.rule_code));
  const missing = FAN_MOTOR_RULES.filter((rule) => !existingCodes.has(rule.rule_code));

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

export async function getFanMotorRuleRows(): Promise<RuleDefinitionRow[]> {
  await ensureFanMotorRulesSeeded();
  const rows = (await selectRows<RuleDefinitionRow>('rule_definitions')).filter(
    (rule) => FAN_MOTOR_RULE_CODES.has(rule.rule_code),
  );
  const order = new Map<string, number>(
    FAN_MOTOR_RULES.map((rule, index) => [rule.rule_code, index]),
  );

  return rows.sort((a, b) => {
    const byOrder =
      (order.get(a.rule_code) ?? 9999) - (order.get(b.rule_code) ?? 9999);
    if (byOrder !== 0) return byOrder;
    return a.rule_code.localeCompare(b.rule_code);
  });
}

export async function getFanMotorRuleReadinessFromDb(): Promise<FanMotorRuleReadiness> {
  const rows = await getFanMotorRuleRows();
  return getFanMotorRuleReadiness(rows);
}
