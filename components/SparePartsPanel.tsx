'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import type {
  SparePartView,
  SparePartsImportSummary,
} from '@/lib/sparePartsTypes';
import {
  DEFAULT_NEAR_WARNING_RATIO,
  toQuantity,
} from '@/lib/sparePartsTypes';

type FilterState = {
  warehouse_location: string;
  category: string;
  install_location: string;
  warning_only: string;
  stock_status: string;
  keyword: string;
  near_ratio: string;
};

type SpareFormState = {
  warehouse_code: string;
  warehouse_location: string;
  part_no: string;
  part_name: string;
  spec: string;
  unit: string;
  category: string;
  opening_qty: string;
  inbound_qty: string;
  outbound_qty: string;
  safety_stock: string;
  install_location: string;
  operator: string;
  inbound_time: string;
  outbound_time: string;
  related_device: string;
  remark: string;
  image_flag: string;
};

const DEFAULT_FILTERS: FilterState = {
  warehouse_location: '',
  category: '',
  install_location: '',
  warning_only: '',
  stock_status: '',
  keyword: '',
  near_ratio: String(DEFAULT_NEAR_WARNING_RATIO),
};

const EMPTY_FORM: SpareFormState = {
  warehouse_code: '',
  warehouse_location: '',
  part_no: '',
  part_name: '',
  spec: '',
  unit: '',
  category: '',
  opening_qty: '0',
  inbound_qty: '0',
  outbound_qty: '0',
  safety_stock: '0',
  install_location: '',
  operator: '',
  inbound_time: '',
  outbound_time: '',
  related_device: '',
  remark: '',
  image_flag: '',
};

type RuleView = {
  rule_code: string;
  rule_name: string;
  object_type: string;
  operator: string;
  threshold: number | string | null;
  threshold_max: number | string | null;
  near_ratio?: number | string | null;
  source_doc: string | null;
  enabled: boolean;
  remark: string | null;
};

type RuleReadiness = {
  totalRules: number;
  enabledRules: number;
  thresholdConfiguredRules: number;
  runnableRules: number;
  checkSkipped: boolean;
  reason: string;
};

const EMPTY_READINESS: RuleReadiness = {
  totalRules: 0,
  enabledRules: 0,
  thresholdConfiguredRules: 0,
  runnableRules: 0,
  checkSkipped: true,
  reason: '规则加载中',
};

function toRuleList(data: unknown): { rules: RuleView[]; readiness: RuleReadiness } {
  if (Array.isArray(data)) {
    return { rules: data as RuleView[], readiness: EMPTY_READINESS };
  }
  if (!data || typeof data !== 'object') {
    return { rules: [], readiness: EMPTY_READINESS };
  }
  const record = data as {
    rules?: unknown;
    items?: unknown;
    readiness?: unknown;
  };
  const rules = Array.isArray(record.rules)
    ? (record.rules as RuleView[])
    : Array.isArray(record.items)
      ? (record.items as RuleView[])
      : [];
  const readiness =
    record.readiness && typeof record.readiness === 'object'
      ? (record.readiness as RuleReadiness)
      : EMPTY_READINESS;
  return { rules, readiness };
}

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

function currentQuarter(): string {
  const now = new Date();
  return `${now.getFullYear()}Q${Math.floor(now.getMonth() / 3) + 1}`;
}

function formatQty(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === '') return '0';
  const number = Number(value);
  return Number.isFinite(number) ? number.toFixed(2).replace(/\.?0+$/, '') : '0';
}

function filenameFromDisposition(header: string | null, fallback: string): string {
  if (!header) return fallback;
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(header);
  if (encoded?.[1]) {
    try {
      return decodeURIComponent(encoded[1]);
    } catch {
      // ignore
    }
  }
  const quoted = /filename="?([^";]+)"?/i.exec(header);
  return quoted?.[1] || fallback;
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function toForm(part: SparePartView): SpareFormState {
  return {
    warehouse_code: part.warehouse_code ?? '',
    warehouse_location: part.warehouse_location ?? '',
    part_no: part.part_no ?? '',
    part_name: part.part_name ?? '',
    spec: part.spec ?? '',
    unit: part.unit ?? '',
    category: part.category ?? '',
    opening_qty: formatQty(part.opening_qty),
    inbound_qty: formatQty(part.inbound_qty),
    outbound_qty: formatQty(part.outbound_qty),
    safety_stock: formatQty(part.safety_stock),
    install_location: part.install_location ?? '',
    operator: part.operator ?? '',
    inbound_time: part.inbound_time ?? '',
    outbound_time: part.outbound_time ?? '',
    related_device: part.related_device ?? '',
    remark: part.remark ?? '',
    image_flag: part.image_flag ?? '',
  };
}

export default function SparePartsPanel() {
  const [parts, setParts] = useState<SparePartView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [filters, setFilters] = useState<FilterState>(DEFAULT_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState<FilterState>(DEFAULT_FILTERS);

  const [editor, setEditor] = useState<{ mode: 'add' | 'edit'; id?: string | number } | null>(
    null,
  );
  const [form, setForm] = useState<SpareFormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const [importFile, setImportFile] = useState<File | null>(null);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<SparePartsImportSummary | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [exportingHistory, setExportingHistory] = useState(false);
  const [exportingPlan, setExportingPlan] = useState(false);
  const [quarter, setQuarter] = useState(currentQuarter());

  const [rules, setRules] = useState<RuleView[]>([]);
  const [readiness, setReadiness] = useState<RuleReadiness>(EMPTY_READINESS);
  const [rulesLoading, setRulesLoading] = useState(true);
  const [editingRule, setEditingRule] = useState<RuleView | null>(null);
  const [ruleThreshold, setRuleThreshold] = useState('');
  const [ruleNearRatio, setRuleNearRatio] = useState('');
  const [ruleEnabled, setRuleEnabled] = useState(false);
  const [ruleSourceDoc, setRuleSourceDoc] = useState('');
  const [ruleRemark, setRuleRemark] = useState('');
  const [ruleSaving, setRuleSaving] = useState(false);

  const loadParts = useCallback(async (active: FilterState) => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (active.warehouse_location.trim()) {
        params.set('warehouse_location', active.warehouse_location.trim());
      }
      if (active.category.trim()) params.set('category', active.category.trim());
      if (active.install_location.trim()) {
        params.set('install_location', active.install_location.trim());
      }
      if (active.warning_only) params.set('warning_only', active.warning_only);
      if (active.stock_status) params.set('stock_status', active.stock_status);
      if (active.keyword.trim()) params.set('keyword', active.keyword.trim());
      if (active.near_ratio.trim()) params.set('near_ratio', active.near_ratio.trim());

      const response = await fetch(
        `/api/spare-parts${params.toString() ? `?${params.toString()}` : ''}`,
        { cache: 'no-store' },
      );
      if (!response.ok) throw new Error(await readError(response));
      const data: unknown = await response.json();
      setParts(Array.isArray(data) ? (data as SparePartView[]) : []);
      setError(null);
    } catch (err) {
      setParts([]);
      setError(errorMessageOf(err));
    } finally {
      setLoading(false);
    }
  }, []);

  const loadRules = useCallback(async () => {
    setRulesLoading(true);
    try {
      const response = await fetch('/api/spare-parts/rules', { cache: 'no-store' });
      if (!response.ok) throw new Error(await readError(response));
      const data: unknown = await response.json();
      const normalized = toRuleList(data);
      setRules(normalized.rules);
      setReadiness(normalized.readiness);
    } catch (err) {
      setRules([]);
      setReadiness(EMPTY_READINESS);
      setError(errorMessageOf(err));
    } finally {
      setRulesLoading(false);
    }
  }, []);

  useEffect(() => {
    void (async () => {
      await loadParts(appliedFilters);
    })();
  }, [appliedFilters, loadParts]);

  useEffect(() => {
    void (async () => {
      await loadRules();
    })();
  }, [loadRules]);

  const stats = useMemo(() => {
    const warning = parts.filter((part) => part.is_warning).length;
    const inbound = parts.reduce((sum, part) => sum + toQuantity(part.inbound_qty), 0);
    const outbound = parts.reduce((sum, part) => sum + toQuantity(part.outbound_qty), 0);
    const totalBalance = parts.reduce(
      (sum, part) => sum + part.balance_qty_computed,
      0,
    );
    return { total: parts.length, warning, inbound, outbound, totalBalance };
  }, [parts]);

  const applyFilters = () => setAppliedFilters({ ...filters });
  const clearFilters = () => {
    setFilters(DEFAULT_FILTERS);
    setAppliedFilters(DEFAULT_FILTERS);
  };

  const openAdd = () => {
    setEditor({ mode: 'add' });
    setForm(EMPTY_FORM);
    setError(null);
    setMessage(null);
  };

  const openEdit = (part: SparePartView) => {
    setEditor({ mode: 'edit', id: part.id });
    setForm(toForm(part));
    setError(null);
    setMessage(null);
  };

  const updateForm = (field: keyof SpareFormState, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const savePart = async (event: FormEvent) => {
    event.preventDefault();
    if (!editor || saving) return;
    if (!form.part_name.trim()) {
      setError('物料名称不能为空');
      return;
    }

    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const payload = {
        ...(editor.mode === 'edit' ? { id: editor.id } : {}),
        warehouse_code: form.warehouse_code || null,
        warehouse_location: form.warehouse_location || null,
        part_no: form.part_no.trim(),
        part_name: form.part_name.trim(),
        spec: form.spec || null,
        unit: form.unit || null,
        category: form.category || null,
        opening_qty: form.opening_qty || 0,
        inbound_qty: form.inbound_qty || 0,
        outbound_qty: form.outbound_qty || 0,
        safety_stock: form.safety_stock || 0,
        install_location: form.install_location || null,
        operator: form.operator || null,
        inbound_time: form.inbound_time || null,
        outbound_time: form.outbound_time || null,
        related_device: form.related_device || null,
        remark: form.remark || null,
        image_flag: form.image_flag || null,
      };
      const response = await fetch('/api/spare-parts', {
        method: editor.mode === 'edit' ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!response.ok) throw new Error(await readError(response));
      setMessage(editor.mode === 'edit' ? '备件库存已更新。' : '备件库存已新增。');
      setEditor(null);
      setForm(EMPTY_FORM);
      await loadParts(appliedFilters);
    } catch (err) {
      setError(errorMessageOf(err));
    } finally {
      setSaving(false);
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
      const response = await fetch('/api/spare-parts/import', {
        method: 'POST',
        body: formData,
      });
      if (!response.ok) throw new Error(await readError(response));
      const result = (await response.json()) as SparePartsImportSummary;
      setImportResult(result);
      setMessage(
        `导入完成：解析 ${result.parsedRows} 行，成功 ${result.successRows} 行，跳过 ${result.skippedRows} 行。`,
      );
      setImportFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      await loadParts(appliedFilters);
    } catch (err) {
      setError(errorMessageOf(err));
    } finally {
      setImporting(false);
    }
  };

  const deletePart = async (part: SparePartView) => {
    if (!window.confirm(`确认删除备件“${part.part_name}”吗？`)) return;
    setError(null);
    setMessage(null);
    try {
      const response = await fetch(`/api/spare-parts?id=${encodeURIComponent(String(part.id))}`, {
        method: 'DELETE',
      });
      if (!response.ok) throw new Error(await readError(response));
      setMessage('备件库存已删除。');
      await loadParts(appliedFilters);
    } catch (err) {
      setError(errorMessageOf(err));
    }
  };

  const openRuleEdit = (rule: RuleView) => {
    setEditingRule(rule);
    setRuleThreshold(
      rule.threshold === null || rule.threshold === undefined ? '' : String(rule.threshold),
    );
    setRuleNearRatio(
      rule.near_ratio === null || rule.near_ratio === undefined
        ? ''
        : String(rule.near_ratio),
    );
    setRuleEnabled(Boolean(rule.enabled));
    setRuleSourceDoc(rule.source_doc ?? '');
    setRuleRemark(rule.remark ?? '');
    setError(null);
    setMessage(null);
  };

  const saveRule = async (event: FormEvent) => {
    event.preventDefault();
    if (!editingRule || ruleSaving) return;

    setRuleSaving(true);
    setError(null);
    setMessage(null);
    try {
      const response = await fetch('/api/spare-parts/rules', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rule_code: editingRule.rule_code,
          threshold: ruleThreshold.trim() ? ruleThreshold.trim() : null,
          near_ratio: ruleNearRatio.trim() ? ruleNearRatio.trim() : null,
          enabled: ruleEnabled,
          source_doc: ruleSourceDoc.trim() || null,
          remark: ruleRemark.trim() || null,
        }),
      });
      if (!response.ok) throw new Error(await readError(response));
      setMessage('规则与阈值已保存。');
      setEditingRule(null);
      await loadRules();
    } catch (err) {
      setError(errorMessageOf(err));
    } finally {
      setRuleSaving(false);
    }
  };

  const exportHistory = async () => {
    if (exportingHistory) return;
    setExportingHistory(true);
    setError(null);
    setMessage(null);
    try {
      const installLocation = filters.install_location.trim();
      const params = new URLSearchParams();
      if (installLocation) params.set('install_location', installLocation);
      const response = await fetch(
        `/api/spare-part-history/export${params.toString() ? `?${params.toString()}` : ''}`,
        { cache: 'no-store' },
      );
      if (!response.ok) throw new Error(await readError(response));
      const blob = await response.blob();
      downloadBlob(
        blob,
        filenameFromDisposition(
          response.headers.get('content-disposition'),
          'spare-part-history.csv',
        ),
      );
      setMessage(
        installLocation
          ? `已导出安装位置“${installLocation}”的备件履历。`
          : '未指定安装位置，已导出全部备件履历。',
      );
    } catch (err) {
      setError(errorMessageOf(err));
    } finally {
      setExportingHistory(false);
    }
  };

  const exportPurchasePlan = async () => {
    if (exportingPlan) return;
    if (!quarter.trim()) {
      setError('请输入采购计划季度');
      return;
    }
    setExportingPlan(true);
    setError(null);
    setMessage(null);
    try {
      const response = await fetch(
        `/api/purchase-plan/generate-and-export?quarter=${encodeURIComponent(quarter.trim())}`,
        { method: 'POST' },
      );
      if (!response.ok) throw new Error(await readError(response));
      const blob = await response.blob();
      downloadBlob(
        blob,
        filenameFromDisposition(
          response.headers.get('content-disposition'),
          'purchase-plan.csv',
        ),
      );
      setMessage('已按当前补货预警生成/更新采购计划并导出。');
    } catch (err) {
      setError(errorMessageOf(err));
    } finally {
      setExportingPlan(false);
    }
  };

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-slate-900">
              备件库存 · 库存总览
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              库存总览为主入口：可新增、导入、筛选，并从当前库存发起履历导出和采购计划生成。
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              void (async () => {
                await Promise.all([loadParts(appliedFilters), loadRules()]);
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

        <div className="mt-4 grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-sm text-slate-600">
            物料位置
            <input
              type="text"
              value={filters.warehouse_location}
              onChange={(event) =>
                setFilters((current) => ({
                  ...current,
                  warehouse_location: event.target.value,
                }))
              }
              placeholder="仓库位置"
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
            />
          </label>
          <label className="text-sm text-slate-600">
            类别
            <input
              type="text"
              value={filters.category}
              onChange={(event) =>
                setFilters((current) => ({ ...current, category: event.target.value }))
              }
              placeholder="类别"
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
            />
          </label>
          <label className="text-sm text-slate-600">
            安装位置
            <input
              type="text"
              value={filters.install_location}
              onChange={(event) =>
                setFilters((current) => ({
                  ...current,
                  install_location: event.target.value,
                }))
              }
              placeholder="如 1#除尘器"
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
            />
          </label>
          <label className="text-sm text-slate-600">
            是否补货预警
            <select
              value={filters.warning_only}
              onChange={(event) =>
                setFilters((current) => ({
                  ...current,
                  warning_only: event.target.value,
                }))
              }
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
            >
              <option value="">全部</option>
              <option value="1">是</option>
              <option value="0">否</option>
            </select>
          </label>
          <label className="text-sm text-slate-600">
            库存状态
            <select
              value={filters.stock_status}
              onChange={(event) =>
                setFilters((current) => ({
                  ...current,
                  stock_status: event.target.value,
                }))
              }
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
            >
              <option value="">全部</option>
              <option value="补货预警">补货预警</option>
              <option value="接近预警">接近预警</option>
              <option value="正常">正常</option>
            </select>
          </label>
          <label className="text-sm text-slate-600">
            关键字
            <input
              type="text"
              value={filters.keyword}
              onChange={(event) =>
                setFilters((current) => ({ ...current, keyword: event.target.value }))
              }
              placeholder="编码/名称/规格/备注"
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
            />
          </label>
          <label className="text-sm text-slate-600">
            接近预警系数
            <input
              type="number"
              min="1"
              step="0.05"
              value={filters.near_ratio}
              onChange={(event) =>
                setFilters((current) => ({ ...current, near_ratio: event.target.value }))
              }
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
            />
          </label>
          <div className="flex items-end gap-2">
            <button
              type="button"
              onClick={applyFilters}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              筛选
            </button>
            <button
              type="button"
              onClick={clearFilters}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
            >
              清除
            </button>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openAdd}
            className="rounded-lg bg-slate-800 px-3 py-2 text-sm font-medium text-white hover:bg-slate-700"
          >
            新增
          </button>
          <button
            type="button"
            onClick={exportHistory}
            disabled={exportingHistory}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {exportingHistory ? '导出中...' : '导出备件履历'}
          </button>
          <label className="flex items-center gap-2 text-sm text-slate-600">
            季度
            <input
              type="text"
              value={quarter}
              onChange={(event) => setQuarter(event.target.value)}
              placeholder="2026Q1"
              className="w-28 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
            />
          </label>
          <button
            type="button"
            onClick={exportPurchasePlan}
            disabled={exportingPlan}
            className="rounded-lg bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            {exportingPlan ? '生成中...' : '导出采购计划'}
          </button>
        </div>

        <form onSubmit={handleImport} className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
          <label className="flex-1 text-sm text-slate-600">
            导入备件库存 Excel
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
              处理 Sheet {importResult.sheetsProcessed} 个，解析 {importResult.parsedRows} 行，成功{' '}
              {importResult.successRows} 行，跳过 {importResult.skippedRows} 行。
            </div>
            <div className="mt-1">
              新增 {importResult.created}，更新 {importResult.updated}，生成履历{' '}
              {importResult.historyCreated} 条。
            </div>
            <div className="mt-1">
              识别表头行：{importResult.headerRow ?? '未识别'}；映射字段：
              {importResult.mappedFields.length > 0
                ? importResult.mappedFields.join('、')
                : '—'}
            </div>
            <div className="mt-1">
              跳过原因：
              {importResult.skipReasons.length > 0
                ? importResult.skipReasons.join('；')
                : '—'}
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

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {[
          { label: '备件总数', value: String(stats.total), tone: 'text-slate-900' },
          { label: '补货预警数', value: String(stats.warning), tone: 'text-red-700' },
          { label: '本期入库', value: formatQty(stats.inbound), tone: 'text-emerald-700' },
          { label: '本期出库', value: formatQty(stats.outbound), tone: 'text-amber-700' },
          {
            label: '结存总量',
            value: formatQty(stats.totalBalance),
            tone: 'text-blue-700',
          },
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

      {editor ? (
        <section className="rounded-2xl border border-blue-200 bg-blue-50/40 p-4 shadow-sm sm:p-6">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                {editor.mode === 'edit' ? '编辑备件库存' : '新增备件库存'}
              </h3>
              <p className="mt-1 text-sm text-slate-500">
                结存数量将按期初 + 入库 - 出库自动计算，并更新安全库存状态。
              </p>
            </div>
            <button
              type="button"
              onClick={() => setEditor(null)}
              className="text-sm text-slate-500 hover:text-slate-700"
            >
              取消
            </button>
          </div>
          <form onSubmit={savePart} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="text-sm text-slate-600">
              货位编码
              <input
                type="text"
                value={form.warehouse_code}
                onChange={(event) => updateForm('warehouse_code', event.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              />
            </label>
            <label className="text-sm text-slate-600">
              物料位置
              <input
                type="text"
                value={form.warehouse_location}
                onChange={(event) => updateForm('warehouse_location', event.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              />
            </label>
            <label className="text-sm text-slate-600">
              物料编号
              <input
                type="text"
                value={form.part_no}
                onChange={(event) => updateForm('part_no', event.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              />
            </label>
            <label className="text-sm text-slate-600">
              物料名称
              <input
                type="text"
                value={form.part_name}
                onChange={(event) => updateForm('part_name', event.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              />
            </label>
            <label className="text-sm text-slate-600">
              规格型号
              <input
                type="text"
                value={form.spec}
                onChange={(event) => updateForm('spec', event.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              />
            </label>
            <label className="text-sm text-slate-600">
              单位
              <input
                type="text"
                value={form.unit}
                onChange={(event) => updateForm('unit', event.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              />
            </label>
            <label className="text-sm text-slate-600">
              类别
              <input
                type="text"
                value={form.category}
                onChange={(event) => updateForm('category', event.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              />
            </label>
            <label className="text-sm text-slate-600">
              安装位置
              <input
                type="text"
                value={form.install_location}
                onChange={(event) => updateForm('install_location', event.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              />
            </label>
            <label className="text-sm text-slate-600">
              领用人
              <input
                type="text"
                value={form.operator}
                onChange={(event) => updateForm('operator', event.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              />
            </label>
            <label className="text-sm text-slate-600">
              入库时间
              <input
                type="text"
                value={form.inbound_time}
                onChange={(event) => updateForm('inbound_time', event.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              />
            </label>
            <label className="text-sm text-slate-600">
              出库时间
              <input
                type="text"
                value={form.outbound_time}
                onChange={(event) => updateForm('outbound_time', event.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              />
            </label>
            <label className="text-sm text-slate-600">
              关联设备
              <input
                type="text"
                value={form.related_device}
                onChange={(event) => updateForm('related_device', event.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              />
            </label>
            <label className="text-sm text-slate-600">
              图片 / 铭牌 / 实物图（占位）
              <input
                type="text"
                value={form.image_flag}
                onChange={(event) => updateForm('image_flag', event.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              />
            </label>
            <label className="text-sm text-slate-600">
              期初库存
              <input
                type="number"
                value={form.opening_qty}
                onChange={(event) => updateForm('opening_qty', event.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              />
            </label>
            <label className="text-sm text-slate-600">
              本期入库
              <input
                type="number"
                value={form.inbound_qty}
                onChange={(event) => updateForm('inbound_qty', event.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              />
            </label>
            <label className="text-sm text-slate-600">
              本期出库
              <input
                type="number"
                value={form.outbound_qty}
                onChange={(event) => updateForm('outbound_qty', event.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              />
            </label>
            <label className="text-sm text-slate-600">
              安全库存
              <input
                type="number"
                value={form.safety_stock}
                onChange={(event) => updateForm('safety_stock', event.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              />
            </label>
            <label className="text-sm text-slate-600 sm:col-span-2">
              备注
              <input
                type="text"
                value={form.remark}
                onChange={(event) => updateForm('remark', event.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              />
            </label>
            <div className="sm:col-span-2 lg:col-span-4">
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300"
              >
                {saving ? '保存中...' : '保存备件'}
              </button>
            </div>
          </form>
        </section>
      ) : null}

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
        <h3 className="text-base font-semibold text-slate-900">库存总览</h3>
        {loading ? (
          <p className="py-8 text-center text-sm text-slate-400">备件库存加载中...</p>
        ) : parts.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-400">暂无备件库存。</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="min-w-[2050px] text-left text-sm">
              <thead className="border-b border-slate-200 text-xs text-slate-500">
                <tr>
                  <th className="px-3 py-2">序号</th>
                  <th className="px-3 py-2">货位编码</th>
                  <th className="px-3 py-2">物料位置</th>
                  <th className="px-3 py-2">类别</th>
                  <th className="px-3 py-2">物料编号</th>
                  <th className="px-3 py-2">物料名称</th>
                  <th className="px-3 py-2">规格型号</th>
                  <th className="px-3 py-2">单位</th>
                  <th className="px-3 py-2">期初库存</th>
                  <th className="px-3 py-2">本期入库</th>
                  <th className="px-3 py-2">本期出库</th>
                  <th className="px-3 py-2">当前结存</th>
                  <th className="px-3 py-2">安全库存</th>
                  <th className="px-3 py-2">库存状态</th>
                  <th className="px-3 py-2">安装位置</th>
                  <th className="px-3 py-2">领用人</th>
                  <th className="px-3 py-2">入库时间</th>
                  <th className="px-3 py-2">出库时间</th>
                  <th className="px-3 py-2">关联设备</th>
                  <th className="px-3 py-2">备注</th>
                  <th className="px-3 py-2">图片</th>
                  <th className="px-3 py-2">操作</th>
                </tr>
              </thead>
              <tbody>
                {parts.map((part, index) => (
                  <tr key={String(part.id)} className="border-b border-slate-100">
                    <td className="px-3 py-2 text-slate-400">{index + 1}</td>
                    <td className="px-3 py-2 text-slate-500">
                      {part.warehouse_code ?? '—'}
                    </td>
                    <td className="px-3 py-2 text-slate-500">
                      {part.warehouse_location ?? '—'}
                    </td>
                    <td className="px-3 py-2 text-slate-500">{part.category ?? '—'}</td>
                    <td className="px-3 py-2 text-slate-500">{part.part_no || '—'}</td>
                    <td className="px-3 py-2 font-medium text-slate-700">
                      {part.part_name}
                    </td>
                    <td className="px-3 py-2 text-slate-500">{part.spec ?? '—'}</td>
                    <td className="px-3 py-2 text-slate-500">{part.unit ?? '—'}</td>
                    <td className="px-3 py-2 text-slate-500">{formatQty(part.opening_qty)}</td>
                    <td className="px-3 py-2 text-slate-500">{formatQty(part.inbound_qty)}</td>
                    <td className="px-3 py-2 text-slate-500">{formatQty(part.outbound_qty)}</td>
                    <td className="px-3 py-2 font-medium text-slate-700">
                      {formatQty(part.balance_qty_computed)}
                    </td>
                    <td className="px-3 py-2 text-slate-500">
                      {formatQty(part.safety_stock_computed)}
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                          part.is_warning
                            ? 'bg-red-50 text-red-700'
                            : part.is_near_warning
                              ? 'bg-amber-50 text-amber-700'
                              : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {part.stock_status_view}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-slate-500">
                      {part.install_location ?? '—'}
                    </td>
                    <td className="px-3 py-2 text-slate-500">{part.operator ?? '—'}</td>
                    <td className="px-3 py-2 text-slate-500">
                      {part.inbound_time ?? '—'}
                    </td>
                    <td className="px-3 py-2 text-slate-500">
                      {part.outbound_time ?? '—'}
                    </td>
                    <td className="px-3 py-2 text-slate-500">
                      {part.related_device ?? '—'}
                    </td>
                    <td className="px-3 py-2 text-slate-500">{part.remark ?? '—'}</td>
                    <td className="px-3 py-2 text-slate-500">{part.image_flag ?? '—'}</td>
                    <td className="px-3 py-2">
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => openEdit(part)}
                          className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                        >
                          编辑
                        </button>
                        <button
                          type="button"
                          onClick={() => void deletePart(part)}
                          className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50"
                        >
                          删除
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

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-slate-900">规则与阈值</h3>
          <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-700">
            {readiness.checkSkipped ? '规则检查跳过' : '规则可执行'}
          </span>
        </div>
        <p className="mt-2 text-sm text-slate-500">{readiness.reason}</p>

        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          {[
            ['已登记规则数', readiness.totalRules],
            ['启用数', readiness.enabledRules],
            ['已配置阈值数', readiness.thresholdConfiguredRules],
          ].map(([label, value]) => (
            <div
              key={String(label)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2"
            >
              <div className="text-xs text-slate-400">{label}</div>
              <div className="mt-1 text-lg font-semibold text-slate-700">{value}</div>
            </div>
          ))}
        </div>

        {rulesLoading ? (
          <p className="py-6 text-center text-sm text-slate-400">规则加载中...</p>
        ) : rules.length > 0 ? (
          <div className="mt-3 overflow-x-auto">
            <table className="min-w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="px-2 py-2">规则编码</th>
                  <th className="px-2 py-2">规则名称</th>
                  <th className="px-2 py-2">条件</th>
                  <th className="px-2 py-2">阈值</th>
                  <th className="px-2 py-2">启用</th>
                  <th className="px-2 py-2">来源文件</th>
                  <th className="px-2 py-2">操作</th>
                </tr>
              </thead>
              <tbody>
                {rules.map((rule) => (
                  <tr key={rule.rule_code} className="border-b border-slate-100">
                    <td className="px-2 py-2 font-mono text-[11px] text-slate-500">
                      {rule.rule_code}
                    </td>
                    <td className="px-2 py-2 text-slate-700">{rule.rule_name}</td>
                    <td className="px-2 py-2 text-slate-500">{rule.operator}</td>
                    <td className="px-2 py-2 text-slate-500">
                      <div>{rule.threshold ?? '待配置'}</div>
                      {rule.near_ratio !== null && rule.near_ratio !== undefined ? (
                        <div className="text-[11px] text-slate-400">
                          近警系数 {rule.near_ratio}
                        </div>
                      ) : null}
                    </td>
                    <td className="px-2 py-2 text-slate-500">{rule.enabled ? '是' : '否'}</td>
                    <td className="px-2 py-2 text-slate-500">
                      {rule.source_doc ?? '待配置'}
                    </td>
                    <td className="px-2 py-2">
                      <button
                        type="button"
                        onClick={() => openRuleEdit(rule)}
                        className="rounded-lg border border-slate-200 px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                      >
                        编辑
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="py-6 text-center text-sm text-slate-400">暂无规则。</p>
        )}

        {editingRule ? (
          <form
            onSubmit={saveRule}
            className="mt-4 grid gap-3 rounded-xl border border-blue-200 bg-blue-50/40 p-3 sm:grid-cols-2 lg:grid-cols-5"
          >
            <div className="sm:col-span-2 lg:col-span-5">
              <div className="text-sm font-semibold text-slate-800">
                编辑规则：{editingRule.rule_name}
              </div>
              <div className="mt-1 font-mono text-[11px] text-slate-500">
                {editingRule.rule_code}
              </div>
            </div>
            <label className="text-sm text-slate-600">
              threshold
              <input
                type="number"
                step="any"
                value={ruleThreshold}
                onChange={(event) => setRuleThreshold(event.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              />
            </label>
            <label className="text-sm text-slate-600">
              near_ratio
              <input
                type="number"
                step="0.05"
                value={ruleNearRatio}
                onChange={(event) => setRuleNearRatio(event.target.value)}
                placeholder="如 1.2"
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              />
            </label>
            <label className="text-sm text-slate-600">
              enabled
              <select
                value={ruleEnabled ? 'true' : 'false'}
                onChange={(event) => setRuleEnabled(event.target.value === 'true')}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              >
                <option value="false">false</option>
                <option value="true">true</option>
              </select>
            </label>
            <label className="text-sm text-slate-600 sm:col-span-2">
              来源文件
              <input
                type="text"
                value={ruleSourceDoc}
                onChange={(event) => setRuleSourceDoc(event.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              />
            </label>
            <label className="text-sm text-slate-600 sm:col-span-2">
              remark
              <input
                type="text"
                value={ruleRemark}
                onChange={(event) => setRuleRemark(event.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              />
            </label>
            <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-5">
              <button
                type="submit"
                disabled={ruleSaving}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300"
              >
                {ruleSaving ? '保存中...' : '保存规则'}
              </button>
              <button
                type="button"
                onClick={() => setEditingRule(null)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
              >
                取消
              </button>
            </div>
          </form>
        ) : null}
      </section>
    </div>
  );
}
