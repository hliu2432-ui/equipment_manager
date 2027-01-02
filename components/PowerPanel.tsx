'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import type {
  PowerDevice,
  PowerImportSummary,
  PowerMonthlyEnriched,
} from '@/lib/powerTypes';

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

type TrendMetric = 'running_current' | 'meter_reading' | 'last_stop_hours';

const TREND_METRICS: Array<{ value: TrendMetric; label: string; unit: string }> = [
  { value: 'running_current', label: '运行电流', unit: 'A' },
  { value: 'meter_reading', label: '抄表数', unit: 'kWh' },
  { value: 'last_stop_hours', label: '停机时间', unit: 'h' },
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

function formatNumber(value: number | string | null | undefined, digits = 2): string {
  if (value === null || value === undefined || value === '') return '—';
  const number = Number(value);
  return Number.isFinite(number) ? number.toFixed(digits).replace(/\.?0+$/, '') : '—';
}

function formatMonth(value: string | null | undefined): string {
  return value ? value.slice(0, 7) : '—';
}

function uniqueSorted(values: Array<string | null | undefined>): string[] {
  return [...new Set(values.map((value) => value?.trim()).filter(Boolean) as string[])].sort(
    (a, b) => a.localeCompare(b, 'zh-CN'),
  );
}

function TrendChart({
  points,
  label,
  unit,
}: {
  points: Array<{ month: string; value: number | null }>;
  label: string;
  unit: string;
}) {
  const valid = points.filter(
    (point): point is { month: string; value: number } => point.value !== null,
  );
  if (valid.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-slate-200 px-4 py-10 text-center text-sm text-slate-400">
        该设备暂无{label}趋势数据。
      </p>
    );
  }

  const width = 760;
  const height = 250;
  const padding = { left: 56, right: 22, top: 20, bottom: 42 };
  const values = valid.map((point) => point.value);
  const minValue = Math.min(...values);
  const maxValue = Math.max(...values);
  const span = maxValue - minValue || 1;
  const minY = minValue - span * 0.12;
  const maxY = maxValue + span * 0.12;
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const stepX = points.length > 1 ? plotWidth / (points.length - 1) : 0;
  const xOf = (index: number) => padding.left + index * stepX;
  const yOf = (value: number) =>
    padding.top + ((maxY - value) / (maxY - minY || 1)) * plotHeight;

  const linePoints = points
    .map((point, index) =>
      point.value === null ? null : `${xOf(index)},${yOf(point.value)}`,
    )
    .filter(Boolean)
    .join(' ');

  return (
    <div className="overflow-x-auto">
      <svg viewBox={`0 0 ${width} ${height}`} className="h-[250px] w-full min-w-[620px]">
        <line
          x1={padding.left}
          y1={padding.top}
          x2={padding.left}
          y2={height - padding.bottom}
          stroke="#e2e8f0"
        />
        <line
          x1={padding.left}
          y1={height - padding.bottom}
          x2={width - padding.right}
          y2={height - padding.bottom}
          stroke="#e2e8f0"
        />
        <text x={4} y={padding.top + 4} className="fill-slate-400 text-[11px]">
          {formatNumber(maxY)}
        </text>
        <text x={4} y={height - padding.bottom} className="fill-slate-400 text-[11px]">
          {formatNumber(minY)}
        </text>
        {linePoints ? (
          <polyline
            fill="none"
            stroke="#2563eb"
            strokeWidth="2.5"
            strokeLinejoin="round"
            strokeLinecap="round"
            points={linePoints}
          />
        ) : null}
        {points.map((point, index) =>
          point.value === null ? null : (
            <g key={`${point.month}-${index}`}>
              <circle
                cx={xOf(index)}
                cy={yOf(point.value)}
                r="4"
                fill="#ffffff"
                stroke="#2563eb"
                strokeWidth="2"
              >
                <title>
                  {point.month}：{formatNumber(point.value)} {unit}
                </title>
              </circle>
              <text
                x={xOf(index)}
                y={height - 16}
                textAnchor="middle"
                className="fill-slate-400 text-[10px]"
              >
                {formatMonth(point.month)}
              </text>
            </g>
          ),
        )}
        <text x={width - 80} y={16} className="fill-slate-400 text-[11px]">
          {label}（{unit}）
        </text>
      </svg>
    </div>
  );
}

export default function PowerPanel() {
  const [devices, setDevices] = useState<PowerDevice[]>([]);
  const [monthly, setMonthly] = useState<PowerMonthlyEnriched[]>([]);
  const [rules, setRules] = useState<RuleView[]>([]);
  const [readiness, setReadiness] = useState<RuleReadiness>(EMPTY_READINESS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const [recordMonth, setRecordMonth] = useState('');
  const [deviceFilter, setDeviceFilter] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [branchFilter, setBranchFilter] = useState('');
  const [meterFilter, setMeterFilter] = useState('');
  const [keyword, setKeyword] = useState('');

  const [importing, setImporting] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importResult, setImportResult] = useState<PowerImportSummary | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [trendDeviceId, setTrendDeviceId] = useState('');
  const [trendMetric, setTrendMetric] = useState<TrendMetric>('running_current');
  const [trendRows, setTrendRows] = useState<PowerMonthlyEnriched[]>([]);
  const [trendLoading, setTrendLoading] = useState(false);

  const departmentOptions = useMemo(
    () => uniqueSorted(devices.map((device) => device.factory_department)),
    [devices],
  );
  const branchOptions = useMemo(
    () => uniqueSorted(devices.map((device) => device.branch_plant)),
    [devices],
  );
  const trendMetricOption = TREND_METRICS.find((item) => item.value === trendMetric)!;
  const resolvedTrendDeviceId =
    trendDeviceId || (devices.length > 0 ? String(devices[0].id) : '');

  const loadDevices = useCallback(async () => {
    const response = await fetch('/api/power/devices', { cache: 'no-store' });
    if (!response.ok) throw new Error(await readError(response));
    const list = (await response.json()) as PowerDevice[];
    setDevices(Array.isArray(list) ? list : []);
  }, []);

  const loadRules = useCallback(async () => {
    const response = await fetch('/api/power/rules', { cache: 'no-store' });
    if (!response.ok) throw new Error(await readError(response));
    const data = (await response.json()) as RulesResponse;
    setRules(Array.isArray(data.rules) ? data.rules : []);
    setReadiness(data.readiness ?? EMPTY_READINESS);
  }, []);

  const loadMonthly = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (recordMonth) params.set('record_month', recordMonth);
      if (deviceFilter) params.set('device_id', deviceFilter);
      if (departmentFilter) params.set('factory_department', departmentFilter);
      if (branchFilter) params.set('branch_plant', branchFilter);
      if (meterFilter) params.set('has_power_meter', meterFilter);
      if (keyword.trim()) params.set('keyword', keyword.trim());

      const response = await fetch(
        `/api/power/monthly${params.toString() ? `?${params.toString()}` : ''}`,
        { cache: 'no-store' },
      );
      if (!response.ok) throw new Error(await readError(response));
      const list = (await response.json()) as PowerMonthlyEnriched[];
      setMonthly(Array.isArray(list) ? list : []);
      setError(null);
    } catch (err) {
      setMonthly([]);
      setError(errorMessageOf(err));
    } finally {
      setLoading(false);
    }
  }, [recordMonth, deviceFilter, departmentFilter, branchFilter, meterFilter, keyword]);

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

  useEffect(() => {
    if (!resolvedTrendDeviceId) return;
    let cancelled = false;
    void (async () => {
      setTrendLoading(true);
      try {
        const response = await fetch(
          `/api/power/monthly?device_id=${encodeURIComponent(resolvedTrendDeviceId)}`,
          { cache: 'no-store' },
        );
        if (!response.ok) throw new Error(await readError(response));
        const list = (await response.json()) as PowerMonthlyEnriched[];
        if (!cancelled) {
          setTrendRows(
            (Array.isArray(list) ? list : []).sort((a, b) =>
              a.record_month.localeCompare(b.record_month),
            ),
          );
        }
      } catch {
        if (!cancelled) setTrendRows([]);
      } finally {
        if (!cancelled) setTrendLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [resolvedTrendDeviceId]);

  const stats = useMemo(() => {
    const withMeter = devices.filter((device) => device.has_power_meter).length;
    const currentValues = monthly
      .map((row) => row.running_current)
      .filter((value): value is number => value !== null && value !== undefined);
    const averageCurrent =
      currentValues.length > 0
        ? currentValues.reduce((sum, value) => sum + value, 0) / currentValues.length
        : null;
    return {
      deviceTotal: devices.length,
      withMeter,
      withoutMeter: devices.length - withMeter,
      monthlyTotal: monthly.length,
      averageCurrent,
    };
  }, [devices, monthly]);

  const trendPoints = useMemo(
    () =>
      (resolvedTrendDeviceId ? trendRows : []).map((row) => ({
        month: row.record_month,
        value:
          row[trendMetric] === null || row[trendMetric] === undefined
            ? null
            : Number(row[trendMetric]),
      })),
    [resolvedTrendDeviceId, trendRows, trendMetric],
  );

  const clearFilters = () => {
    setRecordMonth('');
    setDeviceFilter('');
    setDepartmentFilter('');
    setBranchFilter('');
    setMeterFilter('');
    setKeyword('');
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
      const response = await fetch('/api/power/import', {
        method: 'POST',
        body: formData,
      });
      if (!response.ok) throw new Error(await readError(response));
      const result = (await response.json()) as PowerImportSummary;
      setImportResult(result);
      setMessage(
        `导入完成：解析 ${result.parsedRows} 行，成功 ${result.successRows} 行，跳过 ${result.skippedRows} 行。`,
      );
      setImportFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      await Promise.all([loadDevices(), loadMonthly(), loadRules()]);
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
              电量统计 · 原料用电量统计
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              设备主表、月度抄表记录、设备月度趋势和规则阈值登记。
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
              value={recordMonth}
              onChange={(event) => setRecordMonth(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
            />
          </label>
          <label className="text-sm text-slate-600">
            设备
            <select
              value={deviceFilter}
              onChange={(event) => setDeviceFilter(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
            >
              <option value="">全部设备</option>
              {devices.map((device) => (
                <option key={String(device.id)} value={String(device.id)}>
                  {device.device_name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm text-slate-600">
            厂部
            <select
              value={departmentFilter}
              onChange={(event) => setDepartmentFilter(event.target.value)}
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
            分厂
            <select
              value={branchFilter}
              onChange={(event) => setBranchFilter(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
            >
              <option value="">全部分厂</option>
              {branchOptions.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm text-slate-600">
            安装电表
            <select
              value={meterFilter}
              onChange={(event) => setMeterFilter(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
            >
              <option value="">全部</option>
              <option value="1">有电表</option>
              <option value="0">无电表</option>
            </select>
          </label>
          <label className="text-sm text-slate-600">
            关键字
            <input
              type="text"
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
              placeholder="设备/厂部/分厂"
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
          { label: '设备总数', value: String(stats.deviceTotal), tone: 'text-slate-900' },
          { label: '有电表', value: String(stats.withMeter), tone: 'text-emerald-700' },
          { label: '无电表', value: String(stats.withoutMeter), tone: 'text-orange-700' },
          { label: '月度记录数', value: String(stats.monthlyTotal), tone: 'text-blue-700' },
          {
            label: '平均运行电流(A)',
            value: formatNumber(stats.averageCurrent),
            tone: 'text-indigo-700',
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

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
        <h3 className="text-base font-semibold text-slate-900">导入原料用电量统计</h3>
        <p className="mt-1 text-sm text-slate-500">
          自动识别 2026年6月、2026年7月 等月份分组，每组四列：运行电流(A)、抄表数(kWh)、抄表时间、距上次抄表停机时间(h)。
        </p>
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
              处理 Sheet {importResult.sheetsProcessed} 个，解析 {importResult.parsedRows} 行，成功{' '}
              {importResult.successRows} 行，跳过 {importResult.skippedRows} 行。
            </div>
            <div className="mt-1">
              设备新建 {importResult.devicesCreated}，匹配 {importResult.devicesMatched}，月度新增{' '}
              {importResult.monthlyCreated}，更新 {importResult.monthlyUpdated}。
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
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h3 className="text-base font-semibold text-slate-900">按设备查看月度趋势</h3>
            <p className="mt-1 text-sm text-slate-500">
              选择设备和指标，查看该设备全部月份的历史趋势。
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <select
              value={resolvedTrendDeviceId}
              onChange={(event) => setTrendDeviceId(event.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
            >
              <option value="">全部设备</option>
              {devices.map((device) => (
                <option key={String(device.id)} value={String(device.id)}>
                  {device.device_name}
                </option>
              ))}
            </select>
            <select
              value={trendMetric}
              onChange={(event) => setTrendMetric(event.target.value as TrendMetric)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
            >
              {TREND_METRICS.map((metric) => (
                <option key={metric.value} value={metric.value}>
                  {metric.label}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="mt-4">
          {trendLoading ? (
            <p className="py-8 text-center text-sm text-slate-400">趋势数据加载中...</p>
          ) : resolvedTrendDeviceId ? (
            <TrendChart
              points={trendPoints}
              label={trendMetricOption.label}
              unit={trendMetricOption.unit}
            />
          ) : (
            <p className="py-8 text-center text-sm text-slate-400">请选择设备。</p>
          )}
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
        <h3 className="text-base font-semibold text-slate-900">月度抄表记录</h3>
        {loading ? (
          <p className="py-8 text-center text-sm text-slate-400">月度记录加载中...</p>
        ) : monthly.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-400">暂无电量统计月度记录。</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="min-w-[1180px] text-left text-sm">
              <thead className="border-b border-slate-200 text-xs text-slate-500">
                <tr>
                  <th className="px-3 py-2">设备</th>
                  <th className="px-3 py-2">厂部 / 分厂</th>
                  <th className="px-3 py-2">安装电表</th>
                  <th className="px-3 py-2">额定功率(kW)</th>
                  <th className="px-3 py-2">月份</th>
                  <th className="px-3 py-2">运行电流(A)</th>
                  <th className="px-3 py-2">抄表数(kWh)</th>
                  <th className="px-3 py-2">抄表时间</th>
                  <th className="px-3 py-2">停机时间(h)</th>
                  <th className="px-3 py-2">备注</th>
                </tr>
              </thead>
              <tbody>
                {monthly.map((row) => (
                  <tr key={String(row.id)} className="border-b border-slate-100">
                    <td className="px-3 py-2 font-medium text-slate-700">
                      {row.device_name ?? '—'}
                    </td>
                    <td className="px-3 py-2 text-slate-500">
                      {[row.factory_department, row.branch_plant].filter(Boolean).join(' / ') ||
                        '—'}
                    </td>
                    <td className="px-3 py-2 text-slate-500">
                      {row.has_power_meter === null || row.has_power_meter === undefined
                        ? '—'
                        : row.has_power_meter
                          ? '有'
                          : '无'}
                    </td>
                    <td className="px-3 py-2 text-slate-500">
                      {formatNumber(row.rated_power_kw)}
                    </td>
                    <td className="px-3 py-2 text-slate-500">{formatMonth(row.record_month)}</td>
                    <td className="px-3 py-2 text-slate-500">
                      {formatNumber(row.running_current)}
                    </td>
                    <td className="px-3 py-2 text-slate-500">
                      {formatNumber(row.meter_reading)}
                    </td>
                    <td className="px-3 py-2 text-slate-500">
                      {row.meter_reading_time ?? '—'}
                    </td>
                    <td className="px-3 py-2 text-slate-500">
                      {formatNumber(row.last_stop_hours)}
                    </td>
                    <td className="px-3 py-2 text-slate-500">{row.remark ?? '—'}</td>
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
