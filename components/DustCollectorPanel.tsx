'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  DUST_COLLECTOR_GROUPS,
  collectorAgeOverTenYears,
  type DustCollector,
  type DustCollectorFieldDef,
  type DustCollectorImportSummary,
} from '@/lib/dustCollectorTypes';

type FilterState = {
  department: string;
  plant: string;
  type: string;
  scope: string;
  cleaning_mode: string;
  keyword: string;
};

type RuleView = {
  rule_code: string;
  rule_name: string;
  object_type: string;
  operator: string;
  threshold: number | string | null;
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

const EMPTY_FILTERS: FilterState = {
  department: '',
  plant: '',
  type: '',
  scope: '',
  cleaning_mode: '',
  keyword: '',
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

function toList<T>(data: unknown): T[] {
  if (Array.isArray(data)) return data as T[];
  if (data && typeof data === 'object') {
    const items = (data as { items?: unknown }).items;
    if (Array.isArray(items)) return items as T[];
  }
  return [];
}

function uniqueOptions(values: Array<string | null | undefined>): string[] {
  return [...new Set(values.map((value) => value?.trim()).filter(Boolean) as string[])].sort(
    (a, b) => a.localeCompare(b, 'zh-CN'),
  );
}

function emptyForm(): Record<string, string> {
  const form: Record<string, string> = {};
  for (const group of DUST_COLLECTOR_GROUPS) {
    for (const field of group.fields) {
      form[String(field.key)] = field.key === 'equip_status' ? '在用' : '';
    }
  }
  return form;
}

function toForm(collector: DustCollector): Record<string, string> {
  const form: Record<string, string> = {};
  for (const group of DUST_COLLECTOR_GROUPS) {
    for (const field of group.fields) {
      const value = collector[field.key];
      if (typeof value === 'boolean') {
        form[String(field.key)] = value ? 'true' : 'false';
      } else {
        form[String(field.key)] = value === null || value === undefined ? '' : String(value);
      }
    }
  }
  return form;
}

function displayValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? '是' : '否';
  return String(value);
}

export default function DustCollectorPanel() {
  const [items, setItems] = useState<DustCollector[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [filters, setFilters] = useState<FilterState>(EMPTY_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState<FilterState>(EMPTY_FILTERS);

  const [viewing, setViewing] = useState<DustCollector | null>(null);
  const [editor, setEditor] = useState<{ mode: 'add' | 'edit'; id?: string | number } | null>(
    null,
  );
  const [form, setForm] = useState<Record<string, string>>(emptyForm);
  const [saving, setSaving] = useState(false);

  const [importFile, setImportFile] = useState<File | null>(null);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<DustCollectorImportSummary | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [rules, setRules] = useState<RuleView[]>([]);
  const [readiness, setReadiness] = useState<RuleReadiness>(EMPTY_READINESS);
  const [rulesLoading, setRulesLoading] = useState(true);
  const [editingRule, setEditingRule] = useState<RuleView | null>(null);
  const [ruleThreshold, setRuleThreshold] = useState('');
  const [ruleEnabled, setRuleEnabled] = useState(false);
  const [ruleSourceDoc, setRuleSourceDoc] = useState('');
  const [ruleRemark, setRuleRemark] = useState('');
  const [ruleSaving, setRuleSaving] = useState(false);

  const departmentOptions = useMemo(
    () => uniqueOptions(items.map((item) => item.factory_department)),
    [items],
  );
  const plantOptions = useMemo(
    () => uniqueOptions(items.map((item) => item.branch_plant)),
    [items],
  );
  const cleaningOptions = useMemo(
    () => uniqueOptions(items.map((item) => item.cleaning_mode)),
    [items],
  );

  const loadItems = useCallback(async (active: FilterState) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: '1', pageSize: '1000' });
      if (active.department.trim()) params.set('department', active.department.trim());
      if (active.plant.trim()) params.set('plant', active.plant.trim());
      if (active.type) params.set('type', active.type);
      if (active.scope) params.set('scope', active.scope);
      if (active.cleaning_mode.trim()) {
        params.set('cleaning_mode', active.cleaning_mode.trim());
      }
      if (active.keyword.trim()) params.set('keyword', active.keyword.trim());
      const response = await fetch(`/api/dust-collector?${params.toString()}`, {
        cache: 'no-store',
      });
      if (!response.ok) throw new Error(await readError(response));
      const data: unknown = await response.json();
      const list = toList<DustCollector>(data);
      setItems(list);
      setTotal(
        data && typeof data === 'object' && 'total' in data
          ? Number((data as { total?: unknown }).total) || list.length
          : list.length,
      );
      setError(null);
    } catch (err) {
      setItems([]);
      setTotal(0);
      setError(errorMessageOf(err));
    } finally {
      setLoading(false);
    }
  }, []);

  const loadRules = useCallback(async () => {
    setRulesLoading(true);
    try {
      const response = await fetch('/api/dust-collector/rules', { cache: 'no-store' });
      if (!response.ok) throw new Error(await readError(response));
      const data = (await response.json()) as {
        rules?: unknown;
        items?: unknown;
        readiness?: RuleReadiness;
      };
      setRules(
        Array.isArray(data.rules)
          ? (data.rules as RuleView[])
          : Array.isArray(data.items)
            ? (data.items as RuleView[])
            : [],
      );
      setReadiness(data.readiness ?? EMPTY_READINESS);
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
      await loadItems(appliedFilters);
    })();
  }, [appliedFilters, loadItems]);

  useEffect(() => {
    void (async () => {
      await loadRules();
    })();
  }, [loadRules]);

  const stats = useMemo(() => {
    const bag = items.filter((item) => item.device_type === '布袋').length;
    const tube = items.filter((item) => item.device_type === '滤筒').length;
    return {
      total: items.length,
      central: items.filter((item) => item.source_scope === '集中').length,
      single: items.filter((item) => item.source_scope === '单体').length,
      original: items.filter((item) => item.source_scope === '原烧明细').length,
      bag,
      tube,
      oldAge: items.filter((item) => collectorAgeOverTenYears(item.commission_date)).length,
    };
  }, [items]);

  const applyFilters = () => setAppliedFilters({ ...filters });
  const clearFilters = () => {
    setFilters(EMPTY_FILTERS);
    setAppliedFilters(EMPTY_FILTERS);
  };

  const openAdd = () => {
    setEditor({ mode: 'add' });
    setForm(emptyForm());
    setViewing(null);
    setError(null);
    setMessage(null);
  };

  const openEdit = (item: DustCollector) => {
    setEditor({ mode: 'edit', id: item.id });
    setForm(toForm(item));
    setViewing(null);
    setError(null);
    setMessage(null);
  };

  const saveItem = async (event: FormEvent) => {
    event.preventDefault();
    if (!editor || saving) return;
    if (!(form.device_name ?? '').trim()) {
      setError('设备名称不能为空');
      return;
    }
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const payload: Record<string, unknown> = {};
      for (const group of DUST_COLLECTOR_GROUPS) {
        for (const field of group.fields) {
          const raw = form[String(field.key)] ?? '';
          if (field.type === 'boolean') {
            payload[String(field.key)] = raw === '' ? null : raw === 'true';
          } else if (field.type === 'numeric') {
            payload[String(field.key)] = raw.trim() === '' ? null : raw.trim();
          } else {
            payload[String(field.key)] = raw.trim() === '' ? null : raw.trim();
          }
        }
      }
      const response = await fetch(
        editor.mode === 'edit'
          ? `/api/dust-collector?id=${encodeURIComponent(String(editor.id))}`
          : '/api/dust-collector',
        {
          method: editor.mode === 'edit' ? 'PATCH' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        },
      );
      if (!response.ok) throw new Error(await readError(response));
      setMessage(editor.mode === 'edit' ? '除尘本体已更新。' : '除尘本体已新增。');
      setEditor(null);
      setForm(emptyForm());
      await loadItems(appliedFilters);
    } catch (err) {
      setError(errorMessageOf(err));
    } finally {
      setSaving(false);
    }
  };

  const deleteItem = async (item: DustCollector) => {
    if (!window.confirm(`确认删除“${item.device_name}”吗？`)) return;
    setError(null);
    setMessage(null);
    try {
      const response = await fetch(
        `/api/dust-collector?id=${encodeURIComponent(String(item.id))}`,
        { method: 'DELETE' },
      );
      if (!response.ok) throw new Error(await readError(response));
      setMessage('除尘本体已删除。');
      if (viewing && String(viewing.id) === String(item.id)) setViewing(null);
      await loadItems(appliedFilters);
    } catch (err) {
      setError(errorMessageOf(err));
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
      const response = await fetch('/api/dust-collector/import', {
        method: 'POST',
        body: formData,
      });
      if (!response.ok) throw new Error(await readError(response));
      const result = (await response.json()) as DustCollectorImportSummary;
      setImportResult(result);
      setMessage(
        `导入完成：新增 ${result.created}，更新 ${result.updated}，跳过 ${result.skippedRows}。`,
      );
      setImportFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      await loadItems(appliedFilters);
    } catch (err) {
      setError(errorMessageOf(err));
    } finally {
      setImporting(false);
    }
  };

  const openRuleEdit = (rule: RuleView) => {
    setEditingRule(rule);
    setRuleThreshold(
      rule.threshold === null || rule.threshold === undefined ? '' : String(rule.threshold),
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
      const response = await fetch('/api/dust-collector/rules', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rule_code: editingRule.rule_code,
          threshold: ruleThreshold.trim() ? ruleThreshold.trim() : null,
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

  const renderField = (field: DustCollectorFieldDef) => {
    const key = String(field.key);
    const value = form[key] ?? '';
    if (field.type === 'boolean') {
      return (
        <select
          value={value}
          onChange={(event) => setForm((current) => ({ ...current, [key]: event.target.value }))}
          className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
        >
          <option value="">未填</option>
          <option value="true">是</option>
          <option value="false">否</option>
        </select>
      );
    }
    if (field.options) {
      return (
        <select
          value={value}
          onChange={(event) => setForm((current) => ({ ...current, [key]: event.target.value }))}
          className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
        >
          <option value="">未填</option>
          {field.options.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      );
    }
    return (
      <input
        type={field.type === 'numeric' ? 'number' : 'text'}
        step={field.type === 'numeric' ? 'any' : undefined}
        value={value}
        onChange={(event) => setForm((current) => ({ ...current, [key]: event.target.value }))}
        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
      />
    );
  };

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-slate-900">
              设备台账 · 除尘本体
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              兼容炼铁除尘器汇总表与原烧除尘设备明细，登记本体、过滤、脉冲、风机、电机、电气和输灰排放参数。
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              void (async () => {
                await Promise.all([loadItems(appliedFilters), loadRules()]);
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

        <div className="mt-4 grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="text-sm text-slate-600">
            所属厂部
            <select
              value={filters.department}
              onChange={(event) =>
                setFilters((current) => ({ ...current, department: event.target.value }))
              }
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
            >
              <option value="">全部厂部</option>
              {departmentOptions.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm text-slate-600">
            所属分厂
            <select
              value={filters.plant}
              onChange={(event) =>
                setFilters((current) => ({ ...current, plant: event.target.value }))
              }
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
            >
              <option value="">全部分厂</option>
              {plantOptions.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm text-slate-600">
            来源
            <select
              value={filters.scope}
              onChange={(event) =>
                setFilters((current) => ({ ...current, scope: event.target.value }))
              }
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
            >
              <option value="">全部来源</option>
              <option value="集中">集中</option>
              <option value="单体">单体</option>
              <option value="原烧明细">原烧明细</option>
            </select>
          </label>
          <label className="text-sm text-slate-600">
            除尘器类型
            <select
              value={filters.type}
              onChange={(event) =>
                setFilters((current) => ({ ...current, type: event.target.value }))
              }
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
            >
              <option value="">全部类型</option>
              <option value="布袋">布袋</option>
              <option value="滤筒">滤筒</option>
            </select>
          </label>
          <label className="text-sm text-slate-600">
            清灰方式
            <select
              value={filters.cleaning_mode}
              onChange={(event) =>
                setFilters((current) => ({ ...current, cleaning_mode: event.target.value }))
              }
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
            >
              <option value="">全部清灰方式</option>
              {cleaningOptions.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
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
              placeholder="名称/设备编号/供应商/无组织点位"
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
            <button
              type="button"
              onClick={openAdd}
              className="rounded-lg bg-slate-800 px-3 py-2 text-sm font-medium text-white hover:bg-slate-700"
            >
              新增
            </button>
          </div>
        </div>

        <form onSubmit={handleImport} className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
          <label className="flex-1 text-sm text-slate-600">
            导入除尘本体 Excel
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls"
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
              处理 Sheet {importResult.sheetsProcessed} 个，新增 {importResult.created}，更新{' '}
              {importResult.updated}，跳过 {importResult.skippedRows}。
            </div>
            <div className="mt-1">
              跳过原因：
              {importResult.skipReasons.length > 0
                ? importResult.skipReasons.join('；')
                : '—'}
            </div>
            <div className="mt-1">
              识别字段：
              {importResult.mappedFields.length > 0
                ? importResult.mappedFields.join('、')
                : '—'}
            </div>
            <div className="mt-2 overflow-x-auto">
              <table className="min-w-[720px] text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="px-2 py-1">Sheet</th>
                    <th className="px-2 py-1">来源</th>
                    <th className="px-2 py-1">表头行</th>
                    <th className="px-2 py-1">新增</th>
                    <th className="px-2 py-1">更新</th>
                    <th className="px-2 py-1">跳过</th>
                    <th className="px-2 py-1">原因</th>
                  </tr>
                </thead>
                <tbody>
                  {importResult.sheets.map((sheet) => (
                    <tr key={sheet.sheetName} className="border-b border-slate-100">
                      <td className="px-2 py-1 text-slate-600">{sheet.sheetName}</td>
                      <td className="px-2 py-1 text-slate-500">{sheet.sourceScope ?? '—'}</td>
                      <td className="px-2 py-1 text-slate-500">{sheet.headerRow ?? '—'}</td>
                      <td className="px-2 py-1 text-slate-500">{sheet.created}</td>
                      <td className="px-2 py-1 text-slate-500">{sheet.updated}</td>
                      <td className="px-2 py-1 text-slate-500">{sheet.skipped}</td>
                      <td className="px-2 py-1 text-slate-500">{sheet.reason ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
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

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
        {[
          { label: '除尘本体总数', value: String(stats.total), tone: 'text-slate-900' },
          { label: '集中除尘数', value: String(stats.central), tone: 'text-blue-700' },
          { label: '单体除尘数', value: String(stats.single), tone: 'text-indigo-700' },
          { label: '原烧明细数', value: String(stats.original), tone: 'text-amber-700' },
          {
            label: '布袋/滤筒数',
            value: `${stats.bag} / ${stats.tube}`,
            tone: 'text-emerald-700',
          },
          { label: '投运超10年数', value: String(stats.oldAge), tone: 'text-red-700' },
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

      {viewing ? (
        <section className="rounded-2xl border border-blue-200 bg-blue-50/30 p-4 shadow-sm sm:p-6">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900">除尘本体详情</h3>
              <p className="mt-1 text-sm text-slate-500">
                {viewing.device_name} · {viewing.device_no ?? '无设备编号'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => openEdit(viewing)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                编辑
              </button>
              <button
                type="button"
                onClick={() => setViewing(null)}
                className="text-sm text-slate-500 hover:text-slate-700"
              >
                关闭
              </button>
            </div>
          </div>
          <div className="mt-4 space-y-4">
            {DUST_COLLECTOR_GROUPS.map((group) => (
              <div key={group.title}>
                <h4 className="text-sm font-semibold text-slate-700">{group.title}</h4>
                <div className="mt-2 grid gap-x-4 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
                  {group.fields.map((field) => (
                    <div key={String(field.key)} className="flex gap-2">
                      <span className="min-w-28 text-slate-400">{field.label}</span>
                      <span className="text-slate-700">
                        {displayValue(viewing[field.key])}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {editor ? (
        <section className="rounded-2xl border border-blue-200 bg-blue-50/30 p-4 shadow-sm sm:p-6">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                {editor.mode === 'edit' ? '编辑除尘本体' : '新增除尘本体'}
              </h3>
              <p className="mt-1 text-sm text-slate-500">
                支持补录设备编号、主系统编码；分组字段可选填。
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
          <form onSubmit={saveItem} className="mt-4 space-y-5">
            {DUST_COLLECTOR_GROUPS.map((group) => (
              <div key={group.title}>
                <h4 className="text-sm font-semibold text-slate-700">{group.title}</h4>
                <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {group.fields.map((field) => (
                    <label key={String(field.key)} className="text-sm text-slate-600">
                      {field.label}
                      {renderField(field)}
                    </label>
                  ))}
                </div>
              </div>
            ))}
            <div>
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300"
              >
                {saving ? '保存中...' : '保存除尘本体'}
              </button>
            </div>
          </form>
        </section>
      ) : null}

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-slate-900">除尘本体台账</h3>
          <span className="text-xs text-slate-400">共 {total} 条</span>
        </div>
        {loading ? (
          <p className="py-8 text-center text-sm text-slate-400">除尘本体加载中...</p>
        ) : items.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-400">暂无除尘本体。</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="min-w-[1250px] text-left text-sm">
              <thead className="border-b border-slate-200 text-xs text-slate-500">
                <tr>
                  <th className="px-3 py-2">设备编号</th>
                  <th className="px-3 py-2">厂部</th>
                  <th className="px-3 py-2">分厂</th>
                  <th className="px-3 py-2">设备名称</th>
                  <th className="px-3 py-2">类型</th>
                  <th className="px-3 py-2">来源</th>
                  <th className="px-3 py-2">过滤面积</th>
                  <th className="px-3 py-2">设计风量</th>
                  <th className="px-3 py-2">全压</th>
                  <th className="px-3 py-2">投运日期</th>
                  <th className="px-3 py-2">电机功率</th>
                  <th className="px-3 py-2">供应商</th>
                  <th className="px-3 py-2">操作</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={String(item.id)} className="border-b border-slate-100">
                    <td className="px-3 py-2 text-slate-500">{item.device_no ?? '—'}</td>
                    <td className="px-3 py-2 text-slate-500">
                      {item.factory_department ?? '—'}
                    </td>
                    <td className="px-3 py-2 text-slate-500">{item.branch_plant ?? '—'}</td>
                    <td className="px-3 py-2 font-medium text-slate-700">
                      {item.device_name}
                    </td>
                    <td className="px-3 py-2 text-slate-500">{item.device_type ?? '—'}</td>
                    <td className="px-3 py-2 text-slate-500">{item.source_scope ?? '—'}</td>
                    <td className="px-3 py-2 text-slate-500">
                      {item.filter_area_m2 ?? '—'}
                    </td>
                    <td className="px-3 py-2 text-slate-500">
                      {item.design_air_volume_m3h ?? '—'}
                    </td>
                    <td className="px-3 py-2 text-slate-500">{item.total_pressure ?? '—'}</td>
                    <td className="px-3 py-2 text-slate-500">
                      {item.commission_date ?? '—'}
                    </td>
                    <td className="px-3 py-2 text-slate-500">{item.motor_power_kw ?? '—'}</td>
                    <td className="px-3 py-2 text-slate-500">{item.supplier ?? '—'}</td>
                    <td className="px-3 py-2">
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setViewing(item);
                            setEditor(null);
                          }}
                          className="rounded-lg border border-slate-200 px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                        >
                          查看
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(item)}
                          className="rounded-lg border border-slate-200 px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                        >
                          编辑
                        </button>
                        <button
                          type="button"
                          onClick={() => void deleteItem(item)}
                          className="rounded-lg border border-red-200 px-2 py-1 text-xs font-medium text-red-600 hover:bg-red-50"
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
                      {rule.threshold ?? '待配置'}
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
        ) : null}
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
