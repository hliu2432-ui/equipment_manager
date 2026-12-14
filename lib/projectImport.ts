import type { MaintenanceProjectInput } from './dbClient';

type ProjectField =
  | 'seq'
  | 'order_no'
  | 'project_name'
  | 'inspector'
  | 'contractor'
  | 'week_days'
  | 'labor_main'
  | 'labor_sub'
  | 'total_labor'
  | 'cost'
  | 'risk_level'
  | 'remark'
  | 'week_range'
  | 'project_category'
  | 'is_high_risk_work';

export type ProjectImportResult = {
  rows: MaintenanceProjectInput[];
  skipped: Array<{ line: number; reason: string }>;
  headers: string[];
};

const FIELD_ALIASES: Record<ProjectField, string[]> = {
  seq: ['序号', '编号', '项目序号'],
  order_no: ['委托单号', '委托编号', '工单号', '订单号'],
  project_name: ['项目名称', '项目名', '检修项目', '检修项目名称'],
  inspector: ['点检方', '点检人', '点检单位', '点检部门'],
  contractor: ['检修方', '施工方', '承修方', '检修单位'],
  week_days: [
    '预计施工(星期)',
    '预计施工（星期）',
    '预计星期',
    '施工星期',
    '预计施工星期',
    '预计施工',
  ],
  labor_main: ['人工', '主修人工', '主修', '主修工时'],
  labor_sub: ['辅修人工', '辅工', '辅修', '辅修工时'],
  total_labor: ['总人工', '合计人工', '总工时', '合计工时'],
  cost: ['费用', '金额', '检修费用', '项目费用'],
  risk_level: ['高危等级', '风险等级', '高危级别', '作业等级'],
  remark: ['备注', '说明', '备注信息'],
  week_range: ['周范围', '周次', '施工周', '计划周'],
  project_category: ['项目分类', '分类', '类型', '项目类型'],
  is_high_risk_work: ['高危作业', '是否高危作业', '高危作业项目'],
};

function normalizeHeader(value: string): string {
  return value
    .replace(/^\uFEFF/, '')
    .replace(/\s+/g, '')
    .replace(/（/g, '(')
    .replace(/）/g, ')')
    .toLowerCase();
}

const HEADER_MAP = new Map<string, ProjectField>();
for (const [field, aliases] of Object.entries(FIELD_ALIASES) as Array<[ProjectField, string[]]>) {
  for (const alias of aliases) HEADER_MAP.set(normalizeHeader(alias), field);
}

function text(value: string | undefined): string | null {
  const result = (value ?? '').trim();
  return result || null;
}

function number(value: string | undefined): number | null {
  if (value === undefined) return null;
  const raw = value.replace(/[¥￥,\s]/g, '').trim();
  if (!raw) return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

function booleanValue(value: string | undefined): boolean {
  const raw = (value ?? '').trim().toLowerCase();
  return raw === '是' || raw === 'true' || raw === '1' || raw === 'yes' || raw === 'y' || raw === '高危';
}

export function parseProjectTable(table: string[][]): ProjectImportResult {
  const headerRow = table[0] ?? [];
  const headers = headerRow.map((header) => header.trim());
  const fields = headerRow.map((header) => HEADER_MAP.get(normalizeHeader(header)) ?? null);

  const used = new Set<ProjectField>();
  for (let index = 0; index < fields.length; index += 1) {
    const field = fields[index];
    if (field && used.has(field)) fields[index] = null;
    else if (field) used.add(field);
  }

  const rows: MaintenanceProjectInput[] = [];
  const skipped: Array<{ line: number; reason: string }> = [];

  for (let lineIndex = 1; lineIndex < table.length; lineIndex += 1) {
    const cells = table[lineIndex] ?? [];
    if (cells.every((cell) => !cell.trim())) continue;

    const record: Record<string, string> = {};
    fields.forEach((field, columnIndex) => {
      if (field) record[field] = cells[columnIndex] ?? '';
    });

    const projectName = text(record.project_name);
    if (!projectName) {
      skipped.push({ line: lineIndex + 1, reason: '项目名称为空' });
      continue;
    }

    const laborMain = number(record.labor_main);
    const laborSub = number(record.labor_sub);
    const totalLabor = number(record.total_labor) ?? (laborMain ?? 0) + (laborSub ?? 0);

    rows.push({
      seq: number(record.seq) ?? undefined,
      order_no: text(record.order_no),
      project_name: projectName,
      project_category: text(record.project_category) ?? '其他',
      is_high_risk_work: booleanValue(record.is_high_risk_work),
      inspector: text(record.inspector),
      contractor: text(record.contractor),
      week_days: text(record.week_days),
      labor_main: laborMain,
      labor_sub: laborSub,
      total_labor: totalLabor,
      cost: number(record.cost),
      risk_level: text(record.risk_level),
      remark: text(record.remark),
      week_range: text(record.week_range),
    });
  }

  return { rows, skipped, headers };
}
