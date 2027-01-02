import type {
  BasicArea,
  BasicAttachment,
  BasicCheck,
  BasicImportSummary,
} from './basicTypes';
import {
  BASIC_ATTACHMENT_FILLED,
  normalizeBasicFinishStatus,
} from './basicTypes';
import { getBasicRuleReadinessFromDb } from './basicRules';
import {
  insertRowReturningId,
  selectRows,
  updateRowById,
  type RowValues,
} from './serverDb';

type BasicField =
  | 'area_code'
  | 'area_name'
  | 'workshop'
  | 'issue_content'
  | 'issue_photo'
  | 'check_date'
  | 'responsible_person'
  | 'finish_status'
  | 'rectification_photo'
  | 'process_opinion'
  | 'remark';

type ParsedRow = {
  sheetName: string;
  line: number;
  areaName: string;
  areaCode: string;
  workshop: string;
  issueContent: string;
  checkDate: string | null;
  responsiblePerson: string;
  finishStatus: string;
  processOpinion: string;
  remark: string;
  issuePhoto: string | null;
  rectificationPhoto: string | null;
};

type ParsedSheet = {
  sheetName: string;
  rows: ParsedRow[];
  parsedRows: number;
  skippedRows: number;
};

type SheetMerge = {
  s: { r: number; c: number };
  e: { r: number; c: number };
};

const MAX_WARNINGS = 200;

function addWarning(warnings: string[], message: string): void {
  if (warnings.length < MAX_WARNINGS) warnings.push(message);
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function cellText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return '';
    return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
  }
  if (typeof value === 'boolean') return value ? '是' : '否';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  return String(value).replace(/\u00a0/g, ' ').trim();
}

function isSkippedCell(value: string): boolean {
  const text = value.trim();
  if (!text) return true;
  return /^[\/\\\-—–]+$/.test(text) || /^(n\/?a|na|null|none|无|不适用)$/i.test(text);
}

function cleanText(value: unknown): string {
  const text = cellText(value).trim();
  return isSkippedCell(text) ? '' : text;
}

function normalizeDateText(value: string): string | null {
  const text = value.trim();
  if (!text || isSkippedCell(text)) return null;
  let match = /^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?(?:\s+.*)?$/.exec(text);
  if (!match) match = /^(\d{4})(\d{2})(\d{2})$/.exec(text);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }
  return `${year}-${pad(month)}-${pad(day)}`;
}

function compactHeader(value: string): string {
  return value
    .toLowerCase()
    .replace(/[\s_\-—–/\\|:：,，.。()（）\[\]【】]+/g, '');
}

function headerScore(row: string[]): number {
  const text = row.join(' ').toLowerCase();
  const patterns: Array<[RegExp, number]> = [
    [/问题内容|检查问题|问题描述/, 6],
    [/区域名称|区域|作业区/, 4],
    [/问题照片|问题图片/, 4],
    [/检查日期|日期/, 4],
    [/责任人|责任点检/, 4],
    [/完成情况|整改情况/, 4],
    [/整改照片|整改图片/, 4],
    [/处理意见|整改意见/, 3],
    [/备注/, 2],
    [/车间/, 2],
  ];
  return patterns.reduce(
    (score, [pattern, weight]) => score + (pattern.test(text) ? weight : 0),
    0,
  );
}

function findHeaderRow(table: string[][]): number | null {
  let best = -1;
  let bestScore = 0;
  for (let index = 0; index < Math.min(table.length, 30); index += 1) {
    const score = headerScore(table[index] ?? []);
    if (score > bestScore) {
      bestScore = score;
      best = index;
    }
  }
  return best >= 0 && bestScore >= 4 ? best : null;
}

function mapHeader(header: string): BasicField | null {
  const compact = compactHeader(header);
  if (/问题照片|问题图片|问题附件/.test(compact)) return 'issue_photo';
  if (/整改照片|整改图片|整改附件/.test(compact)) return 'rectification_photo';
  if (/区域编码|区域代码/.test(compact)) return 'area_code';
  if (/区域名称|区域|作业区/.test(compact)) return 'area_name';
  if (/车间/.test(compact)) return 'workshop';
  if (/问题内容|检查问题|问题描述/.test(compact)) return 'issue_content';
  if (/检查日期|日期/.test(compact)) return 'check_date';
  if (/责任人|责任点检/.test(compact)) return 'responsible_person';
  if (/完成情况|整改情况|完成状态/.test(compact)) return 'finish_status';
  if (/处理意见|整改意见/.test(compact)) return 'process_opinion';
  if (/备注/.test(compact)) return 'remark';
  return null;
}

function isBasicSheet(table: string[][], sheetName: string): boolean {
  const text = [sheetName, ...table.slice(0, 20).map((row) => row.join(' '))]
    .join(' ')
    .toLowerCase();
  if (/简单压力容器|储气罐|压力容器|安全阀|压力表|储气/.test(text)) return false;
  const hasFields = /问题内容/.test(text) && /完成情况/.test(text);
  if (!hasFields) return false;
  if (/基础管理|检查问题|问题清单/.test(text)) return true;
  return /区域/.test(text) && /问题内容/.test(text) && /完成情况/.test(text);
}

function parsePhotoValue(value: unknown): string | null {
  const text = cellText(value).trim();
  if (isSkippedCell(text)) return null;

  if (/^data:image\//i.test(text) || /^<img\b/i.test(text)) {
    return BASIC_ATTACHMENT_FILLED;
  }

  const url = /https?:\/\/[^\s]+/i.exec(text);
  if (url) return url[0].slice(0, 1000);
  if (/^(?:www\.|\/)/i.test(text) && text.length <= 1000) return text;

  return BASIC_ATTACHMENT_FILLED;
}

function expandMergedCells(matrix: string[][], merges: SheetMerge[] | undefined): string[][] {
  if (!merges || merges.length === 0) return matrix;
  const result = matrix.map((row) => [...row]);

  for (const merge of merges) {
    const value = result[merge.s.r]?.[merge.s.c] ?? '';
    if (!value) continue;
    for (let rowIndex = merge.s.r; rowIndex <= merge.e.r; rowIndex += 1) {
      if (!result[rowIndex]) result[rowIndex] = [];
      for (let columnIndex = merge.s.c; columnIndex <= merge.e.c; columnIndex += 1) {
        if (!result[rowIndex][columnIndex]) result[rowIndex][columnIndex] = value;
      }
    }
  }

  return result;
}

async function readWorkbookSheets(
  data: ArrayBuffer | Uint8Array,
): Promise<Array<{ sheetName: string; rows: string[][] }>> {
  let XLSX: typeof import('xlsx');
  try {
    XLSX = await import('xlsx');
  } catch {
    throw new Error('Excel 解析组件加载失败，请稍后重试');
  }

  const workbook = XLSX.read(data, {
    type: 'array',
    cellDates: true,
    dense: false,
    cellHTML: false,
    cellNF: false,
    cellStyles: false,
    cellFormula: false,
    bookFiles: false,
    bookVBA: false,
    sheetStubs: false,
  });

  const sheets: Array<{ sheetName: string; rows: string[][] }> = [];
  for (const sheetName of workbook.SheetNames) {
    const worksheet = workbook.Sheets[sheetName];
    if (!worksheet) continue;

    const rows = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
      header: 1,
      defval: '',
      raw: true,
      blankrows: true,
    });
    const matrix = rows.map((row) =>
      Array.isArray(row) ? row.map((cell) => cellText(cell)) : [],
    );
    const expanded = expandMergedCells(
      matrix,
      worksheet['!merges'] as SheetMerge[] | undefined,
    );
    if (expanded.some((row) => row.some((cell) => cell.trim()))) {
      sheets.push({ sheetName, rows: expanded });
    }
  }

  if (sheets.length === 0) throw new Error('Excel 文件里没有有效工作表');
  return sheets;
}

function isFilterRow(row: string[]): boolean {
  const values = row.map((cell) => cell.trim()).filter(Boolean);
  if (values.length === 0) return true;
  if (values.some((value) => /^(筛选|筛选行|筛[选選]|合计|小计|总计)$/.test(value))) {
    return true;
  }
  return /^(合计|小计|总计|筛选|填表人|审核人|说明)/.test(values.join(' '));
}

function parseSheet(
  table: string[][],
  sheetName: string,
  warnings: string[],
): ParsedSheet {
  const parsed: ParsedSheet = {
    sheetName,
    rows: [],
    parsedRows: 0,
    skippedRows: 0,
  };

  if (!isBasicSheet(table, sheetName)) {
    addWarning(warnings, `[${sheetName}] 非基础管理检查问题 Sheet，已跳过`);
    return parsed;
  }

  const headerRow = findHeaderRow(table);
  if (headerRow === null) {
    addWarning(warnings, `[${sheetName}] 未识别到基础管理清单表头，已跳过`);
    return parsed;
  }

  const header = table[headerRow] ?? [];
  const columns: Partial<Record<BasicField, number>> = {};
  header.forEach((cell, columnIndex) => {
    const field = mapHeader(cell);
    if (field && columns[field] === undefined) columns[field] = columnIndex;
  });

  for (let rowIndex = headerRow + 1; rowIndex < table.length; rowIndex += 1) {
    const row = table[rowIndex] ?? [];
    if (row.every((cell) => !String(cell ?? '').trim())) continue;
    parsed.parsedRows += 1;
    const line = rowIndex + 1;

    if (isFilterRow(row)) {
      parsed.skippedRows += 1;
      continue;
    }

    const areaName = cleanText(row[columns.area_name ?? -1]);
    const issueContent = cleanText(row[columns.issue_content ?? -1]);
    if (!areaName || !issueContent) {
      parsed.skippedRows += 1;
      addWarning(warnings, `[${sheetName}] 第 ${line} 行缺少区域或问题内容，已跳过`);
      continue;
    }

    const checkDateText = cleanText(row[columns.check_date ?? -1]);
    const checkDate = normalizeDateText(checkDateText);
    if (!checkDate) {
      parsed.skippedRows += 1;
      addWarning(
        warnings,
        `[${sheetName}] 第 ${line} 行检查日期缺失或格式无法识别：${checkDateText}`,
      );
      continue;
    }

    parsed.rows.push({
      sheetName,
      line,
      areaName,
      areaCode: cleanText(row[columns.area_code ?? -1]) || areaName,
      workshop: cleanText(row[columns.workshop ?? -1]),
      issueContent,
      checkDate,
      responsiblePerson: cleanText(row[columns.responsible_person ?? -1]),
      finishStatus: normalizeBasicFinishStatus(
        cleanText(row[columns.finish_status ?? -1]),
      ),
      processOpinion: cleanText(row[columns.process_opinion ?? -1]),
      remark: cleanText(row[columns.remark ?? -1]),
      issuePhoto: parsePhotoValue(row[columns.issue_photo ?? -1]),
      rectificationPhoto: parsePhotoValue(row[columns.rectification_photo ?? -1]),
    });
  }

  return parsed;
}

function areaKey(value: string): string {
  return value.trim().toLowerCase();
}

async function persistRows(
  rows: ParsedRow[],
  now: string,
): Promise<{
  successRows: number;
  areasMatched: number;
  areasCreated: number;
  checksCreated: number;
  checksUpdated: number;
  attachmentsInserted: number;
  attachmentsUpdated: number;
}> {
  const existingAreas = await selectRows<BasicArea>('run_basic_area');
  const areaByName = new Map<string, BasicArea>();
  const areaByCode = new Map<string, BasicArea>();
  for (const area of existingAreas) {
    if (area.area_name) areaByName.set(areaKey(area.area_name), area);
    if (area.area_code) areaByCode.set(areaKey(area.area_code), area);
  }

  const areaUpdates = new Map<string, RowValues>();
  const areaMatches = new Set<string>();
  const areaCreations = new Set<string>();

  const resolveArea = async (row: ParsedRow): Promise<BasicArea> => {
    let area = areaByCode.get(areaKey(row.areaCode)) ?? areaByName.get(areaKey(row.areaName));
    if (area) {
      areaMatches.add(String(area.id));
      if (row.workshop && !area.workshop) {
        area = { ...area, workshop: row.workshop };
        areaUpdates.set(String(area.id), {
          ...(areaUpdates.get(String(area.id)) ?? {}),
          workshop: row.workshop,
          updated_at: now,
        });
      }
      return area;
    }

    const values: RowValues = {
      area_code: row.areaCode,
      main_system_code: null,
      area_name: row.areaName,
      workshop: row.workshop || null,
      inspector: row.responsiblePerson || null,
      equip_status: '在用',
      remark: null,
      created_at: now,
      updated_at: now,
    };
    const id = await insertRowReturningId('run_basic_area', values);
    if (id === null) throw new Error(`创建基础管理区域失败：${row.areaName}`);

    area = {
      id,
      area_code: row.areaCode,
      main_system_code: null,
      area_name: row.areaName,
      workshop: row.workshop || null,
      inspector: row.responsiblePerson || null,
      equip_status: '在用',
      remark: null,
      created_at: now,
      updated_at: now,
    };
    areaByName.set(areaKey(area.area_name), area);
    areaByCode.set(areaKey(area.area_code), area);
    areaCreations.add(String(id));
    return area;
  };

  const existingChecks = await selectRows<BasicCheck>('run_basic_check');
  const checkByKey = new Map<string, BasicCheck>();
  for (const check of existingChecks) {
    if (check.check_date) {
      checkByKey.set(
        `${String(check.area_id)}|${check.check_date}|${check.issue_content.trim()}`,
        check,
      );
    }
  }

  const existingAttachments = await selectRows<BasicAttachment>('run_basic_attachment');
  const attachmentByKey = new Map<string, BasicAttachment>();
  for (const attachment of existingAttachments) {
    attachmentByKey.set(
      `${String(attachment.check_id)}|${attachment.attachment_type}`,
      attachment,
    );
  }

  let successRows = 0;
  let checksCreated = 0;
  let checksUpdated = 0;
  let attachmentsInserted = 0;
  let attachmentsUpdated = 0;

  for (const row of rows) {
    const area = await resolveArea(row);
    const key = `${String(area.id)}|${row.checkDate ?? ''}|${row.issueContent}`;
    const existing = checkByKey.get(key);
    let checkId: string | number;

    if (existing) {
      checkId = existing.id;
      await updateRowById('run_basic_check', checkId, {
        area_name: row.areaName,
        responsible_person:
          row.responsiblePerson || existing.responsible_person,
        finish_status: row.finishStatus,
        process_opinion: row.processOpinion || existing.process_opinion,
        remark: row.remark || existing.remark,
        updated_at: now,
      });
      checksUpdated += 1;
    } else {
      const id = await insertRowReturningId('run_basic_check', {
        area_id: area.id,
        area_name: row.areaName,
        issue_content: row.issueContent,
        check_date: row.checkDate,
        responsible_person: row.responsiblePerson || null,
        finish_status: row.finishStatus,
        process_opinion: row.processOpinion || null,
        remark: row.remark || null,
        created_at: now,
        updated_at: now,
      });
      if (id === null) {
        throw new Error(`创建基础管理问题失败：${row.areaName}/${row.issueContent}`);
      }
      checkId = id;
      checksCreated += 1;
      checkByKey.set(key, {
        id,
        area_id: area.id,
        area_name: row.areaName,
        issue_content: row.issueContent,
        check_date: row.checkDate,
        responsible_person: row.responsiblePerson || null,
        finish_status: row.finishStatus,
        process_opinion: row.processOpinion || null,
        remark: row.remark || null,
        created_at: now,
        updated_at: now,
      });
    }

    const photos: Array<[string, string | null]> = [
      ['issue_photo', row.issuePhoto],
      ['rectification_photo', row.rectificationPhoto],
    ];

    for (const [type, value] of photos) {
      if (!value) continue;
      const attachment = attachmentByKey.get(`${String(checkId)}|${type}`);
      if (attachment) {
        const existingValue = attachment.attachment_url?.trim() ?? '';
        const nextValue =
          value === BASIC_ATTACHMENT_FILLED && existingValue && !existingValue.includes('已填写')
            ? existingValue
            : value;
        if (nextValue !== existingValue || attachment.area_id !== area.id) {
          await updateRowById('run_basic_attachment', attachment.id, {
            area_id: area.id,
            attachment_url: nextValue,
          });
          attachment.attachment_url = nextValue;
          attachment.area_id = area.id;
          attachmentsUpdated += 1;
        }
      } else {
        const id = await insertRowReturningId('run_basic_attachment', {
          check_id: checkId,
          area_id: area.id,
          attachment_type: type,
          attachment_url: value,
          remark: null,
          created_at: now,
        });
        if (id === null) {
          throw new Error(`创建基础管理附件失败：${row.areaName}/${type}`);
        }
        attachmentByKey.set(`${String(checkId)}|${type}`, {
          id,
          check_id: checkId,
          area_id: area.id,
          attachment_type: type,
          attachment_url: value,
          remark: null,
          created_at: now,
        });
        attachmentsInserted += 1;
      }
    }

    successRows += 1;
  }

  for (const [id, values] of areaUpdates) {
    await updateRowById('run_basic_area', id, values);
  }

  return {
    successRows,
    areasMatched: areaMatches.size,
    areasCreated: areaCreations.size,
    checksCreated,
    checksUpdated,
    attachmentsInserted,
    attachmentsUpdated,
  };
}

async function importBasicTablesInternal(
  tables: Array<{ sheetName: string; rows: string[][] }>,
): Promise<BasicImportSummary> {
  const warnings: string[] = [];
  const parsedRows: ParsedRow[] = [];
  let parsedTotal = 0;

  for (const table of tables) {
    const parsed = parseSheet(table.rows, table.sheetName, warnings);
    parsedRows.push(...parsed.rows);
    parsedTotal += parsed.parsedRows;
  }

  if (parsedRows.length === 0) {
    const detail = warnings.length > 0 ? `：${warnings.slice(0, 5).join('；')}` : '';
    throw new Error(`未识别到可导入的基础管理检查问题${detail}`);
  }

  const readiness = await getBasicRuleReadinessFromDb();
  const result = await persistRows(parsedRows, new Date().toISOString());
  const successRows = result.successRows;

  return {
    ok: true,
    sheetsProcessed: tables.length,
    parsedRows: parsedTotal,
    skippedRows: parsedTotal - successRows,
    ...result,
    warnings,
    ruleCheck: {
      skipped: readiness.checkSkipped,
      reason: readiness.reason,
      totalRules: readiness.totalRules,
      enabledRules: readiness.enabledRules,
      thresholdConfiguredRules: readiness.thresholdConfiguredRules,
      runnableRules: readiness.runnableRules,
    },
  };
}

export async function importBasicTables(
  tables: Array<{ sheetName: string; rows: unknown[][] }>,
): Promise<BasicImportSummary> {
  const normalized = tables.map((table) => ({
    sheetName: table.sheetName || 'Sheet1',
    rows: table.rows.map((row) => (Array.isArray(row) ? row.map((cell) => cellText(cell)) : [])),
  }));
  return importBasicTablesInternal(normalized);
}

export async function importBasicWorkbook(
  data: ArrayBuffer | Uint8Array,
): Promise<BasicImportSummary> {
  const sheets = await readWorkbookSheets(data);
  return importBasicTablesInternal(sheets);
}
