export type BasicArea = {
  id: string | number;
  area_code: string;
  main_system_code: string | null;
  area_name: string;
  workshop: string | null;
  inspector: string | null;
  equip_status: string | null;
  remark: string | null;
  created_at: string | null;
  updated_at: string | null;
};

export type BasicCheck = {
  id: string | number;
  area_id: string | number;
  area_name: string | null;
  issue_content: string;
  check_date: string | null;
  responsible_person: string | null;
  finish_status: string;
  process_opinion: string | null;
  remark: string | null;
  created_at: string | null;
  updated_at: string | null;
};

export type BasicAttachmentType = 'issue_photo' | 'rectification_photo';

export type BasicAttachment = {
  id: string | number;
  check_id: string | number;
  area_id: string | number;
  attachment_type: string;
  attachment_url: string | null;
  remark: string | null;
  created_at: string | null;
};

export type BasicCheckEnriched = BasicCheck & {
  area_code?: string | null;
  workshop?: string | null;
  is_completed: boolean;
  has_issue_photo: boolean;
  has_rectification_photo: boolean;
  missing_photo: boolean;
  attachments: BasicAttachment[];
};

export const BASIC_ATTACHMENT_FILLED = '已填写';

export const BASIC_ATTACHMENT_TYPE_LABELS: Record<string, string> = {
  issue_photo: '问题照片',
  rectification_photo: '整改照片',
};

export function normalizeBasicFinishStatus(value: unknown): '已完成' | '未完成' {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) return '未完成';
  if (/未完成|未整改|未闭环|进行中|处理中|待整改|未处理/.test(text)) {
    return '未完成';
  }
  if (/已完成|已整改|已闭环|完成/.test(text)) return '已完成';
  if (/^是$|^yes$/i.test(text)) return '已完成';
  if (/^否$|^no$/i.test(text)) return '未完成';
  return '未完成';
}

export function isBasicCompleted(status: unknown): boolean {
  return normalizeBasicFinishStatus(status) === '已完成';
}

export function attachmentHasPhoto(
  attachments: BasicAttachment[],
  type: BasicAttachmentType,
): boolean {
  return attachments.some(
    (attachment) =>
      attachment.attachment_type === type &&
      Boolean(
        attachment.attachment_url?.trim() ||
          attachment.remark?.trim() ||
          attachment.attachment_type,
      ),
  );
}

export type BasicImportRuleCheck = {
  skipped: boolean;
  reason: string;
  totalRules: number;
  enabledRules: number;
  thresholdConfiguredRules: number;
  runnableRules: number;
};

export type BasicImportSummary = {
  ok: true;
  sheetsProcessed: number;
  parsedRows: number;
  successRows: number;
  skippedRows: number;
  areasMatched: number;
  areasCreated: number;
  checksCreated: number;
  checksUpdated: number;
  attachmentsInserted: number;
  attachmentsUpdated: number;
  warnings: string[];
  ruleCheck: BasicImportRuleCheck;
};
