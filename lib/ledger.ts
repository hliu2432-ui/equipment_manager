export type DeviceRow = {
  id: number | string;
  device_no: string | null;
  device_name: string | null;
  device_category: string | null;
  install_addr: string | null;
  use_dept: string | null;
  device_type: string | null;
  device_variety: string | null;
  tank_date: string | null;
  safety_valve_date: string | null;
  pressure_gauge_date: string | null;
  equip_status: string | null;
  inspector: string | null;
  category: string | null;
  factory: string | null;
  reg_code: string | null;
  use_cert_no: string | null;
  manufacture_date: string | null;
  design_life: string | null;
  commission_date: string | null;
  tank_service_std: string | null;
  valve_service_std: string | null;
  gauge_service_std: string | null;
  inlet_dn: string | null;
  outlet_dn: string | null;
  outlet_length: string | null;
  frost_protection: string | null;
  updated_at: string | null;
};

export type DateTone = 'expired' | 'soon' | 'ok' | 'invalid';
export type DeviceTone = 'expired' | 'soon' | 'ok' | 'unknown';

export type DateInfo = {
  tone: DateTone;
  days: number | null;
  date: string;
  label: string;
};

export type DeviceStatus = {
  tone: DeviceTone;
  label: string;
  days: number | null;
};

export type LedgerStats = {
  total: number;
  expired: number;
  soon: number;
  ok: number;
  unknown: number;
};

const DAY_MS = 86_400_000;

export function parseDate(value: string | null): { date: Date; text: string } | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  if (Number.isNaN(date.getTime())) return null;
  return { date, text: `${match[1]}-${match[2]}-${match[3]}` };
}

/** 与今天零点比较，返回相差天数；正数=未来，负数=已过期 */
export function daysUntil(value: string | null): number | null {
  const parsed = parseDate(value);
  if (!parsed) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((parsed.date.getTime() - today.getTime()) / DAY_MS);
}

export function getDateInfo(value: string | null): DateInfo {
  if (!value) {
    return { tone: 'invalid', days: null, date: '—', label: '未填写' };
  }

  const parsed = parseDate(value);
  if (!parsed) {
    return { tone: 'invalid', days: null, date: value, label: '日期异常' };
  }

  const days = daysUntil(value);
  if (days === null) {
    return { tone: 'invalid', days: null, date: parsed.text, label: '日期异常' };
  }

  if (days < 0) {
    return { tone: 'expired', days, date: parsed.text, label: `已过期 ${Math.abs(days)} 天` };
  }

  if (days <= 30) {
    return {
      tone: 'soon',
      days,
      date: parsed.text,
      label: days === 0 ? '今天到期' : `剩 ${days} 天`,
    };
  }

  return { tone: 'ok', days, date: parsed.text, label: `剩 ${days} 天` };
}

/** 三类检验中最紧急的一项，决定整机状态 */
export function getDeviceStatus(row: DeviceRow): DeviceStatus {
  const infos = [
    getDateInfo(row.tank_date),
    getDateInfo(row.safety_valve_date),
    getDateInfo(row.pressure_gauge_date),
  ];
  const valid = infos.filter((info): info is DateInfo & { days: number } => info.days !== null);

  if (valid.length === 0) {
    const hasDate = infos.some((info) => info.date !== '—');
    return { tone: 'unknown', label: hasDate ? '日期异常' : '日期缺失', days: null };
  }

  const worst = valid.reduce((current, next) => (next.days < current.days ? next : current));
  return {
    tone: worst.tone === 'invalid' ? 'unknown' : worst.tone,
    label: worst.label,
    days: worst.days,
  };
}

export function getStats(rows: DeviceRow[]): LedgerStats {
  const stats: LedgerStats = { total: rows.length, expired: 0, soon: 0, ok: 0, unknown: 0 };
  for (const row of rows) {
    stats[getDeviceStatus(row).tone] += 1;
  }
  return stats;
}

export function formatUpdated(value: string | null): { date: string; time: string } {
  if (!value) return { date: '—', time: '' };
  const text = value.replace('T', ' ');
  const match = /(\d{4}-\d{2}-\d{2})[ ]?(\d{2}:\d{2})/.exec(text);
  if (match) return { date: match[1], time: match[2] };
  return { date: text.slice(0, 10) || '—', time: '' };
}

export function getDeviceType(row: DeviceRow): { key: 'special' | 'pressure'; label: string } {
  const value = (row.device_type ?? '').toLowerCase();
  const isPressure =
    value.includes('pressure') || value.includes('压力容器') || value.includes('简单压力');
  return isPressure
    ? { key: 'pressure', label: '简单压力容器' }
    : { key: 'special', label: '特种设备' };
}

export function getUsage(row: DeviceRow): '在用' | '停用' {
  const value = (row.equip_status ?? '').trim().toLowerCase();
  return value === '停用' || value === 'disabled' || value === 'inactive' || value === '0'
    ? '停用'
    : '在用';
}

export function getDepartments(rows: DeviceRow[]): string[] {
  const values = new Set<string>();
  for (const row of rows) {
    const value = row.use_dept?.trim();
    if (value) values.add(value);
  }
  return [...values].sort((a, b) => a.localeCompare(b, 'zh-CN'));
}

export function getInspectors(rows: DeviceRow[]): string[] {
  const values = new Set<string>();
  for (const row of rows) {
    const value = row.inspector?.trim();
    if (value) values.add(value);
  }
  return [...values].sort((a, b) => a.localeCompare(b, 'zh-CN'));
}
