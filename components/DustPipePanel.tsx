'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import type { DustPipe, DustPipeImportSummary } from '@/lib/dustPipeTypes';
import { pipeBooleanLabel } from '@/lib/dustPipeTypes';

type FilterState = {
  department: string;
  plant: string;
  system: string;
  has_valve: string;
  has_hole: string;
  diameter: string;
  keyword: string;
};

type PipeForm = {
  factory_department: string;
  branch_plant: string;
  system_name: string;
  suction_point: string;
  pipe_diameter_mm: string;
  pipe_diameter_raw: string;
  has_control_valve: string;
  has_flow_detection_hole: string;
  equip_status: string;
  remark: string;
  device_no: string;
  main_system_code: string;
};

type RuleView = {
  rule_code: string;
  rule_name: string;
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
  system: '',
  has_valve: '',
  has_hole: '',
  diameter: '',
  keyword: '',
};

const EMPTY_FORM: PipeForm = {
  factory_department: '炼铁',
  branch_plant: '原料',
  system_name: '',
  suction_point: '',
  pipe_diameter_mm: '',
  pipe_diameter_raw: '',
  has_control_valve: '',
  has_flow_detection_hole: '',
  equip_status: '在用',
  remark: '',
  device_no: '',
  main_system_code: '',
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

function toForm(pipe: DustPipe): PipeForm {
  return {
    factory_department: pipe.factory_department ?? '',
    branch_plant: pipe.branch_plant ?? '',
    system_name: pipe.system_name ?? '',
    suction_point: pipe.suction_point ?? '',
    pipe_diameter_mm:
      pipe.pipe_diameter_mm === null || pipe.pipe_diameter_mm === undefined
        ? ''
        : String(pipe.pipe_diameter_mm),
    pipe_diameter_raw: pipe.pipe_diameter_raw ?? '',
    has_control_valve:
      pipe.has_control_valve === null || pipe.has_control_valve === undefined
        ? ''
        : pipe.has_control_valve
          ? 'true'
          : 'false',
    has_flow_detection_hole:
      pipe.has_flow_detection_hole === null || pipe.has_flow_detection_hole === undefined
        ? ''
        : pipe.has_flow_detection_hole
          ? 'true'
          : 'false',
    equip_status: pipe.equip_status ?? '',
    remark: pipe.remark ?? '',
    device_no: pipe.device_no ?? '',
    main_system_code: pipe.main_system_code ?? '',
  };
}

function diameterDisplay(pipe: DustPipe): string {
  return pipe.pipe_diameter_raw ?? (pipe.pipe_diameter_mm === null ? '—' : String(pipe.pipe_diameter_mm));
}

function flagDisplay(raw: string | null, value: boolean | null): string {
  return raw ?? pipeBooleanLabel(value);
}

export default function DustPipePanel() {
  const [items, setItems] = useState<DustPipe[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [filters, setFilters] = useState<FilterState>(EMPTY_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState<FilterState>(EMPTY_FILTERS);

  const [editor, setEditor] = useState<{ mode: 'add' | 'edit'; id?: string | number } | null>(
    null,
  );
  const [form, setForm] = useState<PipeForm>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const [importFile, setImportFile] = useState<File | null>(null);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<DustPipeImportSummary | null>(null);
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
  const systemOptions = useMemo(
    () => uniqueOptions(items.map((item) => item.system_name)),
    [items],
  );

  const loadItems = useCallback(async (active: FilterState) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: '1', pageSize: '1000' });
      if (active.department.trim()) params.set('department', active.department.trim());
      if (active.plant.trim()) params.set('plant', active.plant.trim());
      if (active.system) params.set('system', active.system);
      if (active.has_valve) params.set('has_valve', active.has_valve);
      if (active.has_hole) params.set('has_hole', active.has_hole);
      if (active.diameter.trim()) params.set('diameter', active.diameter.trim());
      if (active.keyword.trim()) params.set('keyword', active.keyword.trim());
      const response = await fetch(`/api/dust-pipe?${params.toString()}`, {
        cache: 'no-store',
      });
      if (!response.ok) throw new Error(await readError(response));
      const data: unknown = await response.json();
      const list = toList<DustPipe>(data);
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
      const response = await fetch('/api/dust-pipe/rules', { cache: 'no-store' });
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
    const systems = new Set(items.map((item) => item.system_name.trim()).filter(Boolean));
    return {
      total: items.length,
      systems: systems.size,
      valveYes: items.filter((item) => item.has_control_valve === true).length,
      valveNo: items.filter((item) => item.has_control_valve === false).length,
      holeYes: items.filter((item) => item.has_flow_detection_hole === true).length,
      holeNo: items.filter((item) => item.has_flow_detection_hole === false).length,
      diameterMissing: items.filter((item) => item.pipe_diameter_mm === null).length,
    };
  }, [items]);

  const applyFilters = () => setAppliedFilters({ ...filters });
  const clearFilters = () => {
    setFilters(EMPTY_FILTERS);
    setAppliedFilters(EMPTY_FILTERS);
  };

  const openAdd = () => {
    setEditor({ mode: 'add' });
    setForm(EMPTY_FORM);
    setError(null);
    setMessage(null);
  };

  const openEdit = (pipe: DustPipe) => {
    setEditor({ mode: 'edit', id: pipe.id });
    setForm(toForm(pipe));
    setError(null);
    setMessage(null);
  };

  const savePipe = async (event: FormEvent) => {
    event.preventDefault();
    if (!editor || saving) return;
    if (!form.system_name.trim() || !form.suction_point.trim()) {
      setError('所属除尘系统和吸点位置不能为空');
      return;
    }
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const payload = {
        factory_department: form.factory_department || null,
        branch_plant: form.branch_plant || null,
        system_name: form.system_name.trim(),
        suction_point: form.suction_point.trim(),
        pipe_diameter_mm: form.pipe_diameter_mm.trim() || null,
        pipe_diameter_raw: form.pipe_diameter_raw || null,
        has_control_valve:
          form.has_control_valve === '' ? null : form.has_control_valve === 'true',
        has_flow_detection_hole:
          form.has_flow_detection_hole === ''
            ? null
            : form.has_flow_detection_hole === 'true',
        equip_status: form.equip_status || null,
        remark: form.remark || null,
        device_no: form.device_no || null,
        main_system_code: form.main_system_code || null,
      };
      const response = await fetch(
        editor.mode === 'edit'
          ? `/api/dust-pipe?id=${encodeURIComponent(String(editor.id))}`
          : '/api/dust-pipe',
        {
          method: editor.mode === 'edit' ? 'PATCH' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        },
      );
      if (!response.ok) throw new Error(await readError(response));
      setMessage(editor.mode === 'edit' ? '除尘管道已更新。' : '除尘管道已新增。');
      setEditor(null);
      setForm(EMPTY_FORM);
      await loadItems(appliedFilters);
    } catch (err) {
      setError(errorMessageOf(err));
    } finally {
      setSaving(false);
    }
  };

  const deletePipe = async (pipe: DustPipe) => {
    if (!window.confirm(`确认删除吸点“${pipe.suction_point}”吗？`)) return;
    setError(null);
    setMessage(null);
    try {
      const response = await fetch(
        `/api/dust-pipe?id=${encodeURIComponent(String(pipe.id))}`,
        { method: 'DELETE' },
      );
      if (!response.ok) throw new Error(await readError(response));
      setMessage('除尘管道已删除。');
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
      const response = await fetch('/api/dust-pipe/import', {
        method: 'POST',
        body: formData,
      });
      if (!response.ok) throw new Error(await readError(response));
      const result = (await response.json()) as DustPipeImportSummary;
      setImportResult(result);
      setMessage(
        `导入完成：新增 ${result.created}，更新 ${result.updated}，跳过 ${result.skippedRows}，重复 ${result.duplicateRows}。`,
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
      const response = await fetch('/api/dust-pipe/rules', {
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

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-slate-900">
              设备台账 · 除尘管道
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              原料吸点统计：所属除尘系统、吸点位置、管道直径、调节阀门和风量检测孔台账。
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

        <div className="mt-4 grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2 lg:grid-cols-4">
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
            所属除尘系统
            <select
              value={filters.system}
              onChange={(event) =>
                setFilters((current) => ({ ...current, system: event.target.value }))
              }
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
            >
              <option value="">全部系统</option>
              {systemOptions.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm text-slate-600">
            管道直径
            <input
              type="text"
              value={filters.diameter}
              onChange={(event) =>
                setFilters((current) => ({ ...current, diameter: event.target.value }))
              }
              placeholder="如 300 或 DN300"
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
            />
          </label>
          <label className="text-sm text-slate-600">
            有无调节阀门
            <select
              value={filters.has_valve}
              onChange={(event) =>
                setFilters((current) => ({ ...current, has_valve: event.target.value }))
              }
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
            >
              <option value="">全部</option>
              <option value="1">有</option>
              <option value="0">无</option>
            </select>
          </label>
          <label className="text-sm text-slate-600">
            有无风量检测孔
            <select
              value={filters.has_hole}
              onChange={(event) =>
                setFilters((current) => ({ ...current, has_hole: event.target.value }))
              }
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
            >
              <option value="">全部</option>
              <option value="1">有</option>
              <option value="0">无</option>
            </select>
          </label>
          <label className="text-sm text-slate-600 sm:col-span-2">
            关键字
            <input
              type="text"
              value={filters.keyword}
              onChange={(event) =>
                setFilters((current) => ({ ...current, keyword: event.target.value }))
              }
              placeholder="所属系统 / 吸点位置"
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
            导入除尘管道 Excel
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
              {importResult.updated}，跳过 {importResult.skippedRows}，重复{' '}
              {importResult.duplicateRows}。
            </div>
            <div className="mt-1">
              跳过原因：
              {importResult.skipReasons.length > 0
                ? importResult.skipReasons.join('；')
                : '—'}
            </div>
            <div className="mt-1">
              重复原因：
              {importResult.duplicateReasons.length > 0
                ? importResult.duplicateReasons.join('；')
                : '—'}
            </div>
            <div className="mt-2 overflow-x-auto">
              <table className="min-w-[720px] text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="px-2 py-1">Sheet</th>
                    <th className="px-2 py-1">表头行</th>
                    <th className="px-2 py-1">新增</th>
                    <th className="px-2 py-1">更新</th>
                    <th className="px-2 py-1">跳过</th>
                    <th className="px-2 py-1">重复</th>
                    <th className="px-2 py-1">原因</th>
                  </tr>
                </thead>
                <tbody>
                  {importResult.sheets.map((sheet) => (
                    <tr key={sheet.sheetName} className="border-b border-slate-100">
                      <td className="px-2 py-1 text-slate-600">{sheet.sheetName}</td>
                      <td className="px-2 py-1 text-slate-500">{sheet.headerRow ?? '—'}</td>
                      <td className="px-2 py-1 text-slate-500">{sheet.created}</td>
                      <td className="px-2 py-1 text-slate-500">{sheet.updated}</td>
                      <td className="px-2 py-1 text-slate-500">{sheet.skipped}</td>
                      <td className="px-2 py-1 text-slate-500">{sheet.duplicate}</td>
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

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-7">
        {[
          { label: '吸点总数', value: String(stats.total), tone: 'text-slate-900' },
          { label: '涉及除尘系统', value: String(stats.systems), tone: 'text-blue-700' },
          { label: '有调节阀门', value: String(stats.valveYes), tone: 'text-emerald-700' },
          { label: '无调节阀门', value: String(stats.valveNo), tone: 'text-orange-700' },
          { label: '有风量检测孔', value: String(stats.holeYes), tone: 'text-cyan-700' },
          { label: '无风量检测孔', value: String(stats.holeNo), tone: 'text-amber-700' },
          { label: '管径缺失', value: String(stats.diameterMissing), tone: 'text-red-700' },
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
        <section className="rounded-2xl border border-blue-200 bg-blue-50/30 p-4 shadow-sm sm:p-6">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                {editor.mode === 'edit' ? '编辑除尘管道' : '新增除尘管道'}
              </h3>
              <p className="mt-1 text-sm text-slate-500">
                允许补录设备编号和主系统编码。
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
          <form onSubmit={savePipe} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="text-sm text-slate-600">
              所属厂部
              <input
                type="text"
                value={form.factory_department}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    factory_department: event.target.value,
                  }))
                }
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              />
            </label>
            <label className="text-sm text-slate-600">
              所属分厂
              <input
                type="text"
                value={form.branch_plant}
                onChange={(event) =>
                  setForm((current) => ({ ...current, branch_plant: event.target.value }))
                }
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              />
            </label>
            <label className="text-sm text-slate-600">
              所属除尘系统
              <input
                type="text"
                value={form.system_name}
                onChange={(event) =>
                  setForm((current) => ({ ...current, system_name: event.target.value }))
                }
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              />
            </label>
            <label className="text-sm text-slate-600">
              吸点位置
              <input
                type="text"
                value={form.suction_point}
                onChange={(event) =>
                  setForm((current) => ({ ...current, suction_point: event.target.value }))
                }
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              />
            </label>
            <label className="text-sm text-slate-600">
              管道直径(mm)
              <input
                type="text"
                value={form.pipe_diameter_mm}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    pipe_diameter_mm: event.target.value,
                  }))
                }
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              />
            </label>
            <label className="text-sm text-slate-600">
              管道直径原始文本
              <input
                type="text"
                value={form.pipe_diameter_raw}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    pipe_diameter_raw: event.target.value,
                  }))
                }
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              />
            </label>
            <label className="text-sm text-slate-600">
              有无调节阀门
              <select
                value={form.has_control_valve}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    has_control_valve: event.target.value,
                  }))
                }
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              >
                <option value="">未填</option>
                <option value="true">有</option>
                <option value="false">无</option>
              </select>
            </label>
            <label className="text-sm text-slate-600">
              有无风量检测孔
              <select
                value={form.has_flow_detection_hole}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    has_flow_detection_hole: event.target.value,
                  }))
                }
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              >
                <option value="">未填</option>
                <option value="true">有</option>
                <option value="false">无</option>
              </select>
            </label>
            <label className="text-sm text-slate-600">
              状态
              <input
                type="text"
                value={form.equip_status}
                onChange={(event) =>
                  setForm((current) => ({ ...current, equip_status: event.target.value }))
                }
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              />
            </label>
            <label className="text-sm text-slate-600">
              设备编号
              <input
                type="text"
                value={form.device_no}
                onChange={(event) =>
                  setForm((current) => ({ ...current, device_no: event.target.value }))
                }
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              />
            </label>
            <label className="text-sm text-slate-600">
              主系统编码
              <input
                type="text"
                value={form.main_system_code}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    main_system_code: event.target.value,
                  }))
                }
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              />
            </label>
            <label className="text-sm text-slate-600 sm:col-span-2 lg:col-span-3">
              备注
              <input
                type="text"
                value={form.remark}
                onChange={(event) =>
                  setForm((current) => ({ ...current, remark: event.target.value }))
                }
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              />
            </label>
            <div className="sm:col-span-2 lg:col-span-3">
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300"
              >
                {saving ? '保存中...' : '保存除尘管道'}
              </button>
            </div>
          </form>
        </section>
      ) : null}

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-slate-900">除尘管道台账</h3>
          <span className="text-xs text-slate-400">共 {total} 条</span>
        </div>
        {loading ? (
          <p className="py-8 text-center text-sm text-slate-400">除尘管道加载中...</p>
        ) : items.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-400">暂无除尘管道。</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="min-w-[1100px] text-left text-sm">
              <thead className="border-b border-slate-200 text-xs text-slate-500">
                <tr>
                  <th className="px-3 py-2">序号</th>
                  <th className="px-3 py-2">厂部</th>
                  <th className="px-3 py-2">分厂</th>
                  <th className="px-3 py-2">所属除尘系统</th>
                  <th className="px-3 py-2">吸点位置</th>
                  <th className="px-3 py-2">管道直径</th>
                  <th className="px-3 py-2">有无调节阀门</th>
                  <th className="px-3 py-2">有无风量检测孔</th>
                  <th className="px-3 py-2">状态</th>
                  <th className="px-3 py-2">备注</th>
                  <th className="px-3 py-2">操作</th>
                </tr>
              </thead>
              <tbody>
                {items.map((pipe, index) => (
                  <tr key={String(pipe.id)} className="border-b border-slate-100">
                    <td className="px-3 py-2 text-slate-400">{index + 1}</td>
                    <td className="px-3 py-2 text-slate-500">
                      {pipe.factory_department ?? '—'}
                    </td>
                    <td className="px-3 py-2 text-slate-500">{pipe.branch_plant ?? '—'}</td>
                    <td className="px-3 py-2 text-slate-500">{pipe.system_name}</td>
                    <td className="px-3 py-2 font-medium text-slate-700">
                      {pipe.suction_point}
                    </td>
                    <td className="px-3 py-2 text-slate-500">{diameterDisplay(pipe)}</td>
                    <td className="px-3 py-2 text-slate-500">
                      {flagDisplay(pipe.has_control_valve_raw, pipe.has_control_valve)}
                    </td>
                    <td className="px-3 py-2 text-slate-500">
                      {flagDisplay(
                        pipe.has_flow_detection_hole_raw,
                        pipe.has_flow_detection_hole,
                      )}
                    </td>
                    <td className="px-3 py-2 text-slate-500">{pipe.equip_status ?? '—'}</td>
                    <td className="px-3 py-2 text-slate-500">{pipe.remark ?? '—'}</td>
                    <td className="px-3 py-2">
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => openEdit(pipe)}
                          className="rounded-lg border border-slate-200 px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                        >
                          编辑
                        </button>
                        <button
                          type="button"
                          onClick={() => void deletePipe(pipe)}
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
