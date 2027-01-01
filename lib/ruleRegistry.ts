import type { RegisteredTableName } from './tableRegistry';

export type RuleTriggerType = 'periodic' | 'state' | 'data_quality' | 'event';

export type RulePriority = 'low' | 'normal' | 'high' | 'urgent';

/**
 * 规则模型骨架。当前仅登记定义，不包含执行器。
 */
export type RuleDefinition = {
  code: string;
  name: string;
  objectType: RegisteredTableName;
  triggerType: RuleTriggerType;
  field: string;
  operator: string;
  threshold: string | number | null;
  durationMinutes: number | null;
  action: string;
  priority: RulePriority;
  assigneeRule: string;
  dueOffsetDays: number;
  dedupKeyTemplate: string;
  enabled: boolean;
};

export const RULE_FIELD_DESCRIPTIONS = {
  code: '规则唯一编码，用于执行记录、去重和后续追踪。',
  name: '规则中文名称，用于页面展示和规则管理。',
  objectType: '规则作用对象，登记为 tableRegistry 中的专用表名或对象类型。',
  triggerType: '触发类型：periodic 周期触发、state 状态触发、data_quality 数据质量触发、event 事件触发。',
  field: '触发判断所使用的字段名。',
  operator: '比较或判断操作符，例如 lte、gt、lt、missing、due、quarter_end。',
  threshold: '阈值；可为数值、日期表达式或业务枚举，当前仅登记不执行。',
  durationMinutes: '持续时长（分钟）；仅用于需要持续时间判断的状态类规则。',
  action: '命中规则后的动作，例如 create_todo。',
  priority: '生成待办或告警的优先级。',
  assigneeRule: '责任人的选择规则，后续由执行器解析。',
  dueOffsetDays: '生成待办的截止日期相对触发日的偏移天数。',
  dedupKeyTemplate: '去重键模板，用于避免同一对象重复生成相同待办。',
  enabled: '规则是否启用；当前阶段统一先设为 false。',
} as const satisfies Record<keyof RuleDefinition, string>;

export const RULE_TRIGGER_TYPES = [
  'periodic',
  'state',
  'data_quality',
  'event',
] as const satisfies readonly RuleTriggerType[];

export const RULE_REGISTRY = [
  {
    code: 'DUST_COLLECTOR_INSPECTION_DUE',
    name: '除尘本体检验到期提醒',
    objectType: 'ledger_dust_collector',
    triggerType: 'periodic',
    field: 'next_inspection_date',
    operator: 'due',
    threshold: 'today',
    durationMinutes: null,
    action: 'create_todo',
    priority: 'normal',
    assigneeRule: 'equipment_inspector',
    dueOffsetDays: 0,
    dedupKeyTemplate: 'dust_collector:{device_no}:inspection:{next_inspection_date}',
    enabled: false,
  },
  {
    code: 'DUST_PIPE_INSPECTION_DUE',
    name: '除尘管道检查到期提醒',
    objectType: 'ledger_dust_pipe',
    triggerType: 'periodic',
    field: 'next_inspection_date',
    operator: 'due',
    threshold: 'today',
    durationMinutes: null,
    action: 'create_todo',
    priority: 'normal',
    assigneeRule: 'equipment_inspector',
    dueOffsetDays: 0,
    dedupKeyTemplate: 'dust_pipe:{pipe_no}:inspection:{next_inspection_date}',
    enabled: false,
  },
  {
    code: 'SPECIAL_EQUIPMENT_INSPECTION_DUE',
    name: '特种设备检验到期提醒',
    objectType: 'ledger',
    triggerType: 'periodic',
    field: 'next_inspection_date',
    operator: 'due',
    threshold: 'today',
    durationMinutes: null,
    action: 'create_todo',
    priority: 'high',
    assigneeRule: 'equipment_inspector',
    dueOffsetDays: 0,
    dedupKeyTemplate: 'special:{device_no}:inspection:{next_inspection_date}',
    enabled: false,
  },
  {
    code: 'FAN_MOTOR_VIBRATION_HIGH',
    name: '风机电机振动超限提醒',
    objectType: 'run_fan_motor',
    triggerType: 'state',
    field: 'vibration',
    operator: 'gt',
    threshold: 'equipment_limit',
    durationMinutes: 10,
    action: 'create_todo',
    priority: 'high',
    assigneeRule: 'equipment_inspector',
    dueOffsetDays: 0,
    dedupKeyTemplate: 'fan_motor:{device_no}:vibration:{date}',
    enabled: false,
  },
  {
    code: 'EMISSION_DATA_LIMIT_EXCEEDED',
    name: '排放检测数据超限提醒',
    objectType: 'run_emission',
    triggerType: 'data_quality',
    field: 'emission_value',
    operator: 'gt',
    threshold: 'standard_limit',
    durationMinutes: null,
    action: 'create_todo',
    priority: 'urgent',
    assigneeRule: 'environment_owner',
    dueOffsetDays: 0,
    dedupKeyTemplate: 'emission:{outlet_no}:{standard_item}:{test_date}',
    enabled: false,
  },
  {
    code: 'BASIC_MANAGEMENT_RECORD_DUE',
    name: '基础管理记录到期提醒',
    objectType: 'run_basic_mgmt',
    triggerType: 'periodic',
    field: 'next_due_date',
    operator: 'due',
    threshold: 'today',
    durationMinutes: null,
    action: 'create_todo',
    priority: 'normal',
    assigneeRule: 'basic_management_owner',
    dueOffsetDays: 0,
    dedupKeyTemplate: 'basic_mgmt:{record_type}:{next_due_date}',
    enabled: false,
  },
  {
    code: 'POWER_STATS_MISSING_DAY',
    name: '电量统计数据缺失提醒',
    objectType: 'run_power_stats',
    triggerType: 'data_quality',
    field: 'stat_date',
    operator: 'missing',
    threshold: 'daily',
    durationMinutes: null,
    action: 'create_todo',
    priority: 'normal',
    assigneeRule: 'energy_stat_owner',
    dueOffsetDays: 0,
    dedupKeyTemplate: 'power_stats:{stat_date}:{area}',
    enabled: false,
  },
  {
    code: 'PRESSURE_DIFF_HIGH_DURATION',
    name: '除尘器压差持续偏高提醒',
    objectType: 'run_pressure_diff',
    triggerType: 'state',
    field: 'pressure_diff',
    operator: 'gt',
    threshold: 'equipment_limit',
    durationMinutes: 30,
    action: 'create_todo',
    priority: 'high',
    assigneeRule: 'equipment_inspector',
    dueOffsetDays: 0,
    dedupKeyTemplate: 'pressure_diff:{device_no}:{date}',
    enabled: false,
  },
  {
    code: 'PROJECT_HIGH_RISK_FOLLOW_UP',
    name: '高危检修项目跟进提醒',
    objectType: 'maintenance_projects',
    triggerType: 'periodic',
    field: 'week_range',
    operator: 'due',
    threshold: 'today',
    durationMinutes: null,
    action: 'create_todo',
    priority: 'high',
    assigneeRule: 'project_owner',
    dueOffsetDays: 0,
    dedupKeyTemplate: 'project:{seq}:high_risk:{week_range}',
    enabled: false,
  },
  {
    code: 'SPARE_STOCK_BELOW_SAFETY',
    name: '备件库存低于安全库存提醒',
    objectType: 'spare_parts',
    triggerType: 'state',
    field: 'stock_qty',
    operator: 'lt',
    threshold: 'safety_stock',
    durationMinutes: null,
    action: 'create_todo',
    priority: 'high',
    assigneeRule: 'spare_manager',
    dueOffsetDays: 0,
    dedupKeyTemplate: 'spare:{part_no}:safety_stock',
    enabled: false,
  },
  {
    code: 'SPARE_HISTORY_LOCATION_MISSING',
    name: '备件履历安装位置缺失提醒',
    objectType: 'spare_part_history',
    triggerType: 'event',
    field: 'install_location',
    operator: 'missing',
    threshold: null,
    durationMinutes: null,
    action: 'create_todo',
    priority: 'normal',
    assigneeRule: 'spare_manager',
    dueOffsetDays: 0,
    dedupKeyTemplate: 'spare_history:{history_id}:install_location',
    enabled: false,
  },
  {
    code: 'PURCHASE_PLAN_QUARTERLY',
    name: '季度结存采购计划生成',
    objectType: 'purchase_plan',
    triggerType: 'periodic',
    field: 'quarter_end',
    operator: 'quarter_end',
    threshold: 'quarterly',
    durationMinutes: null,
    action: 'generate_purchase_plan',
    priority: 'normal',
    assigneeRule: 'spare_manager',
    dueOffsetDays: 0,
    dedupKeyTemplate: 'purchase_plan:{year}:{quarter}',
    enabled: false,
  },
] as const satisfies readonly RuleDefinition[];

export type RuleCode = (typeof RULE_REGISTRY)[number]['code'];

export function getRuleDefinition(code: string): RuleDefinition | undefined {
  return RULE_REGISTRY.find((rule) => rule.code === code);
}
