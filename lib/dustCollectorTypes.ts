export type DustCollector = {
  id: string | number;
  device_no: string | null;
  main_system_code: string | null;
  source_scope: string | null;
  source_sheet: string | null;
  factory_department: string | null;
  branch_plant: string | null;
  device_name: string;
  device_type: string | null;
  unorganized_point: string | null;
  commission_date: string | null;
  equip_status: string | null;

  filter_area_m2: number | null;
  filter_wind_speed: number | null;
  design_air_volume_m3h: number | null;
  total_pressure: number | null;
  cleaning_mode: string | null;
  collector_model: string | null;
  bag_room_count: number | null;
  hopper_count: number | null;
  filter_count: number | null;
  filter_material: string | null;
  filter_spec: string | null;
  cage_spec: string | null;
  tube_sheet_size: string | null;
  tube_sheet_hole_diameter: string | null;
  cage_material: string | null;
  latest_supplier: string | null;

  pulse_valve_model: string | null;
  pulse_valve_brand: string | null;
  pulse_valve_count: number | null;
  has_pulse_controller: boolean | null;
  damper_actuator_modulating: boolean | null;
  damper_actuator_model: string | null;

  fan_model: string | null;
  fan_bearing_model: string | null;
  fan_bearing_stock_qty: number | null;
  fan_bearing_stock_location: string | null;
  fan_lubrication_type: string | null;
  fan_rotation_speed: number | null;

  motor_model: string | null;
  motor_nameplate: string | null;
  motor_power_kw: string | null;
  motor_voltage_v: string | null;
  motor_current_a: string | null;
  motor_bearing_model: string | null;
  motor_bearing_stock_qty: number | null;
  motor_bearing_stock_location: string | null;
  motor_start_mode: string | null;
  motor_wiring_mode: string | null;
  motor_cooling_mode: string | null;
  motor_lubrication_mode: string | null;
  high_voltage_motor_spare: string | null;
  high_voltage_spare_location: string | null;

  plc_model: string | null;
  central_control_mode: string | null;
  vfd_manufacturer: string | null;
  vfd_model: string | null;
  soft_starter_manufacturer: string | null;
  soft_starter_model: string | null;
  ash_conveying_mode: string | null;
  is_external_discharge: boolean | null;
  flue_gas_temp: string | null;
  emission_factor: string | null;
  supplier: string | null;

  remark: string | null;
  created_at: string | null;
  updated_at: string | null;
};

export type DustCollectorFieldType = 'text' | 'numeric' | 'boolean';

export type DustCollectorFieldDef = {
  key: keyof DustCollector;
  label: string;
  type: DustCollectorFieldType;
  options?: string[];
};

export type DustCollectorGroup = {
  title: string;
  fields: DustCollectorFieldDef[];
};

export const DUST_COLLECTOR_GROUPS: DustCollectorGroup[] = [
  {
    title: '基础定位',
    fields: [
      { key: 'device_no', label: '设备编号', type: 'text' },
      { key: 'main_system_code', label: '主系统编码', type: 'text' },
      { key: 'source_scope', label: '来源', type: 'text', options: ['集中', '单体', '原烧明细'] },
      { key: 'source_sheet', label: '来源 Sheet', type: 'text' },
      { key: 'factory_department', label: '所属厂部', type: 'text' },
      { key: 'branch_plant', label: '所属分厂', type: 'text' },
      { key: 'device_name', label: '设备名称', type: 'text' },
      { key: 'device_type', label: '除尘器类型', type: 'text', options: ['布袋', '滤筒'] },
      { key: 'unorganized_point', label: '对应无组织点位', type: 'text' },
      { key: 'commission_date', label: '投运日期', type: 'text' },
      { key: 'equip_status', label: '设备状态', type: 'text' },
    ],
  },
  {
    title: '本体过滤',
    fields: [
      { key: 'filter_area_m2', label: '过滤面积(m2)', type: 'numeric' },
      { key: 'filter_wind_speed', label: '过滤风速', type: 'numeric' },
      { key: 'design_air_volume_m3h', label: '设计风量(m3/h)工况', type: 'numeric' },
      { key: 'total_pressure', label: '全压', type: 'numeric' },
      { key: 'cleaning_mode', label: '清灰方式', type: 'text' },
      { key: 'collector_model', label: '除尘器型号', type: 'text' },
      { key: 'bag_room_count', label: '袋室数', type: 'numeric' },
      { key: 'hopper_count', label: '料仓数量', type: 'numeric' },
      { key: 'filter_count', label: '滤袋总数/装机量', type: 'numeric' },
      { key: 'filter_material', label: '布袋材质/滤料材质', type: 'text' },
      { key: 'filter_spec', label: '布袋尺寸/滤料规格', type: 'text' },
      { key: 'cage_spec', label: '袋笼尺寸', type: 'text' },
      { key: 'tube_sheet_size', label: '花板尺寸', type: 'text' },
      { key: 'tube_sheet_hole_diameter', label: '花板孔径', type: 'text' },
      { key: 'cage_material', label: '袋笼材料', type: 'text' },
      { key: 'latest_supplier', label: '最近一次供货厂家', type: 'text' },
    ],
  },
  {
    title: '脉冲与风门',
    fields: [
      { key: 'pulse_valve_model', label: '脉冲阀型号', type: 'text' },
      { key: 'pulse_valve_brand', label: '脉冲阀品牌', type: 'text' },
      { key: 'pulse_valve_count', label: '脉冲阀数量', type: 'numeric' },
      { key: 'has_pulse_controller', label: '是否有脉冲控制仪', type: 'boolean' },
      { key: 'damper_actuator_modulating', label: '风门执行器是否调节型', type: 'boolean' },
      { key: 'damper_actuator_model', label: '风门执行器型号规格', type: 'text' },
    ],
  },
  {
    title: '风机系统',
    fields: [
      { key: 'fan_model', label: '风机型号', type: 'text' },
      { key: 'fan_bearing_model', label: '风机轴承型号', type: 'text' },
      { key: 'fan_bearing_stock_qty', label: '风机轴承库存数量', type: 'numeric' },
      { key: 'fan_bearing_stock_location', label: '风机轴承库存位置', type: 'text' },
      { key: 'fan_lubrication_type', label: '润滑形式', type: 'text' },
      { key: 'fan_rotation_speed', label: '转速', type: 'numeric' },
    ],
  },
  {
    title: '电机系统',
    fields: [
      { key: 'motor_model', label: '电机型号规格', type: 'text' },
      { key: 'motor_nameplate', label: '电机铭牌', type: 'text' },
      { key: 'motor_power_kw', label: '电机功率(KW)', type: 'text' },
      { key: 'motor_voltage_v', label: '电机电压(V)', type: 'text' },
      { key: 'motor_current_a', label: '电机电流(A)', type: 'text' },
      { key: 'motor_bearing_model', label: '电机轴承型号', type: 'text' },
      { key: 'motor_bearing_stock_qty', label: '电机轴承库存数量', type: 'numeric' },
      { key: 'motor_bearing_stock_location', label: '电机轴承库存位置', type: 'text' },
      { key: 'motor_start_mode', label: '启动方式', type: 'text' },
      { key: 'motor_wiring_mode', label: '进线方式', type: 'text' },
      { key: 'motor_cooling_mode', label: '冷却方式', type: 'text' },
      { key: 'motor_lubrication_mode', label: '润滑方式', type: 'text' },
      { key: 'high_voltage_motor_spare', label: '高压电机有无备件', type: 'text' },
      { key: 'high_voltage_spare_location', label: '高压电机备件存放位置', type: 'text' },
    ],
  },
  {
    title: '电气自控',
    fields: [
      { key: 'plc_model', label: 'PLC型号', type: 'text' },
      { key: 'central_control_mode', label: '与中控通讯/硬线', type: 'text' },
      { key: 'vfd_manufacturer', label: '变频器厂家', type: 'text' },
      { key: 'vfd_model', label: '变频器型号规格', type: 'text' },
      { key: 'soft_starter_manufacturer', label: '软启动器厂家', type: 'text' },
      { key: 'soft_starter_model', label: '软启动器型号规格', type: 'text' },
    ],
  },
  {
    title: '输灰排放',
    fields: [
      { key: 'ash_conveying_mode', label: '输灰方式', type: 'text' },
      { key: 'is_external_discharge', label: '是否外排', type: 'boolean' },
      { key: 'flue_gas_temp', label: '排放口烟气温度(℃)', type: 'text' },
      { key: 'emission_factor', label: '废气污染排放因子', type: 'text' },
      { key: 'supplier', label: '供应商', type: 'text' },
      { key: 'remark', label: '备注', type: 'text' },
    ],
  },
];

export const DUST_COLLECTOR_FIELDS: DustCollectorFieldDef[] = DUST_COLLECTOR_GROUPS.flatMap(
  (group) => group.fields,
);

export const DUST_COLLECTOR_FIELD_MAP = new Map(
  DUST_COLLECTOR_FIELDS.map((field) => [String(field.key), field]),
);

export const DUST_COLLECTOR_NUMERIC_FIELDS = new Set<string>(
  DUST_COLLECTOR_FIELDS.filter((field) => field.type === 'numeric').map((field) =>
    String(field.key),
  ),
);
export const DUST_COLLECTOR_BOOLEAN_FIELDS = new Set<string>(
  DUST_COLLECTOR_FIELDS.filter((field) => field.type === 'boolean').map((field) =>
    String(field.key),
  ),
);

export function cleanCollectorText(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const text = String(value).replace(/\u00a0/g, ' ').trim();
  if (!text || /^[\/\\—–-]+$/.test(text)) return null;
  if (/^(无|待确认技术参数)$/i.test(text)) return null;
  return text;
}

export function cleanCollectorTextPreserve(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const text = String(value).replace(/\u00a0/g, ' ').trim();
  if (!text || /^[\/\\—–-]+$/.test(text)) return null;
  return text;
}

export function toCollectorNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (value === null || value === undefined) return null;
  const text = String(value).replace(/,/g, '').trim();
  if (!text || /^[\/\\—–-]+$/.test(text)) return null;
  if (/^(无|待确认技术参数)$/i.test(text)) return null;
  if (text.startsWith('=')) return null;
  const match = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/i.exec(text);
  if (!match) return null;
  const number = Number(match[0]);
  return Number.isFinite(number) ? number : null;
}

export function toCollectorBoolean(value: unknown): boolean | null {
  if (typeof value === 'boolean') return value;
  if (value === null || value === undefined) return null;
  const text = String(value).trim().toLowerCase();
  if (!text || text === '/' || text === '无' || text === '待确认技术参数') return null;
  if (/^(是|有|true|yes|y|1)$/.test(text)) return true;
  if (/^(否|false|no|n|0)$/.test(text)) return false;
  return null;
}

export function normalizeCommissionDate(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}`;
  }
  const text = String(value).trim();
  if (!text || /^(无|待确认技术参数|\/)$/.test(text)) return null;
  const match = /^(\d{4})\s*[./\-年]\s*(\d{1,2})/.exec(text);
  if (match) {
    const month = Number(match[2]);
    if (month >= 1 && month <= 12) {
      return `${match[1]}-${String(month).padStart(2, '0')}`;
    }
  }
  const compact = /^(\d{4})(\d{2})$/.exec(text);
  if (compact) return `${compact[1]}-${compact[2]}`;
  return null;
}

export function normalizeCollectorField(
  key: string,
  raw: unknown,
): string | number | boolean | null {
  if (DUST_COLLECTOR_BOOLEAN_FIELDS.has(key)) return toCollectorBoolean(raw);
  if (DUST_COLLECTOR_NUMERIC_FIELDS.has(key)) return toCollectorNumber(raw);
  if (key === 'high_voltage_motor_spare') return cleanCollectorTextPreserve(raw);
  if (key === 'commission_date') return normalizeCommissionDate(raw);
  return cleanCollectorText(raw);
}

export function collectorAgeOverTenYears(
  commissionDate: string | null | undefined,
  now: Date = new Date(),
): boolean {
  if (!commissionDate) return false;
  const match = /^(\d{4})-(\d{2})/.exec(commissionDate);
  if (!match) return false;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, 1);
  const cutoff = new Date(now.getFullYear() - 10, now.getMonth(), 1);
  return date < cutoff;
}

export type DustCollectorImportSheetSummary = {
  sheetName: string;
  sourceScope: string | null;
  headerRow: number | null;
  mappedFields: string[];
  created: number;
  updated: number;
  skipped: number;
  reason: string | null;
};

export type DustCollectorImportSummary = {
  ok: true;
  sheetsProcessed: number;
  headerRows: Array<{ sheetName: string; row: number | null }>;
  mappedFields: string[];
  created: number;
  updated: number;
  skippedRows: number;
  skipReasons: string[];
  sheets: DustCollectorImportSheetSummary[];
  warnings: string[];
};
