import type { FanAxis, FanMeasureGroup, FanPosition } from './fanMotorTypes';

export type FanMotorRulePriority = 'low' | 'normal' | 'high' | 'urgent';

export type FanMotorRule = {
  rule_code: string;
  rule_name: string;
  object_type:
    | 'run_fan_motor_device'
    | 'run_fan_motor_monthly'
    | 'run_fan_motor_measurement'
    | 'run_emission_device'
    | 'run_emission_monthly'
    | 'run_emission_retest'
    | 'run_basic_area'
    | 'run_basic_check'
    | 'run_basic_attachment';
  measure_group: FanMeasureGroup | null;
  position: FanPosition | null;
  axis: FanAxis | null;
  operator: string;
  threshold: number | string | null;
  threshold_max: number | string | null;
  duration_scope: string | null;
  duration_n: number | null;
  action: string;
  priority: FanMotorRulePriority;
  assignee_rule: string;
  due_offset_days: number;
  dedup_key_template: string;
  source_doc: string | null;
  enabled: boolean;
  effective_at: string | null;
};

export const RULE_FIELD_DESCRIPTIONS: Record<keyof FanMotorRule, string> = {
  rule_code: '规则唯一编码。',
  rule_name: '规则中文名称。',
  object_type: '规则作用对象表：设备、月度记录或测点明细。',
  measure_group: '测点分组：fan_vibration/fan_temperature/motor_vibration/motor_temperature/motor_phase_temperature；月度字段可为空。',
  position: '测点位置：load/unload/U/V/W；规则不区分位置时为空。',
  axis: '测点方向：horizontal/vertical/axial；规则不区分方向时为空。',
  operator: '判断操作符，例如 >、<、unbalance、missing、trend_up、date_abnormal。',
  threshold: '阈值下限或单边阈值，可由宝钢文件配置；当前为空表示待配置。',
  threshold_max: '阈值上限；用于区间规则，当前为空表示待配置。',
  duration_scope: '持续时间范围，例如 months、records、month。',
  duration_n: '持续时间数量；与 duration_scope 配合使用。',
  action: '命中后动作，例如 create_todo。',
  priority: '待办/告警优先级。',
  assignee_rule: '责任人解析规则。',
  due_offset_days: '生成待办截止日期相对触发日的偏移天数。',
  dedup_key_template: '去重键模板，避免同一对象重复生成待办。',
  source_doc: '阈值来源文件或依据；当前可为空。',
  enabled: '规则是否启用；当前阶段统一先关闭。',
  effective_at: '规则生效时间；当前可为空。',
};

export const FAN_MOTOR_RULES = [
  {
    rule_code: 'FAN_VIBRATION_HIGH',
    rule_name: '风机振动高',
    object_type: 'run_fan_motor_measurement',
    measure_group: 'fan_vibration',
    position: null,
    axis: null,
    operator: '>',
    threshold: null,
    threshold_max: null,
    duration_scope: 'month',
    duration_n: 1,
    action: 'create_todo',
    priority: 'high',
    assignee_rule: 'fan_motor_owner',
    due_offset_days: 0,
    dedup_key_template: 'fan_motor:{device_no}:{record_month}:fan_vibration:{position}:{axis}',
    source_doc: null,
    enabled: false,
    effective_at: null,
  },
  {
    rule_code: 'FAN_TEMPERATURE_HIGH',
    rule_name: '风机温度高',
    object_type: 'run_fan_motor_measurement',
    measure_group: 'fan_temperature',
    position: null,
    axis: null,
    operator: '>',
    threshold: null,
    threshold_max: null,
    duration_scope: 'month',
    duration_n: 1,
    action: 'create_todo',
    priority: 'high',
    assignee_rule: 'fan_motor_owner',
    due_offset_days: 0,
    dedup_key_template: 'fan_motor:{device_no}:{record_month}:fan_temperature:{position}:{axis}',
    source_doc: null,
    enabled: false,
    effective_at: null,
  },
  {
    rule_code: 'MOTOR_VIBRATION_HIGH',
    rule_name: '电机振动高',
    object_type: 'run_fan_motor_measurement',
    measure_group: 'motor_vibration',
    position: null,
    axis: null,
    operator: '>',
    threshold: null,
    threshold_max: null,
    duration_scope: 'month',
    duration_n: 1,
    action: 'create_todo',
    priority: 'high',
    assignee_rule: 'fan_motor_owner',
    due_offset_days: 0,
    dedup_key_template: 'fan_motor:{device_no}:{record_month}:motor_vibration:{position}:{axis}',
    source_doc: null,
    enabled: false,
    effective_at: null,
  },
  {
    rule_code: 'MOTOR_TEMPERATURE_HIGH',
    rule_name: '电机温度高',
    object_type: 'run_fan_motor_measurement',
    measure_group: 'motor_temperature',
    position: null,
    axis: null,
    operator: '>',
    threshold: null,
    threshold_max: null,
    duration_scope: 'month',
    duration_n: 1,
    action: 'create_todo',
    priority: 'high',
    assignee_rule: 'fan_motor_owner',
    due_offset_days: 0,
    dedup_key_template: 'fan_motor:{device_no}:{record_month}:motor_temperature:{position}:{axis}',
    source_doc: null,
    enabled: false,
    effective_at: null,
  },
  {
    rule_code: 'MOTOR_PHASE_TEMP_UNBALANCE',
    rule_name: '电机三相温度不平衡',
    object_type: 'run_fan_motor_measurement',
    measure_group: 'motor_phase_temperature',
    position: null,
    axis: null,
    operator: 'unbalance',
    threshold: null,
    threshold_max: null,
    duration_scope: 'month',
    duration_n: 1,
    action: 'create_todo',
    priority: 'high',
    assignee_rule: 'fan_motor_owner',
    due_offset_days: 0,
    dedup_key_template: 'fan_motor:{device_no}:{record_month}:phase_temp_unbalance',
    source_doc: null,
    enabled: false,
    effective_at: null,
  },
  {
    rule_code: 'DUST_TOTAL_PRESSURE_HIGH',
    rule_name: '除尘总压差高',
    object_type: 'run_fan_motor_monthly',
    measure_group: null,
    position: null,
    axis: null,
    operator: '>',
    threshold: null,
    threshold_max: null,
    duration_scope: 'month',
    duration_n: 1,
    action: 'create_todo',
    priority: 'high',
    assignee_rule: 'fan_motor_owner',
    due_offset_days: 0,
    dedup_key_template: 'fan_motor:{device_no}:{record_month}:dust_total_pressure_high',
    source_doc: null,
    enabled: false,
    effective_at: null,
  },
  {
    rule_code: 'DUST_TOTAL_PRESSURE_LOW',
    rule_name: '除尘总压差低',
    object_type: 'run_fan_motor_monthly',
    measure_group: null,
    position: null,
    axis: null,
    operator: '<',
    threshold: null,
    threshold_max: null,
    duration_scope: 'month',
    duration_n: 1,
    action: 'create_todo',
    priority: 'high',
    assignee_rule: 'fan_motor_owner',
    due_offset_days: 0,
    dedup_key_template: 'fan_motor:{device_no}:{record_month}:dust_total_pressure_low',
    source_doc: null,
    enabled: false,
    effective_at: null,
  },
  {
    rule_code: 'FAN_MOTOR_DATA_MISSING',
    rule_name: '风机电机数据缺失',
    object_type: 'run_fan_motor_monthly',
    measure_group: null,
    position: null,
    axis: null,
    operator: 'missing',
    threshold: null,
    threshold_max: null,
    duration_scope: 'month',
    duration_n: 1,
    action: 'create_todo',
    priority: 'normal',
    assignee_rule: 'fan_motor_owner',
    due_offset_days: 0,
    dedup_key_template: 'fan_motor:{device_no}:{record_month}:data_missing',
    source_doc: null,
    enabled: false,
    effective_at: null,
  },
  {
    rule_code: 'FAN_VIBRATION_TREND_UP',
    rule_name: '风机振动趋势上升',
    object_type: 'run_fan_motor_measurement',
    measure_group: 'fan_vibration',
    position: null,
    axis: null,
    operator: 'trend_up',
    threshold: null,
    threshold_max: null,
    duration_scope: 'months',
    duration_n: 3,
    action: 'create_todo',
    priority: 'normal',
    assignee_rule: 'fan_motor_owner',
    due_offset_days: 0,
    dedup_key_template: 'fan_motor:{device_no}:fan_vibration:trend_up',
    source_doc: null,
    enabled: false,
    effective_at: null,
  },
  {
    rule_code: 'FAN_TEMPERATURE_TREND_UP',
    rule_name: '风机温度趋势上升',
    object_type: 'run_fan_motor_measurement',
    measure_group: 'fan_temperature',
    position: null,
    axis: null,
    operator: 'trend_up',
    threshold: null,
    threshold_max: null,
    duration_scope: 'months',
    duration_n: 3,
    action: 'create_todo',
    priority: 'normal',
    assignee_rule: 'fan_motor_owner',
    due_offset_days: 0,
    dedup_key_template: 'fan_motor:{device_no}:fan_temperature:trend_up',
    source_doc: null,
    enabled: false,
    effective_at: null,
  },
  {
    rule_code: 'MOTOR_VIBRATION_TREND_UP',
    rule_name: '电机振动趋势上升',
    object_type: 'run_fan_motor_measurement',
    measure_group: 'motor_vibration',
    position: null,
    axis: null,
    operator: 'trend_up',
    threshold: null,
    threshold_max: null,
    duration_scope: 'months',
    duration_n: 3,
    action: 'create_todo',
    priority: 'normal',
    assignee_rule: 'fan_motor_owner',
    due_offset_days: 0,
    dedup_key_template: 'fan_motor:{device_no}:motor_vibration:trend_up',
    source_doc: null,
    enabled: false,
    effective_at: null,
  },
  {
    rule_code: 'MOTOR_TEMPERATURE_TREND_UP',
    rule_name: '电机温度趋势上升',
    object_type: 'run_fan_motor_measurement',
    measure_group: 'motor_temperature',
    position: null,
    axis: null,
    operator: 'trend_up',
    threshold: null,
    threshold_max: null,
    duration_scope: 'months',
    duration_n: 3,
    action: 'create_todo',
    priority: 'normal',
    assignee_rule: 'fan_motor_owner',
    due_offset_days: 0,
    dedup_key_template: 'fan_motor:{device_no}:motor_temperature:trend_up',
    source_doc: null,
    enabled: false,
    effective_at: null,
  },
  {
    rule_code: 'FAN_MOTOR_RECORD_DATE_ABNORMAL',
    rule_name: '风机电机记录日期异常',
    object_type: 'run_fan_motor_monthly',
    measure_group: null,
    position: null,
    axis: null,
    operator: 'date_abnormal',
    threshold: null,
    threshold_max: null,
    duration_scope: 'month',
    duration_n: 1,
    action: 'create_todo',
    priority: 'normal',
    assignee_rule: 'fan_motor_owner',
    due_offset_days: 0,
    dedup_key_template: 'fan_motor:{device_no}:{record_month}:record_date_abnormal',
    source_doc: null,
    enabled: false,
    effective_at: null,
  },
] as const satisfies readonly FanMotorRule[];

export type FanMotorRuleCode = (typeof FAN_MOTOR_RULES)[number]['rule_code'];

export const EMISSION_RULES = [
  {
    rule_code: 'EMISSION_SELF_CHECK_ABNORMAL',
    rule_name: '滤袋滤筒自查异常',
    object_type: 'run_emission_monthly',
    measure_group: null,
    position: null,
    axis: null,
    operator: 'result_abnormal',
    threshold: null,
    threshold_max: null,
    duration_scope: 'month',
    duration_n: 1,
    action: 'create_todo',
    priority: 'high',
    assignee_rule: 'emission_owner',
    due_offset_days: 0,
    dedup_key_template: 'emission:{device_no}:{record_month}:self_check_abnormal',
    source_doc: null,
    enabled: false,
    effective_at: null,
  },
  {
    rule_code: 'EMISSION_SELF_CHECK_LIGHT',
    rule_name: '滤袋滤筒自查轻微',
    object_type: 'run_emission_monthly',
    measure_group: null,
    position: null,
    axis: null,
    operator: 'result_light',
    threshold: null,
    threshold_max: null,
    duration_scope: 'month',
    duration_n: 1,
    action: 'create_todo',
    priority: 'normal',
    assignee_rule: 'emission_owner',
    due_offset_days: 0,
    dedup_key_template: 'emission:{device_no}:{record_month}:self_check_light',
    source_doc: null,
    enabled: false,
    effective_at: null,
  },
  {
    rule_code: 'EMISSION_RETEST_ABNORMAL',
    rule_name: '异常复测仍异常',
    object_type: 'run_emission_retest',
    measure_group: null,
    position: null,
    axis: null,
    operator: 'result_abnormal',
    threshold: null,
    threshold_max: null,
    duration_scope: null,
    duration_n: null,
    action: 'create_todo',
    priority: 'high',
    assignee_rule: 'emission_owner',
    due_offset_days: 0,
    dedup_key_template: 'emission:{device_no}:{record_month}:retest_abnormal',
    source_doc: null,
    enabled: false,
    effective_at: null,
  },
  {
    rule_code: 'EMISSION_RETEST_MISSING',
    rule_name: '异常未复测',
    object_type: 'run_emission_monthly',
    measure_group: null,
    position: null,
    axis: null,
    operator: 'missing_retest',
    threshold: null,
    threshold_max: null,
    duration_scope: 'month',
    duration_n: 1,
    action: 'create_todo',
    priority: 'high',
    assignee_rule: 'emission_owner',
    due_offset_days: 0,
    dedup_key_template: 'emission:{device_no}:{record_month}:retest_missing',
    source_doc: null,
    enabled: false,
    effective_at: null,
  },
  {
    rule_code: 'EMISSION_SELF_CHECK_DUE',
    rule_name: '滤袋滤筒自查到期',
    object_type: 'run_emission_device',
    measure_group: null,
    position: null,
    axis: null,
    operator: 'due',
    threshold: null,
    threshold_max: null,
    duration_scope: 'month',
    duration_n: 1,
    action: 'create_todo',
    priority: 'normal',
    assignee_rule: 'emission_owner',
    due_offset_days: 0,
    dedup_key_template: 'emission:{device_no}:check_due:{record_month}',
    source_doc: null,
    enabled: false,
    effective_at: null,
  },
  {
    rule_code: 'EMISSION_DATA_MISSING',
    rule_name: '排放检测数据缺失',
    object_type: 'run_emission_monthly',
    measure_group: null,
    position: null,
    axis: null,
    operator: 'missing',
    threshold: null,
    threshold_max: null,
    duration_scope: 'month',
    duration_n: 1,
    action: 'create_todo',
    priority: 'normal',
    assignee_rule: 'emission_owner',
    due_offset_days: 0,
    dedup_key_template: 'emission:{device_no}:{record_month}:data_missing',
    source_doc: null,
    enabled: false,
    effective_at: null,
  },
] as const satisfies readonly FanMotorRule[];

export type EmissionRuleCode = (typeof EMISSION_RULES)[number]['rule_code'];

export const BASIC_RULES = [
  {
    rule_code: 'BASIC_ISSUE_OPEN',
    rule_name: '基础管理问题未完成',
    object_type: 'run_basic_check',
    measure_group: null,
    position: null,
    axis: null,
    operator: 'status_open',
    threshold: null,
    threshold_max: null,
    duration_scope: null,
    duration_n: null,
    action: 'create_todo',
    priority: 'high',
    assignee_rule: 'basic_management_owner',
    due_offset_days: 0,
    dedup_key_template: 'basic:{area_id}:{issue_content}:issue_open',
    source_doc: null,
    enabled: false,
    effective_at: null,
  },
  {
    rule_code: 'BASIC_ISSUE_OVERDUE',
    rule_name: '基础管理问题整改超期',
    object_type: 'run_basic_check',
    measure_group: null,
    position: null,
    axis: null,
    operator: 'overdue',
    threshold: null,
    threshold_max: null,
    duration_scope: 'days',
    duration_n: null,
    action: 'create_todo',
    priority: 'high',
    assignee_rule: 'basic_management_owner',
    due_offset_days: 0,
    dedup_key_template: 'basic:{area_id}:{issue_content}:overdue',
    source_doc: null,
    enabled: false,
    effective_at: null,
  },
  {
    rule_code: 'BASIC_ISSUE_URGENT',
    rule_name: '基础管理紧急问题',
    object_type: 'run_basic_check',
    measure_group: null,
    position: null,
    axis: null,
    operator: 'urgent',
    threshold: null,
    threshold_max: null,
    duration_scope: null,
    duration_n: null,
    action: 'create_todo',
    priority: 'urgent',
    assignee_rule: 'basic_management_owner',
    due_offset_days: 0,
    dedup_key_template: 'basic:{area_id}:{issue_content}:urgent',
    source_doc: null,
    enabled: false,
    effective_at: null,
  },
  {
    rule_code: 'BASIC_CHECK_MISSING',
    rule_name: '基础管理区域检查缺失',
    object_type: 'run_basic_area',
    measure_group: null,
    position: null,
    axis: null,
    operator: 'missing_check',
    threshold: null,
    threshold_max: null,
    duration_scope: 'month',
    duration_n: 1,
    action: 'create_todo',
    priority: 'normal',
    assignee_rule: 'basic_management_owner',
    due_offset_days: 0,
    dedup_key_template: 'basic:{area_id}:{record_month}:check_missing',
    source_doc: null,
    enabled: false,
    effective_at: null,
  },
  {
    rule_code: 'BASIC_ATTACHMENT_MISSING',
    rule_name: '基础管理问题附件缺失',
    object_type: 'run_basic_check',
    measure_group: null,
    position: null,
    axis: null,
    operator: 'missing_attachment',
    threshold: null,
    threshold_max: null,
    duration_scope: null,
    duration_n: null,
    action: 'create_todo',
    priority: 'normal',
    assignee_rule: 'basic_management_owner',
    due_offset_days: 0,
    dedup_key_template: 'basic:{area_id}:{issue_content}:attachment_missing',
    source_doc: null,
    enabled: false,
    effective_at: null,
  },
  {
    rule_code: 'BASIC_RESPONSIBLE_MISSING',
    rule_name: '基础管理问题责任人缺失',
    object_type: 'run_basic_check',
    measure_group: null,
    position: null,
    axis: null,
    operator: 'missing_responsible',
    threshold: null,
    threshold_max: null,
    duration_scope: null,
    duration_n: null,
    action: 'create_todo',
    priority: 'normal',
    assignee_rule: 'basic_management_owner',
    due_offset_days: 0,
    dedup_key_template: 'basic:{area_id}:{issue_content}:responsible_missing',
    source_doc: null,
    enabled: false,
    effective_at: null,
  },
] as const satisfies readonly FanMotorRule[];

export type BasicRuleCode = (typeof BASIC_RULES)[number]['rule_code'];

export const FAN_MOTOR_RULE_CODES = new Set<string>(
  FAN_MOTOR_RULES.map((rule) => rule.rule_code),
);
export const EMISSION_RULE_CODES = new Set<string>(
  EMISSION_RULES.map((rule) => rule.rule_code),
);
export const BASIC_RULE_CODES = new Set<string>(
  BASIC_RULES.map((rule) => rule.rule_code),
);

/** 兼容旧命名：统一规则登记入口。 */
export const RULE_REGISTRY = [
  ...FAN_MOTOR_RULES,
  ...EMISSION_RULES,
  ...BASIC_RULES,
] as const;

export function getRuleDefinition(ruleCode: string): FanMotorRule | undefined {
  return RULE_REGISTRY.find((rule) => rule.rule_code === ruleCode);
}

export type FanMotorRuleReadiness = {
  totalRules: number;
  enabledRules: number;
  thresholdConfiguredRules: number;
  runnableRules: number;
  checkSkipped: boolean;
  reason: string;
};

function getRuleReadiness(
  rules: readonly Pick<FanMotorRule, 'enabled' | 'threshold' | 'threshold_max'>[],
): FanMotorRuleReadiness {
  const totalRules = rules.length;
  const enabledRules = rules.filter((rule) => rule.enabled).length;
  const thresholdConfiguredRules = rules.filter(
    (rule) => rule.threshold !== null || rule.threshold_max !== null,
  ).length;
  const runnableRules = rules.filter(
    (rule) =>
      rule.enabled &&
      (rule.threshold !== null || rule.threshold_max !== null),
  ).length;

  const checkSkipped = runnableRules === 0;
  const reason =
    enabledRules === 0
      ? '规则均未启用，阈值待配置，本次规则检查跳过'
      : thresholdConfiguredRules === 0
        ? '阈值未配置，本次规则检查跳过'
        : runnableRules === 0
          ? '已启用规则的阈值均未填写，本次规则检查跳过'
          : '规则执行器尚未接入，本次仅登记台账与测点数据';

  return {
    totalRules,
    enabledRules,
    thresholdConfiguredRules,
    runnableRules,
    checkSkipped,
    reason,
  };
}

export function getFanMotorRuleReadiness(
  rules: readonly Pick<FanMotorRule, 'enabled' | 'threshold' | 'threshold_max'>[] = FAN_MOTOR_RULES,
): FanMotorRuleReadiness {
  return getRuleReadiness(rules);
}

export function getEmissionRuleReadiness(
  rules: readonly Pick<FanMotorRule, 'enabled' | 'threshold' | 'threshold_max'>[] = EMISSION_RULES,
): FanMotorRuleReadiness {
  return getRuleReadiness(rules);
}

export function getBasicRuleReadiness(
  rules: readonly Pick<FanMotorRule, 'enabled' | 'threshold' | 'threshold_max'>[] = BASIC_RULES,
): FanMotorRuleReadiness {
  return getRuleReadiness(rules);
}
