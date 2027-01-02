export type TableStatus = 'placeholder' | 'active';

export type MainOperationTab = '设备台账' | '运行数据' | '检修项目' | '备件库存';

export type TableRegistryEntry = {
  table: string;
  name: string;
  mainTab: MainOperationTab;
  subTab: string;
  status: TableStatus;
  description: string;
};

export const TABLE_REGISTRY = [
  {
    table: 'ledger_dust_collector',
    name: '除尘本体',
    mainTab: '设备台账',
    subTab: '除尘本体',
    status: 'active',
    description:
      '除尘器本体设备台账，兼容炼铁除尘器汇总表与原烧除尘设备明细，登记本体、过滤、脉冲、风机、电机、电气和输灰排放参数。',
  },
  {
    table: 'ledger_dust_pipe',
    name: '除尘管道',
    mainTab: '设备台账',
    subTab: '除尘管道',
    status: 'placeholder',
    description:
      '用于登记除尘管道及附件台账，包括管线编号、起止位置、管径、长度、材质、安装位置及检查周期等信息。',
  },
  {
    table: 'ledger',
    name: '特种设备',
    mainTab: '运行数据',
    subTab: '特种设备',
    status: 'active',
    description: '现有的特种设备台账数据，继续通过 /api/ledger?category=special 读取。',
  },
  {
    table: 'run_fan_motor_device',
    name: '风机电机设备',
    mainTab: '运行数据',
    subTab: '风机电机',
    status: 'active',
    description:
      '风机电机独立设备台账，记录设备编号、主系统编码、设备名称、设备类别、安装位置、使用部门、责任点检和设备状态。',
  },
  {
    table: 'run_fan_motor_monthly',
    name: '风机电机月度记录',
    mainTab: '运行数据',
    subTab: '风机电机',
    status: 'active',
    description:
      '风机电机月度运行记录，按设备与 record_month 幂等保存记录日期、除尘总压差和月度备注。',
  },
  {
    table: 'run_fan_motor_measurement',
    name: '风机电机测点明细',
    mainTab: '运行数据',
    subTab: '风机电机',
    status: 'active',
    description:
      '风机电机测点明细，按月度记录保存风机/电机振动与温度、三相温度等 measure_group、position、axis、value 和 unit。',
  },
  {
    table: 'run_emission_device',
    name: '排放检测设备',
    mainTab: '运行数据',
    subTab: '排放检测',
    status: 'active',
    description:
      '滤袋滤筒自查设备台账，登记设备名称、责任点检、类别、作业区、自查周期等基础信息。',
  },
  {
    table: 'run_emission_monthly',
    name: '排放检测月度记录',
    mainTab: '运行数据',
    subTab: '排放检测',
    status: 'active',
    description:
      '滤袋滤筒月度自查记录，保存检查时间、方式、结果、异常复测时间与结果。',
  },
  {
    table: 'run_emission_retest',
    name: '排放检测异常复测',
    mainTab: '运行数据',
    subTab: '排放检测',
    status: 'active',
    description:
      '滤袋滤筒异常复测记录，保存复测时间、复测结果、附件地址和备注。',
  },
  {
    table: 'run_basic_area',
    name: '基础管理区域',
    mainTab: '运行数据',
    subTab: '基础管理',
    status: 'active',
    description:
      '原烧除尘基础管理检查区域台账，登记区域名称、车间、责任点检和区域状态。',
  },
  {
    table: 'run_basic_check',
    name: '基础管理检查问题',
    mainTab: '运行数据',
    subTab: '基础管理',
    status: 'active',
    description:
      '基础管理检查问题记录，保存问题内容、检查日期、责任人、完成情况、处理意见和备注。',
  },
  {
    table: 'run_basic_attachment',
    name: '基础管理问题附件',
    mainTab: '运行数据',
    subTab: '基础管理',
    status: 'active',
    description:
      '基础管理问题照片和整改照片登记，仅保存是否填写或 URL 文本，不解析图片二进制。',
  },
  {
    table: 'run_power_device',
    name: '电量统计设备',
    mainTab: '运行数据',
    subTab: '电量统计',
    status: 'active',
    description:
      '原料用电量统计设备主表，登记设备名称、厂部、分厂、安装电表、额定功率和设备状态。',
  },
  {
    table: 'run_power_monthly',
    name: '电量统计月度记录',
    mainTab: '运行数据',
    subTab: '电量统计',
    status: 'active',
    description:
      '电量统计月度抄表记录，保存运行电流、抄表数、抄表时间和距上次抄表停机时间。',
  },
  {
    table: 'run_pressure_device',
    name: '压差倾向设备',
    mainTab: '运行数据',
    subTab: '压差倾向',
    status: 'active',
    description:
      '除尘设备压差倾向管理记录表设备主表，登记设备名称、作业区、责任点检和设备状态。',
  },
  {
    table: 'run_pressure_chamber',
    name: '压差倾向分室',
    mainTab: '运行数据',
    subTab: '压差倾向',
    status: 'active',
    description:
      '压差倾向设备分室主表，登记设备下的 1#、2#、3# 等分室信息。',
  },
  {
    table: 'run_pressure_monthly',
    name: '压差倾向月度记录',
    mainTab: '运行数据',
    subTab: '压差倾向',
    status: 'active',
    description:
      '除尘设备分室月度压差记录，保存压差值、数据状态和备注，支持同设备同分室同月幂等更新。',
  },
  {
    table: 'maintenance_projects',
    name: '检修项目',
    mainTab: '检修项目',
    subTab: '检修项目',
    status: 'active',
    description: '现有检修项目主表，保持当前页面、接口、字段和导入逻辑不变。',
  },
  {
    table: 'spare_parts',
    name: '库存总览',
    mainTab: '备件库存',
    subTab: '库存总览',
    status: 'active',
    description:
      '备件库存主入口：展示期初库存、本期入库、本期出库、当前结存、安全库存和安装位置，支持预警筛选、履历导出和采购计划生成。',
  },
  {
    table: 'spare_part_history',
    name: '备件履历',
    mainTab: '备件库存',
    subTab: '备件履历',
    status: 'active',
    description:
      '备件库存变动履历，记录期初、入库、出库和调整，支持按安装位置查看和导出。',
  },
  {
    table: 'purchase_plan',
    name: '采购计划',
    mainTab: '备件库存',
    subTab: '采购计划',
    status: 'active',
    description:
      '按季度和补货预警生成采购计划，保存建议采购数量、需求日期和状态，支持从库存总览导出。',
  },
] as const satisfies readonly TableRegistryEntry[];

export type RegisteredTableName = (typeof TABLE_REGISTRY)[number]['table'];

export const TABLE_WHITELIST: readonly RegisteredTableName[] = TABLE_REGISTRY.map(
  (entry) => entry.table,
);

export const TABLE_WHITELIST_SET = new Set<string>(TABLE_WHITELIST);

export function isAllowedTable(table: string): table is RegisteredTableName {
  return TABLE_WHITELIST_SET.has(table);
}

export function getTableRegistryEntry(table: string): TableRegistryEntry | undefined {
  return TABLE_REGISTRY.find((entry) => entry.table === table);
}
