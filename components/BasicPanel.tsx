'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  BASIC_ATTACHMENT_TYPE_LABELS,
  type BasicArea,
  type BasicCheckEnriched,
  type BasicImportSummary,
} from '@/lib/basicTypes';

type RuleView = {
  rule_code: string;
  rule_name: string;
  object_type: string;
  operator: string;
  threshold: number | string | null;
  threshold_max: number | string | null;
  source_doc: string | null;
  enabled: boolean;
};

type RuleReadiness = {
  totalRules: number;
  enabledRules: number;
  thresholdConfiguredRules: number;
  runnableRules: number;
  checkSkipped: boolean;
  reason: string;
};

type RulesResponse = {
  rules: RuleView[];
  readiness: RuleReadiness;
};

const EMPTY_READINESS: RuleReadiness = {
  totalRules: 0,
  enabledRules: 0,
  thresholdConfiguredRules: 0,
  runnableRules: 0,
  checkSkipped: true,
  reason: '规则加载中',
};

function errorMessageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  return '请求失败';
}

async function readError(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: unknown; detail?: unknown };
    if (typeof body.error === 'string' && body.error) return body.error;
    if (typeof body.detail === 'string' && body.detail) return body.detail;
  } catch {
    // ignore
  }
  return `请求失败（${response.status}）`;
}

function formatDate(value: string | null | undefined): string {
  return value ? value.slice(0, 10) : '—';
}

function todayLocalDate(): string {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60_000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}

function uniqueSorted(values: Array<string | null | undefined>): string[] {
  return [...new Set(values.map((value) => value?.trim()).filter(Boolean) as string[])].sort(
    (a, b) => a.localeCompare(b, 'zh-CN'),
  );
}

export default function BasicPanel() {
  const [areas, setAreas] = useState<BasicArea[]>([]);
  const [checks, setChecks] = useState<BasicCheckEnriched[]>([]);
  const [rules, setRules] = useState<RuleView[]>([]);
  const [readiness, setReadiness] = useState<RuleReadiness>(EMPTY_READINESS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const [areaFilter, setAreaFilter] = useState('');
  const [responsibleFilter, setResponsibleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [keyword, setKeyword] = useState('');

  const [showAdd, setShowAdd] = useState(false);
  const [addArea, setAddArea] = useState('');
  const [addIssue, setAddIssue] = useState('');
  const [addDate, setAddDate] = useState(todayLocalDate());
  const [addResponsible, setAddResponsible] = useState('');
  const [addStatus, setAddStatus] = useState('未完成');
  const [addProcess, setAddProcess] = useState('');
  const [addRemark, setAddRemark] = useState('');
  const [adding, setAdding] = useState(false);

  const [editing, setEditing] = useState<BasicCheckEnriched | null>(null);
  const [editStatus, setEditStatus] = useState('未完成');
  const [editProcess, setEditProcess] = useState('');
  const [editResponsible, setEditResponsible] = useState('');
  const [editRemark, setEditRemark] = useState('');
  const [editingSaving, setEditingSaving] = useState(false);

  const [attachmentTarget, setAttachmentTarget] = useState<BasicCheckEnriched | null>(null);
  const [attachmentType, setAttachmentType] = useState('issue_photo');
  const [attachmentUrl, setAttachmentUrl] = useState('');
  const [attachmentRemark, setAttachmentRemark] = useState('');
  const [attachmentSaving, setAttachmentSaving] = useState(false);

  const [importing, setImporting] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importResult, setImportResult] = useState<BasicImportSummary | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const responsibleOptions = useMemo(
    () =>
      uniqueSorted([
        ...areas.map((area) => area.inspector),
        ...checks.map((check) => check.responsible_person),
      ]),
    [areas, checks],
  );

  const loadAreas = useCallback(async () => {
    const response = await fetch('/api/basic/areas', { cache: 'no-store' });
    if (!response.ok) throw new Error(await readError(response));
    const list = (await response.json()) as BasicArea[];
    setAreas(Array.isArray(list) ? list : []);
  }, []);

  const loadRules = useCallback(async () => {
    const response = await fetch('/api/basic/rules', { cache: 'no-store' });
    if (!response.ok) throw new Error(await readError(response));
    const data = (await response.json()) as RulesResponse;
    setRules(Array.isArray(data.rules) ? data.rules : []);
    setReadiness(data.readiness ?? EMPTY_READINESS);
  }, []);

  const loadChecks = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (areaFilter) params.set('area_id', areaFilter);
      if (responsibleFilter) params.set('responsible_person', responsibleFilter);
      if (statusFilter) params.set('finish_status', statusFilter);
      if (dateFrom) params.set('date_from', dateFrom);
      if (dateTo) params.set('date_to', dateTo);
      if (keyword.trim()) params.set('keyword', keyword.trim());

      const response = await fetch(
        `/api/basic/checks${params.toString() ? `?${params.toString()}` : ''}`,
        { cache: 'no-store' },
      );
      if (!response.ok) throw new Error(await readError(response));
      const list = (await response.json()) as BasicCheckEnriched[];
      setChecks(Array.isArray(list) ? list : []);
      setError(null);
    } catch (err) {
      setChecks([]);
      setError(errorMessageOf(err));
    } finally {
      setLoading(false);
    }
  }, [areaFilter, responsibleFilter, statusFilter, dateFrom, dateTo, keyword]);

  useEffect(() => {
    void (async () => {
      try {
        await Promise.all([loadAreas(), loadRules()]);
      } catch (err) {
        setError(errorMessageOf(err));
      }
    })();
  }, [loadAreas, loadRules]);

  useEffect(() => {
    void (async () => {
      await loadChecks();
    })();
  }, [loadChecks]);

  const stats = useMemo(() => {
    const completed = checks.filter((check) => check.is_completed).length;
    return {
      total: checks.length,
      incomplete: checks.length - completed,
      completed,
      responsible: new Set(
        checks.map((check) => check.responsible_person?.trim()).filter(Boolean),
      ).size,
      missingPhotos: checks.filter((check) => check.missing_photo).length,
    };
  }, [checks]);

  const clearFilters = () => {
    setAreaFilter('');
    setResponsibleFilter('');
    setStatusFilter('');
    setDateFrom('');
    setDateTo('');
    setKeyword('');
  };

  const openEdit = (check: BasicCheckEnriched) => {
    setEditing(check);
    setEditStatus(check.is_completed ? '已完成' : '未完成');
    setEditProcess(check.process_opinion ?? '');
    setEditResponsible(check.responsible_person ?? '');
    setEditRemark(check.remark ?? '');
    setError(null);
    setMessage(null);
  };

  const saveEdit = async (event: FormEvent) => {
    event.preventDefault();
    if (!editing || editingSaving) return;

    setEditingSaving(true);
    setError(null);
    setMessage(null);
    try {
      const response = await fetch('/api/basic/checks', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: editing.id,
          finish_status: editStatus,
          process_opinion: editProcess,
          responsible_person: editResponsible,
          remark: editRemark,
        }),
      });
      if (!response.ok) throw new Error(await readError(response));
      setMessage('问题完成情况已更新。');
      setEditing(null);
      await loadChecks();
    } catch (err) {
      setError(errorMessageOf(err));
    } finally {
      setEditingSaving(false);
    }
  };

  const openAttachment = (check: BasicCheckEnriched) => {
    setAttachmentTarget(check);
    setAttachmentType('issue_photo');
    const existing = check.attachments.find(
      (attachment) => attachment.attachment_type === 'issue_photo',
    );
    setAttachmentUrl(existing?.attachment_url ?? '');
    setAttachmentRemark(existing?.remark ?? '');
    setError(null);
    setMessage(null);
  };

  const changeAttachmentType = (check: BasicCheckEnriched | null, type: string) => {
    setAttachmentType(type);
    const existing = check?.attachments.find(
      (attachment) => attachment.attachment_type === type,
    );
    setAttachmentUrl(existing?.attachment_url ?? '');
    setAttachmentRemark(existing?.remark ?? '');
  };

  const submitAttachment = async (event: FormEvent) => {
    event.preventDefault();
    if (!attachmentTarget || attachmentSaving) return;
    if (!attachmentUrl.trim()) {
      setError('附件 URL 或“已填写”标记不能为空');
      return;
    }

    setAttachmentSaving(true);
    setError(null);
    setMessage(null);
    try {
      const response = await fetch('/api/basic/attachments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          check_id: attachmentTarget.id,
          attachment_type: attachmentType,
          attachment_url: attachmentUrl.trim(),
          remark: attachmentRemark || null,
        }),
      });
      if (!response.ok) throw new Error(await readError(response));
      setMessage('附件登记已保存。');
      setAttachmentTarget(null);
      await loadChecks();
    } catch (err) {
      setError(errorMessageOf(err));
    } finally {
      setAttachmentSaving(false);
    }
  };

  const submitAdd = async (event: FormEvent) => {
    event.preventDefault();
    if (adding) return;
    if (!addArea.trim() || !addIssue.trim()) {
      setError('区域和问题内容不能为空');
      return;
    }

    setAdding(true);
    setError(null);
    setMessage(null);
    try {
      const response = await fetch('/api/basic/checks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          area_name: addArea.trim(),
          issue_content: addIssue.trim(),
          check_date: addDate,
          responsible_person: addResponsible || null,
          finish_status: addStatus,
          process_opinion: addProcess || null,
          remark: addRemark || null,
        }),
      });
      if (!response.ok) throw new Error(await readError(response));
      setMessage('基础管理问题已新增。');
      setShowAdd(false);
      setAddArea('');
      setAddIssue('');
      setAddDate(todayLocalDate());
      setAddResponsible('');
      setAddStatus('未完成');
      setAddProcess('');
      setAddRemark('');
      await Promise.all([loadAreas(), loadChecks()]);
    } catch (err) {
      setError(errorMessageOf(err));
    } finally {
      setAdding(false);
    }
  };

  const handleImport = async (event: FormEvent) => {
    event.preventDefault();
    if (!importFile || importing) return;

    setImporting(true);
    setError(null);
    setMessage(null);
    setImportResult(null);
    try {
      const formData = new FormData();
      formData.append('file', importFile);
      const response = await fetch('/api/basic/import', {
        method: 'POST',
        body: formData,
      });
      if (!response.ok) throw new Error(await readError(response));
      const result = (await response.json()) as BasicImportSummary;
      setImportResult(result);
      setMessage(
        `导入完成：解析 ${result.parsedRows} 行，成功 ${result.successRows} 行，跳过 ${result.skippedRows} 行。`,
      );
      setImportFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      await Promise.all([loadAreas(), loadChecks(), loadRules()]);
    } catch (err) {
      setError(errorMessageOf(err));
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-slate-900">
              基础管理 · 原烧除尘检查问题清单
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              区域检查问题记录、整改完成跟踪、附件占位和规则阈值登记。
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              void (async () => {
                await Promise.all([loadAreas(), loadChecks(), loadRules()]);
              })();
            }}
            className="w-fit rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-50"
          >
            刷新
          </button>
        </div>

        {error ? (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        ) : null}
        {message ? (
          <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
            {message}
          </div>
        ) : null}

        <div className="mt-4 grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2 lg:grid-cols-6">
          <label className="text-sm text-slate-600">
            区域
            <select
              value={areaFilter}
              onChange={(event) => setAreaFilter(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
            >
              <option value="">全部区域</option>
              {areas.map((area) => (
                <option key={String(area.id)} value={String(area.id)}>
                  {area.area_name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm text-slate-600">
            责任人
            <select
              value={responsibleFilter}
              onChange={(event) => setResponsibleFilter(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
            >
              <option value="">全部责任人</option>
              {responsibleOptions.map((person) => (
                <option key={person} value={person}>
                  {person}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm text-slate-600">
            完成情况
            <select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
            >
              <option value="">全部状态</option>
              <option value="未完成">未完成</option>
              <option value="已完成">已完成</option>
            </select>
          </label>
          <label className="text-sm text-slate-600">
            起始日期
            <input
              type="date"
              value={dateFrom}
              onChange={(event) => setDateFrom(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
            />
          </label>
          <label className="text-sm text-slate-600">
            结束日期
            <input
              type="date"
              value={dateTo}
              onChange={(event) => setDateTo(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
            />
          </label>
          <label className="text-sm text-slate-600">
            关键字
            <input
              type="text"
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
              placeholder="问题/区域/责任人"
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
            />
          </label>
          <div className="sm:col-span-2 lg:col-span-6">
            <button
              type="button"
              onClick={clearFilters}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-50"
            >
              清除筛选
            </button>
          </div>
        </div>
      </section>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {[
          { label: '记录总数', value: stats.total, tone: 'text-slate-900' },
          { label: '未完成数', value: stats.incomplete, tone: 'text-orange-700' },
          { label: '已完成数', value: stats.completed, tone: 'text-emerald-700' },
          { label: '责任点数', value: stats.responsible, tone: 'text-blue-700' },
          { label: '缺失照片数', value: stats.missingPhotos, tone: 'text-red-700' },
        ].map((item) => (
          <div
            key={item.label}
            className="rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm"
          >
            <div className="text-xs text-slate-400">{item.label}</div>
            <div className={`mt-1 text-2xl font-semibold ${item.tone}`}>{item.value}</div>
          </div>
        ))}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-base font-semibold text-slate-900">导入原烧除尘基础管理检查问题清单</h3>
            <p className="mt-1 text-sm text-slate-500">
              支持“区域、问题内容、问题照片、检查日期、责任人、完成情况、整改照片、处理意见、备注”列。
            </p>
          </div>
        </div>
        <form onSubmit={handleImport} className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
          <label className="flex-1 text-sm text-slate-600">
            Excel 文件
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={(event) => setImportFile(event.target.files?.[0] ?? null)}
              className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-600 file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-slate-700"
            />
          </label>
          <button
            type="submit"
            disabled={!importFile || importing}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            {importing ? '导入中...' : '导入'}
          </button>
        </form>
        {importResult ? (
          <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
            <div>
              解析 {importResult.parsedRows} 行，成功 {importResult.successRows} 行，跳过{' '}
              {importResult.skippedRows} 行。
            </div>
            <div className="mt-1">
              区域新建 {importResult.areasCreated}，问题新增 {importResult.checksCreated}，更新{' '}
              {importResult.checksUpdated}，附件新增 {importResult.attachmentsInserted}，更新{' '}
              {importResult.attachmentsUpdated}。
            </div>
            <div className="mt-1">
              规则检查：
              <span className="font-medium text-slate-800">
                {importResult.ruleCheck.skipped ? '已跳过' : '待执行'}
              </span>
              <span className="ml-1 text-xs text-slate-500">{importResult.ruleCheck.reason}</span>
            </div>
            {importResult.warnings.length > 0 ? (
              <ul className="mt-2 max-h-28 list-inside list-disc overflow-auto text-xs text-amber-700">
                {importResult.warnings.slice(0, 20).map((warning, index) => (
                  <li key={`${warning}-${index}`}>{warning}</li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-slate-900">检查问题清单</h3>
          <button
            type="button"
            onClick={() => {
              setShowAdd((value) => !value);
              setError(null);
              setMessage(null);
            }}
            className="rounded-lg bg-slate-800 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-700"
          >
            {showAdd ? '收起新增' : '新增问题'}
          </button>
        </div>

        {showAdd ? (
          <form onSubmit={submitAdd} className="mt-4 grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="text-sm text-slate-600">
              区域
              <input
                type="text"
                list="basic-area-options"
                value={addArea}
                onChange={(event) => setAddArea(event.target.value)}
                placeholder="选择或输入区域"
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              />
              <datalist id="basic-area-options">
                {areas.map((area) => (
                  <option key={String(area.id)} value={area.area_name} />
                ))}
              </datalist>
            </label>
            <label className="text-sm text-slate-600">
              检查日期
              <input
                type="date"
                value={addDate}
                onChange={(event) => setAddDate(event.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              />
            </label>
            <label className="text-sm text-slate-600">
              责任人
              <input
                type="text"
                value={addResponsible}
                onChange={(event) => setAddResponsible(event.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              />
            </label>
            <label className="text-sm text-slate-600">
              完成情况
              <select
                value={addStatus}
                onChange={(event) => setAddStatus(event.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              >
                <option value="未完成">未完成</option>
                <option value="已完成">已完成</option>
              </select>
            </label>
            <label className="text-sm text-slate-600 sm:col-span-2 lg:col-span-4">
              问题内容
              <input
                type="text"
                value={addIssue}
                onChange={(event) => setAddIssue(event.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              />
            </label>
            <label className="text-sm text-slate-600 sm:col-span-2">
              处理意见
              <input
                type="text"
                value={addProcess}
                onChange={(event) => setAddProcess(event.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              />
            </label>
            <label className="text-sm text-slate-600 sm:col-span-2">
              备注
              <input
                type="text"
                value={addRemark}
                onChange={(event) => setAddRemark(event.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              />
            </label>
            <div className="sm:col-span-2 lg:col-span-4">
              <button
                type="submit"
                disabled={adding}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300"
              >
                {adding ? '保存中...' : '保存问题'}
              </button>
            </div>
          </form>
        ) : null}

        {loading ? (
          <p className="py-8 text-center text-sm text-slate-400">检查问题加载中...</p>
        ) : checks.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-400">暂无基础管理检查问题。</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="min-w-[1240px] text-left text-sm">
              <thead className="border-b border-slate-200 text-xs text-slate-500">
                <tr>
                  <th className="px-3 py-2">区域</th>
                  <th className="px-3 py-2">问题内容</th>
                  <th className="px-3 py-2">检查日期</th>
                  <th className="px-3 py-2">责任人</th>
                  <th className="px-3 py-2">完成情况</th>
                  <th className="px-3 py-2">处理意见</th>
                  <th className="px-3 py-2">备注</th>
                  <th className="px-3 py-2">附件状态</th>
                  <th className="px-3 py-2">操作</th>
                </tr>
              </thead>
              <tbody>
                {checks.map((check) => (
                  <tr key={String(check.id)} className="border-b border-slate-100 align-top">
                    <td className="px-3 py-2 font-medium text-slate-700">{check.area_name ?? '—'}</td>
                    <td className="px-3 py-2 text-slate-700">{check.issue_content}</td>
                    <td className="px-3 py-2 text-slate-500">{formatDate(check.check_date)}</td>
                    <td className="px-3 py-2 text-slate-500">{check.responsible_person ?? '—'}</td>
                    <td className="px-3 py-2">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                          check.is_completed
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-orange-50 text-orange-700'
                        }`}
                      >
                        {check.is_completed ? '已完成' : '未完成'}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-slate-500">{check.process_opinion ?? '—'}</td>
                    <td className="px-3 py-2 text-slate-500">{check.remark ?? '—'}</td>
                    <td className="px-3 py-2 text-xs text-slate-500">
                      <div>
                        问题照片：{check.has_issue_photo ? '已登记' : '缺失'}
                      </div>
                      <div>整改照片：{check.has_rectification_photo ? '已登记' : '缺失'}</div>
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => openEdit(check)}
                          className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                        >
                          编辑
                        </button>
                        <button
                          type="button"
                          onClick={() => openAttachment(check)}
                          className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                        >
                          附件
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {editing ? (
        <section className="rounded-2xl border border-blue-200 bg-blue-50/40 p-4 shadow-sm sm:p-6">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900">编辑完成情况</h3>
              <p className="mt-1 text-sm text-slate-500">
                {editing.area_name} · {editing.issue_content}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="text-sm text-slate-500 hover:text-slate-700"
            >
              取消
            </button>
          </div>
          <form onSubmit={saveEdit} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="text-sm text-slate-600">
              完成情况
              <select
                value={editStatus}
                onChange={(event) => setEditStatus(event.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              >
                <option value="未完成">未完成</option>
                <option value="已完成">已完成</option>
              </select>
            </label>
            <label className="text-sm text-slate-600">
              责任人
              <input
                type="text"
                value={editResponsible}
                onChange={(event) => setEditResponsible(event.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              />
            </label>
            <label className="text-sm text-slate-600 sm:col-span-2">
              处理意见
              <input
                type="text"
                value={editProcess}
                onChange={(event) => setEditProcess(event.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              />
            </label>
            <label className="text-sm text-slate-600 sm:col-span-2">
              备注
              <input
                type="text"
                value={editRemark}
                onChange={(event) => setEditRemark(event.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              />
            </label>
            <div className="sm:col-span-2 lg:col-span-4">
              <button
                type="submit"
                disabled={editingSaving}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300"
              >
                {editingSaving ? '保存中...' : '保存完成情况'}
              </button>
            </div>
          </form>
        </section>
      ) : null}

      {attachmentTarget ? (
        <section className="rounded-2xl border border-indigo-200 bg-indigo-50/40 p-4 shadow-sm sm:p-6">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900">登记附件</h3>
              <p className="mt-1 text-sm text-slate-500">
                {attachmentTarget.area_name} · {attachmentTarget.issue_content}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setAttachmentTarget(null)}
              className="text-sm text-slate-500 hover:text-slate-700"
            >
              取消
            </button>
          </div>
          <form onSubmit={submitAttachment} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="text-sm text-slate-600">
              附件类型
              <select
                value={attachmentType}
                onChange={(event) => changeAttachmentType(attachmentTarget, event.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              >
                <option value="issue_photo">{BASIC_ATTACHMENT_TYPE_LABELS.issue_photo}</option>
                <option value="rectification_photo">
                  {BASIC_ATTACHMENT_TYPE_LABELS.rectification_photo}
                </option>
              </select>
            </label>
            <label className="text-sm text-slate-600 sm:col-span-2">
              附件 URL / 已填写
              <input
                type="text"
                value={attachmentUrl}
                onChange={(event) => setAttachmentUrl(event.target.value)}
                placeholder="https://... 或 已填写"
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              />
            </label>
            <label className="text-sm text-slate-600">
              备注
              <input
                type="text"
                value={attachmentRemark}
                onChange={(event) => setAttachmentRemark(event.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              />
            </label>
            <div className="sm:col-span-2 lg:col-span-4">
              <button
                type="submit"
                disabled={attachmentSaving}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-300"
              >
                {attachmentSaving ? '保存中...' : '保存附件'}
              </button>
            </div>
          </form>
        </section>
      ) : null}

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-slate-900">规则与阈值</h3>
          <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-700">
            {readiness.checkSkipped ? '规则检查跳过' : '规则待执行'}
          </span>
        </div>
        <p className="mt-2 text-sm text-slate-500">{readiness.reason}</p>
        <p className="mt-1 text-xs text-slate-400">
          已登记 {readiness.totalRules} 条规则，启用 {readiness.enabledRules} 条，已配置阈值{' '}
          {readiness.thresholdConfiguredRules} 条，可执行 {readiness.runnableRules} 条。
        </p>
        {rules.length > 0 ? (
          <div className="mt-3 overflow-x-auto">
            <table className="min-w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="px-2 py-2">规则编码</th>
                  <th className="px-2 py-2">规则名称</th>
                  <th className="px-2 py-2">对象</th>
                  <th className="px-2 py-2">条件</th>
                  <th className="px-2 py-2">阈值</th>
                  <th className="px-2 py-2">启用</th>
                  <th className="px-2 py-2">来源文件</th>
                </tr>
              </thead>
              <tbody>
                {rules.map((rule) => (
                  <tr key={rule.rule_code} className="border-b border-slate-100">
                    <td className="px-2 py-2 font-mono text-[11px] text-slate-500">
                      {rule.rule_code}
                    </td>
                    <td className="px-2 py-2 text-slate-700">{rule.rule_name}</td>
                    <td className="px-2 py-2 text-slate-500">{rule.object_type}</td>
                    <td className="px-2 py-2 text-slate-500">{rule.operator}</td>
                    <td className="px-2 py-2 text-slate-500">
                      {rule.threshold ?? '待配置'}
                      {rule.threshold_max !== null ? ` ~ ${rule.threshold_max}` : ''}
                    </td>
                    <td className="px-2 py-2 text-slate-500">{rule.enabled ? '是' : '否'}</td>
                    <td className="px-2 py-2 text-slate-500">{rule.source_doc ?? '待配置'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>
    </div>
  );
}
