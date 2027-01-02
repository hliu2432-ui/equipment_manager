'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  EMISSION_RESULT_CLASS_LABELS,
  type EmissionDevice,
  type EmissionImportSummary,
  type EmissionMonthlyEnriched,
  type EmissionResultClass,
} from '@/lib/emissionTypes';

type RuleView = {
  rule_code: string;
  rule_name: string;
  object_type: string;
  measure_group: string | null;
  position: string | null;
  axis: string | null;
  operator: string;
  threshold: number | string | null;
  threshold_max: number | string | null;
  duration_scope: string | null;
  duration_n: number | null;
  action: string;
  priority: string;
  assignee_rule: string;
  due_offset_days: number;
  dedup_key_template: string;
  source_doc: string | null;
  enabled: boolean;
  effective_at: string | null;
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

const RESULT_CLASS_OPTIONS: EmissionResultClass[] = [
  'normal',
  'abnormal',
  'light',
  'unchecked',
  'unknown',
];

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
  if (!value) return '—';
  return value.slice(0, 10);
}

function uniqueSorted(values: Array<string | null | undefined>): string[] {
  return [...new Set(values.map((value) => value?.trim()).filter(Boolean) as string[])].sort(
    (a, b) => a.localeCompare(b, 'zh-CN'),
  );
}

export default function EmissionPanel() {
  const [devices, setDevices] = useState<EmissionDevice[]>([]);
  const [monthly, setMonthly] = useState<EmissionMonthlyEnriched[]>([]);
  const [rules, setRules] = useState<RuleView[]>([]);
  const [readiness, setReadiness] = useState<RuleReadiness>(EMPTY_READINESS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const [monthFilter, setMonthFilter] = useState('');
  const [workAreaFilter, setWorkAreaFilter] = useState('');
  const [inspectorFilter, setInspectorFilter] = useState('');
  const [deviceTypeFilter, setDeviceTypeFilter] = useState('');
  const [resultFilter, setResultFilter] = useState('');
  const [notRetested, setNotRetested] = useState(false);

  const [retestTarget, setRetestTarget] = useState<EmissionMonthlyEnriched | null>(null);
  const [retestTime, setRetestTime] = useState('');
  const [retestResult, setRetestResult] = useState('');
  const [retestAttachment, setRetestAttachment] = useState('');
  const [retestRemark, setRetestRemark] = useState('');
  const [retestSaving, setRetestSaving] = useState(false);

  const [importing, setImporting] = useState(false);
  const [importSlow, setImportSlow] = useState(false);
  const [importMonth, setImportMonth] = useState('');
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importResult, setImportResult] = useState<EmissionImportSummary | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const workAreas = useMemo(() => uniqueSorted(devices.map((device) => device.work_area)), [devices]);
  const inspectors = useMemo(
    () => uniqueSorted(devices.map((device) => device.inspector)),
    [devices],
  );
  const deviceTypes = useMemo(
    () => uniqueSorted(devices.map((device) => device.device_type)),
    [devices],
  );

  const loadDevices = useCallback(async () => {
    const response = await fetch('/api/emission/devices', { cache: 'no-store' });
    if (!response.ok) throw new Error(await readError(response));
    const list = (await response.json()) as EmissionDevice[];
    setDevices(Array.isArray(list) ? list : []);
  }, []);

  const loadRules = useCallback(async () => {
    const response = await fetch('/api/emission/rules', { cache: 'no-store' });
    if (!response.ok) throw new Error(await readError(response));
    const data = (await response.json()) as RulesResponse;
    setRules(Array.isArray(data.rules) ? data.rules : []);
    setReadiness(data.readiness ?? EMPTY_READINESS);
  }, []);

  const loadMonthly = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (monthFilter) params.set('record_month', monthFilter);
      if (workAreaFilter) params.set('work_area', workAreaFilter);
      if (inspectorFilter) params.set('inspector', inspectorFilter);
      if (deviceTypeFilter) params.set('device_type', deviceTypeFilter);
      if (resultFilter) params.set('result', resultFilter);
      if (notRetested) params.set('not_retested', '1');

      const response = await fetch(
        `/api/emission/monthly${params.toString() ? `?${params.toString()}` : ''}`,
        { cache: 'no-store' },
      );
      if (!response.ok) throw new Error(await readError(response));
      const list = (await response.json()) as EmissionMonthlyEnriched[];
      setMonthly(Array.isArray(list) ? list : []);
      setError(null);
    } catch (err) {
      setMonthly([]);
      setError(errorMessageOf(err));
    } finally {
      setLoading(false);
    }
  }, [
    monthFilter,
    workAreaFilter,
    inspectorFilter,
    deviceTypeFilter,
    resultFilter,
    notRetested,
  ]);

  useEffect(() => {
    void (async () => {
      try {
        await Promise.all([loadDevices(), loadRules()]);
      } catch (err) {
        setError(errorMessageOf(err));
      }
    })();
  }, [loadDevices, loadRules]);

  useEffect(() => {
    void (async () => {
      await loadMonthly();
    })();
  }, [loadMonthly]);

  const stats = useMemo(
    () => ({
      total: monthly.length,
      checked: monthly.filter((row) => row.is_checked).length,
      abnormal: monthly.filter((row) => row.result_class === 'abnormal').length,
      light: monthly.filter((row) => row.result_class === 'light').length,
      notRetested: monthly.filter((row) => row.needs_retest).length,
    }),
    [monthly],
  );

  const clearFilters = () => {
    setMonthFilter('');
    setWorkAreaFilter('');
    setInspectorFilter('');
    setDeviceTypeFilter('');
    setResultFilter('');
    setNotRetested(false);
  };

  const openRetest = (row: EmissionMonthlyEnriched) => {
    setRetestTarget(row);
    setRetestTime('');
    setRetestResult('');
    setRetestAttachment('');
    setRetestRemark('');
    setError(null);
    setMessage(null);
  };

  const submitRetest = async (event: FormEvent) => {
    event.preventDefault();
    if (!retestTarget || retestSaving) return;
    if (!retestTime.trim() && !retestResult.trim()) {
      setError('复测时间和复测结果至少填写一项');
      return;
    }

    setRetestSaving(true);
    setError(null);
    setMessage(null);
    try {
      const response = await fetch('/api/emission/retest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          monthly_id: retestTarget.id,
          retest_time: retestTime || null,
          retest_result: retestResult || null,
          attachment_url: retestAttachment || null,
          remark: retestRemark || null,
        }),
      });
      if (!response.ok) throw new Error(await readError(response));
      setMessage(`已登记 ${retestTarget.device_name ?? '设备'} ${retestTarget.record_month} 的异常复测。`);
      setRetestTarget(null);
      await loadMonthly();
    } catch (err) {
      setError(errorMessageOf(err));
    } finally {
      setRetestSaving(false);
    }
  };

  const handleImport = async (event: FormEvent) => {
    event.preventDefault();
    if (!importFile || importing) return;

    setImporting(true);
    setImportSlow(false);
    setError(null);
    setMessage(null);
    setImportResult(null);
    const slowTimer = window.setTimeout(() => setImportSlow(true), 20000);

    try {
      const formData = new FormData();
      formData.append('file', importFile);
      if (importMonth.trim()) formData.append('record_month', importMonth.trim());

      const response = await fetch('/api/emission/import', {
        method: 'POST',
        body: formData,
      });
      if (!response.ok) throw new Error(await readError(response));
      const result = (await response.json()) as EmissionImportSummary;
      setImportResult(result);
      setMessage(
        `导入完成：解析 ${result.parsedRows} 行，成功 ${result.successRows} 行，跳过 ${result.skippedRows} 行。`,
      );
      setImportFile(null);
      setImportMonth('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      await Promise.all([loadDevices(), loadMonthly(), loadRules()]);
    } catch (err) {
      setError(errorMessageOf(err));
    } finally {
      window.clearTimeout(slowTimer);
      setImporting(false);
      setImportSlow(false);
    }
  };

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-slate-900">
              排放检测 · 滤袋滤筒月度自查
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              支持“上海环保公司除尘生产部滤袋滤筒自查汇总表”导入、月度筛选、统计卡和异常复测登记。
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              void (async () => {
                await Promise.all([loadDevices(), loadMonthly(), loadRules()]);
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
            月份
            <input
              type="month"
              value={monthFilter}
              onChange={(event) => setMonthFilter(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
            />
          </label>
          <label className="text-sm text-slate-600">
            作业区
            <select
              value={workAreaFilter}
              onChange={(event) => setWorkAreaFilter(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
            >
              <option value="">全部作业区</option>
              {workAreas.map((area) => (
                <option key={area} value={area}>
                  {area}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm text-slate-600">
            责任点检
            <select
              value={inspectorFilter}
              onChange={(event) => setInspectorFilter(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
            >
              <option value="">全部点检员</option>
              {inspectors.map((inspector) => (
                <option key={inspector} value={inspector}>
                  {inspector}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm text-slate-600">
            类别
            <select
              value={deviceTypeFilter}
              onChange={(event) => setDeviceTypeFilter(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
            >
              <option value="">全部类别</option>
              {deviceTypes.map((deviceType) => (
                <option key={deviceType} value={deviceType}>
                  {deviceType}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm text-slate-600">
            结果
            <select
              value={resultFilter}
              onChange={(event) => setResultFilter(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
            >
              <option value="">全部结果</option>
              {RESULT_CLASS_OPTIONS.map((resultClass) => (
                <option key={resultClass} value={resultClass}>
                  {EMISSION_RESULT_CLASS_LABELS[resultClass]}
                </option>
              ))}
            </select>
          </label>
          <div className="flex flex-col justify-end gap-2">
            <label className="inline-flex items-center gap-2 text-sm text-slate-600">
              <input
                type="checkbox"
                checked={notRetested}
                onChange={(event) => setNotRetested(event.target.checked)}
              />
              只看未复测
            </label>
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
          { label: '总数', value: stats.total, tone: 'text-slate-900' },
          { label: '已自查', value: stats.checked, tone: 'text-emerald-700' },
          { label: '异常', value: stats.abnormal, tone: 'text-red-700' },
          { label: '轻微', value: stats.light, tone: 'text-amber-700' },
          { label: '未复测', value: stats.notRetested, tone: 'text-orange-700' },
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
            <h3 className="text-base font-semibold text-slate-900">月度导入</h3>
            <p className="mt-1 text-sm text-slate-500">
              只处理“上海环保公司除尘生产部滤袋滤筒自查汇总表”相关 Sheet；其他 Sheet 跳过。
            </p>
          </div>
        </div>
        <form onSubmit={handleImport} className="mt-4 grid gap-3 sm:grid-cols-[1fr_180px_auto] sm:items-end">
          <label className="text-sm text-slate-600">
            Excel 文件
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={(event) => setImportFile(event.target.files?.[0] ?? null)}
              className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-600 file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-slate-700"
            />
          </label>
          <label className="text-sm text-slate-600">
            月份（可选）
            <input
              type="month"
              value={importMonth}
              onChange={(event) => setImportMonth(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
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

        {importing ? (
          <p className="mt-2 text-xs text-amber-700">
            {importSlow
              ? '导入时间较长，请稍候；如超过 60 秒请刷新页面，或移除图片后重新导出 Excel。'
              : '正在解析文本/数值字段，已自动忽略图片、附图、附件列，请稍候。'}
          </p>
        ) : null}

        {importResult ? (
          <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
            <div>
              处理 Sheet {importResult.sheetsProcessed} 个，解析 {importResult.parsedRows} 行，成功{' '}
              {importResult.successRows} 行，跳过 {importResult.skippedRows} 行。
            </div>
            <div className="mt-1">
              已忽略附图列 {importResult.ignoredAttachmentColumns} 个，附件后续单独管理。
            </div>
            <div className="mt-1">
              记录月份：
              {importResult.record_months.length > 0
                ? importResult.record_months.join('、')
                : '—'}
            </div>
            <div className="mt-1">
              规则检查：
              <span className="font-medium text-slate-800">
                {importResult.ruleCheck.skipped ? '已跳过' : '待执行'}
              </span>
              <span className="ml-1 text-xs text-slate-500">
                {importResult.ruleCheck.reason}
              </span>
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
          <h3 className="text-base font-semibold text-slate-900">月度自查列表</h3>
          <span className="text-xs text-slate-400">
            当前 {monthly.length} 条，异常/轻微且未复测的记录可登记复测
          </span>
        </div>

        {loading ? (
          <p className="py-8 text-center text-sm text-slate-400">月度记录加载中...</p>
        ) : monthly.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-400">暂无月度自查记录，请导入汇总表。</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="min-w-[1180px] text-left text-sm">
              <thead className="border-b border-slate-200 text-xs text-slate-500">
                <tr>
                  <th className="px-3 py-2">设备名称</th>
                  <th className="px-3 py-2">作业区</th>
                  <th className="px-3 py-2">责任点检</th>
                  <th className="px-3 py-2">类别</th>
                  <th className="px-3 py-2">月份</th>
                  <th className="px-3 py-2">检查时间</th>
                  <th className="px-3 py-2">方式</th>
                  <th className="px-3 py-2">自查结果</th>
                  <th className="px-3 py-2">异常复测</th>
                  <th className="px-3 py-2">操作</th>
                </tr>
              </thead>
              <tbody>
                {monthly.map((row) => {
                  const canRetest = row.result_class === 'abnormal' || row.result_class === 'light';
                  return (
                    <tr key={String(row.id)} className="border-b border-slate-100 align-top">
                      <td className="px-3 py-2">
                        <div className="font-medium text-slate-700">{row.device_name ?? '—'}</div>
                        <div className="text-xs text-slate-400">{row.device_no ?? ''}</div>
                      </td>
                      <td className="px-3 py-2 text-slate-500">{row.work_area ?? '—'}</td>
                      <td className="px-3 py-2 text-slate-500">{row.inspector ?? '—'}</td>
                      <td className="px-3 py-2 text-slate-500">{row.device_type ?? '—'}</td>
                      <td className="px-3 py-2 text-slate-600">{row.record_month}</td>
                      <td className="px-3 py-2 text-slate-500">{formatDate(row.check_time)}</td>
                      <td className="px-3 py-2 text-slate-500">{row.check_method ?? '—'}</td>
                      <td className="px-3 py-2">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                            row.result_class === 'abnormal'
                              ? 'bg-red-50 text-red-700'
                              : row.result_class === 'light'
                                ? 'bg-amber-50 text-amber-700'
                                : row.result_class === 'normal'
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {EMISSION_RESULT_CLASS_LABELS[row.result_class]}
                        </span>
                        {row.check_result ? (
                          <span className="ml-2 text-xs text-slate-400">{row.check_result}</span>
                        ) : null}
                      </td>
                      <td className="px-3 py-2 text-xs text-slate-500">
                        {row.has_retest ? (
                          <>
                            <div>{formatDate(row.abnormal_retest_time)}</div>
                            <div>{row.abnormal_retest_result ?? '—'}</div>
                          </>
                        ) : row.needs_retest ? (
                          <span className="font-medium text-orange-600">未复测</span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="px-3 py-2">
                        {canRetest ? (
                          <button
                            type="button"
                            onClick={() => openRetest(row)}
                            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                          >
                            {row.has_retest ? '追加复测' : '登记复测'}
                          </button>
                        ) : (
                          <span className="text-xs text-slate-300">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {retestTarget ? (
        <section className="rounded-2xl border border-orange-200 bg-orange-50/40 p-4 shadow-sm sm:p-6">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900">异常复测登记</h3>
              <p className="mt-1 text-sm text-slate-500">
                {retestTarget.device_name ?? '—'} · {retestTarget.record_month} · 自查结果：
                {retestTarget.check_result ?? '—'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setRetestTarget(null)}
              className="text-sm text-slate-500 hover:text-slate-700"
            >
              取消
            </button>
          </div>
          <form onSubmit={submitRetest} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="text-sm text-slate-600">
              复测时间
              <input
                type="date"
                value={retestTime}
                onChange={(event) => setRetestTime(event.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              />
            </label>
            <label className="text-sm text-slate-600">
              复测结果
              <input
                type="text"
                value={retestResult}
                onChange={(event) => setRetestResult(event.target.value)}
                placeholder="正常 / 异常 / 轻微"
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              />
            </label>
            <label className="text-sm text-slate-600">
              附件地址
              <input
                type="text"
                value={retestAttachment}
                onChange={(event) => setRetestAttachment(event.target.value)}
                placeholder="可选"
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              />
            </label>
            <label className="text-sm text-slate-600">
              备注
              <input
                type="text"
                value={retestRemark}
                onChange={(event) => setRetestRemark(event.target.value)}
                placeholder="可选"
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              />
            </label>
            <div className="sm:col-span-2 lg:col-span-4">
              <button
                type="submit"
                disabled={retestSaving}
                className="rounded-lg bg-orange-600 px-4 py-2 text-sm font-medium text-white hover:bg-orange-700 disabled:cursor-not-allowed disabled:bg-slate-300"
              >
                {retestSaving ? '保存中...' : '保存复测'}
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

        {rules.length === 0 ? (
          <p className="mt-4 text-sm text-slate-400">规则加载中或暂无规则。</p>
        ) : (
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
        )}
      </section>
    </div>
  );
}
