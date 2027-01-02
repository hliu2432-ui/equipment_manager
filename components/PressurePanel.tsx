'use client';

import {
  Component,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ErrorInfo,
  type FormEvent,
  type ReactNode,
} from 'react';
import {
  PRESSURE_DATA_STATUS_LABELS,
  pressureStatusLabel,
  type PressureChamber,
  type PressureDevice,
  type PressureImportSummary,
  type PressureMonthlyEnriched,
} from '@/lib/pressureTypes';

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

const EMPTY_READINESS: RuleReadiness = {
  totalRules: 0,
  enabledRules: 0,
  thresholdConfiguredRules: 0,
  runnableRules: 0,
  checkSkipped: true,
  reason: '规则加载中',
};

function toList<T>(data: unknown): T[] {
  if (Array.isArray(data)) return data as T[];
  if (data && typeof data === 'object') {
    const record = data as { items?: unknown; list?: unknown; data?: unknown };
    if (Array.isArray(record.items)) return record.items as T[];
    if (Array.isArray(record.list)) return record.list as T[];
    if (Array.isArray(record.data)) return record.data as T[];
  }
  return [];
}

function normalizeRulesResponse(data: unknown): {
  rules: RuleView[];
  readiness: RuleReadiness;
} {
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
  const readiness =
    record.readiness && typeof record.readiness === 'object'
      ? (record.readiness as RuleReadiness)
      : EMPTY_READINESS;
  return {
    rules: toList<RuleView>(record.rules ?? record.items),
    readiness,
  };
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

function formatNumber(value: number | string | null | undefined, digits = 2): string {
  if (value === null || value === undefined || value === '') return '—';
  const number = Number(value);
  if (!Number.isFinite(number)) return '—';
  return number.toFixed(digits).replace(/\.?0+$/, '');
}

function formatMonth(value: string | null | undefined): string {
  return value ? value.slice(0, 7) : '—';
}

function TrendChart({
  points,
}: {
  points: Array<{ month: string; value: number | null; status: string }>;
}) {
  const safePoints = Array.isArray(points) ? points : [];
  const valid = safePoints.filter(
    (point): point is { month: string; value: number; status: string } =>
      point.value !== null,
  );
  if (valid.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-slate-200 px-4 py-10 text-center text-sm text-slate-400">
        该分室暂无压差趋势数据。
      </p>
    );
  }

  const width = 760;
  const height = 250;
  const padding = { left: 58, right: 22, top: 20, bottom: 42 };
  const values = valid.map((point) => point.value);
  const minValue = Math.min(...values);
  const maxValue = Math.max(...values);
  const span = maxValue - minValue || 1;
  const minY = minValue - span * 0.12;
  const maxY = maxValue + span * 0.12;
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const stepX = safePoints.length > 1 ? plotWidth / (safePoints.length - 1) : 0;
  const xOf = (index: number) => padding.left + index * stepX;
  const yOf = (value: number) =>
    padding.top + ((maxY - value) / (maxY - minY || 1)) * plotHeight;
  const linePoints = safePoints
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
            stroke="#7c3aed"
            strokeWidth="2.5"
            strokeLinejoin="round"
            strokeLinecap="round"
            points={linePoints}
          />
        ) : null}
        {safePoints.map((point, index) =>
          point.value === null ? null : (
            <g key={`${point.month}-${index}`}>
              <circle
                cx={xOf(index)}
                cy={yOf(point.value)}
                r="4"
                fill="#ffffff"
                stroke="#7c3aed"
                strokeWidth="2"
              >
                <title>
                  {point.month}：{formatNumber(point.value)}（
                  {pressureStatusLabel(point.status)}）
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
        <text x={width - 72} y={16} className="fill-slate-400 text-[11px]">
          压差
        </text>
      </svg>
    </div>
  );
}

function countTrendUp(rows: PressureMonthlyEnriched[]): number {
  const bySeries = new Map<string, PressureMonthlyEnriched[]>();
  for (const row of rows) {
    if (row.pressure_diff === null || row.pressure_diff === undefined) continue;
    const key = `${String(row.device_id)}|${String(row.chamber_id)}`;
    bySeries.set(key, [...(bySeries.get(key) ?? []), row]);
  }
  let count = 0;
  for (const series of bySeries.values()) {
    const sorted = [...series].sort((a, b) => a.record_month.localeCompare(b.record_month));
    if (sorted.length < 2) continue;
    const previous = Number(sorted[sorted.length - 2].pressure_diff);
    const latest = Number(sorted[sorted.length - 1].pressure_diff);
    if (Number.isFinite(previous) && Number.isFinite(latest) && latest > previous) {
      count += 1;
    }
  }
  return count;
}

function PressurePanelContent() {
  const [devices, setDevices] = useState<PressureDevice[]>([]);
  const [chambers, setChambers] = useState<PressureChamber[]>([]);
  const [monthly, setMonthly] = useState<PressureMonthlyEnriched[]>([]);
  const [rules, setRules] = useState<RuleView[]>([]);
  const [readiness, setReadiness] = useState<RuleReadiness>(EMPTY_READINESS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const [deviceFilter, setDeviceFilter] = useState('');
  const [chamberFilter, setChamberFilter] = useState('');
  const [monthFilter, setMonthFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [keyword, setKeyword] = useState('');

  const [importing, setImporting] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importYear, setImportYear] = useState(String(new Date().getFullYear()));
  const [importResult, setImportResult] = useState<PressureImportSummary | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [trendDeviceId, setTrendDeviceId] = useState('');
  const [trendChamberId, setTrendChamberId] = useState('');
  const [trendRows, setTrendRows] = useState<PressureMonthlyEnriched[]>([]);
  const [trendLoading, setTrendLoading] = useState(false);

  const safeDevices = useMemo(
    () => (Array.isArray(devices) ? devices : []),
    [devices],
  );
  const safeChambers = useMemo(
    () => (Array.isArray(chambers) ? chambers : []),
    [chambers],
  );
  const safeMonthly = useMemo(
    () => (Array.isArray(monthly) ? monthly : []),
    [monthly],
  );
  const safeRules = useMemo(
    () => (Array.isArray(rules) ? rules : []),
    [rules],
  );
  const safeTrendRows = useMemo(
    () => (Array.isArray(trendRows) ? trendRows : []),
    [trendRows],
  );

  const filterChambers = useMemo(
    () =>
      safeChambers.filter(
        (chamber) => !deviceFilter || String(chamber.device_id) === deviceFilter,
      ),
    [safeChambers, deviceFilter],
  );

  const resolvedTrendDeviceId =
    trendDeviceId || (safeDevices.length > 0 ? String(safeDevices[0].id) : '');
  const trendChambers = useMemo(
    () =>
      safeChambers.filter(
        (chamber) => String(chamber.device_id) === resolvedTrendDeviceId,
      ),
    [safeChambers, resolvedTrendDeviceId],
  );
  const resolvedTrendChamberId =
    trendChamberId ||
    (trendChambers.length > 0 ? String(trendChambers[0].id) : '');

  const loadDevices = useCallback(async () => {
    const response = await fetch('/api/pressure/devices', { cache: 'no-store' });
    if (!response.ok) throw new Error(await readError(response));
    const data: unknown = await response.json();
    setDevices(toList<PressureDevice>(data));
  }, []);

  const loadChambers = useCallback(async () => {
    const response = await fetch('/api/pressure/chambers', { cache: 'no-store' });
    if (!response.ok) throw new Error(await readError(response));
    const data: unknown = await response.json();
    setChambers(toList<PressureChamber>(data));
  }, []);

  const loadRules = useCallback(async () => {
    const response = await fetch('/api/pressure/rules', { cache: 'no-store' });
    if (!response.ok) throw new Error(await readError(response));
    const data: unknown = await response.json();
    const normalized = normalizeRulesResponse(data);
    setRules(normalized.rules);
    setReadiness(normalized.readiness);
  }, []);

  const loadMonthly = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (deviceFilter) params.set('device_id', deviceFilter);
      if (chamberFilter) params.set('chamber_id', chamberFilter);
      if (monthFilter) params.set('record_month', monthFilter);
      if (statusFilter) params.set('data_status', statusFilter);
      if (keyword.trim()) params.set('keyword', keyword.trim());
      const response = await fetch(
        `/api/pressure/monthly${params.toString() ? `?${params.toString()}` : ''}`,
        { cache: 'no-store' },
      );
      if (!response.ok) throw new Error(await readError(response));
      const data: unknown = await response.json();
      setMonthly(toList<PressureMonthlyEnriched>(data));
      setError(null);
    } catch (err) {
      setMonthly([]);
      setError(errorMessageOf(err));
    } finally {
      setLoading(false);
    }
  }, [deviceFilter, chamberFilter, monthFilter, statusFilter, keyword]);

  useEffect(() => {
    void (async () => {
      try {
        await Promise.all([loadDevices(), loadChambers(), loadRules()]);
      } catch (err) {
        setError(errorMessageOf(err));
      }
    })();
  }, [loadDevices, loadChambers, loadRules]);

  useEffect(() => {
    void (async () => {
      await loadMonthly();
    })();
  }, [loadMonthly]);

  useEffect(() => {
    if (!resolvedTrendDeviceId || !resolvedTrendChamberId) return;
    let cancelled = false;
    void (async () => {
      setTrendLoading(true);
      try {
        const response = await fetch(
          `/api/pressure/trend?device_id=${encodeURIComponent(resolvedTrendDeviceId)}&chamber_id=${encodeURIComponent(resolvedTrendChamberId)}`,
          { cache: 'no-store' },
        );
        if (!response.ok) throw new Error(await readError(response));
        const data: unknown = await response.json();
        if (!cancelled) {
          setTrendRows(
            toList<PressureMonthlyEnriched>(data).sort((a, b) =>
              a.record_month.localeCompare(b.record_month),
            ),
          );
        }
      } catch (err) {
        if (!cancelled) {
          setTrendRows([]);
          setError(errorMessageOf(err));
        }
      } finally {
        if (!cancelled) setTrendLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [resolvedTrendDeviceId, resolvedTrendChamberId]);

  const stats = useMemo(() => {
    const latestMonth =
      safeMonthly.length > 0
        ? safeMonthly.reduce(
            (latest, row) => (row.record_month > latest ? row.record_month : latest),
            safeMonthly[0].record_month,
          )
        : '';
    const referenceMonth = monthFilter || latestMonth;
    const referenceRows = referenceMonth
      ? safeMonthly.filter((row) => row.record_month === referenceMonth)
      : [];
    const filled = referenceRows.filter(
      (row) => row.data_status !== 'missing' && row.pressure_diff !== null,
    ).length;
    const missing = referenceRows.filter(
      (row) => row.data_status === 'missing',
    ).length;
    const faultCount = safeMonthly.filter(
      (row) => row.data_status === 'sensor_fault' || row.data_status === 'cleaning_fault',
    ).length;

    return {
      devices: safeDevices.length,
      chambers: safeChambers.length,
      referenceMonth,
      filled,
      missing,
      abnormalOrTrendUp: countTrendUp(safeMonthly) + faultCount,
    };
  }, [safeChambers, safeDevices, safeMonthly, monthFilter]);

  const trendPoints = useMemo(
    () =>
      (resolvedTrendChamberId ? safeTrendRows : []).map((row) => ({
        month: row.record_month,
        value:
          row.pressure_diff === null || row.pressure_diff === undefined
            ? null
            : Number(row.pressure_diff),
        status: row.data_status,
      })),
    [resolvedTrendChamberId, safeTrendRows],
  );

  const clearFilters = () => {
    setDeviceFilter('');
    setChamberFilter('');
    setMonthFilter('');
    setStatusFilter('');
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
      if (importYear.trim()) {
        formData.append('year', importYear.trim());
        formData.append('record_year', importYear.trim());
      }
      const response = await fetch('/api/pressure/import', {
        method: 'POST',
        body: formData,
      });
      if (!response.ok) throw new Error(await readError(response));
      const result = (await response.json()) as PressureImportSummary;
      setImportResult(result);
      setMessage(
        `导入完成：解析 ${result.parsedRows} 行，成功 ${result.successRows} 行，跳过 ${result.skippedRows} 行。`,
      );
      setImportFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      await Promise.all([loadDevices(), loadChambers(), loadMonthly(), loadRules()]);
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
              压差倾向 · 除尘设备压差倾向管理记录
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              月度填写；每月月底 5 天前提交。压力传感器损坏、清灰系统故障待数据正确后填写；变频除尘器按高速填写；更换布袋后备注填写更换时间。
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              void (async () => {
                await Promise.all([
                  loadDevices(),
                  loadChambers(),
                  loadMonthly(),
                  loadRules(),
                ]);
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
            设备
            <select
              value={deviceFilter}
              onChange={(event) => {
                setDeviceFilter(event.target.value);
                setChamberFilter('');
              }}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
            >
              <option value="">全部设备</option>
              {safeDevices.map((device) => (
                <option key={String(device.id)} value={String(device.id)}>
                  {device.device_name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm text-slate-600">
            分室
            <select
              value={chamberFilter}
              onChange={(event) => setChamberFilter(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
            >
              <option value="">全部分室</option>
              {filterChambers.map((chamber) => (
                <option key={String(chamber.id)} value={String(chamber.id)}>
                  {chamber.chamber_name || chamber.chamber_no}
                </option>
              ))}
            </select>
          </label>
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
            数据状态
            <select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
            >
              <option value="">全部状态</option>
              {Object.entries(PRESSURE_DATA_STATUS_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm text-slate-600">
            关键字
            <input
              type="text"
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
              placeholder="设备/分室/备注"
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
          { label: '设备数', value: String(stats.devices), tone: 'text-slate-900' },
          { label: '分室数', value: String(stats.chambers), tone: 'text-blue-700' },
          {
            label: '本月已填',
            value: String(stats.filled),
            tone: 'text-emerald-700',
            hint: stats.referenceMonth || '—',
          },
          { label: '缺失', value: String(stats.missing), tone: 'text-orange-700' },
          {
            label: '异常/趋势上升',
            value: String(stats.abnormalOrTrendUp),
            tone: 'text-red-700',
          },
        ].map((item) => (
          <div
            key={item.label}
            className="rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm"
          >
            <div className="text-xs text-slate-400">{item.label}</div>
            <div className={`mt-1 text-2xl font-semibold ${item.tone}`}>{item.value}</div>
            {item.hint ? <div className="mt-1 text-[11px] text-slate-400">{item.hint}</div> : null}
          </div>
        ))}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
        <h3 className="text-base font-semibold text-slate-900">导入压差倾向管理记录表</h3>
        <p className="mt-1 text-sm text-slate-500">
          设备名称支持合并单元格向下填充；分室 1#、2#、3# 映射；1月–12月映射为月度；空值跳过，“无”记为缺失，数值 0 保留。
        </p>
        <form onSubmit={handleImport} className="mt-4 grid gap-3 sm:grid-cols-[1fr_160px_auto] sm:items-end">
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
            年份
            <input
              type="number"
              min="2000"
              max="2100"
              value={importYear}
              onChange={(event) => setImportYear(event.target.value)}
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
        {importResult ? (
          <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
            <div>
              处理 Sheet {importResult.sheetsProcessed} 个，解析 {importResult.parsedRows} 行，成功{' '}
              {importResult.successRows} 行，跳过 {importResult.skippedRows} 行。
            </div>
            <div className="mt-1">
              设备新建 {importResult.devicesCreated}，匹配 {importResult.devicesMatched}，分室新建{' '}
              {importResult.chambersCreated}，匹配 {importResult.chambersMatched}，月度新增{' '}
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
            <h3 className="text-base font-semibold text-slate-900">按设备 + 分室查看压差月度趋势</h3>
            <p className="mt-1 text-sm text-slate-500">
              缺失数据不绘制数据点，趋势查询独立于列表筛选。
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <select
              value={resolvedTrendDeviceId}
              onChange={(event) => {
                setTrendDeviceId(event.target.value);
                setTrendChamberId('');
              }}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
            >
              <option value="">全部设备</option>
              {safeDevices.map((device) => (
                <option key={String(device.id)} value={String(device.id)}>
                  {device.device_name}
                </option>
              ))}
            </select>
            <select
              value={resolvedTrendChamberId}
              onChange={(event) => setTrendChamberId(event.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
            >
              <option value="">全部分室</option>
              {trendChambers.map((chamber) => (
                <option key={String(chamber.id)} value={String(chamber.id)}>
                  {chamber.chamber_name || chamber.chamber_no}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="mt-4">
          {trendLoading ? (
            <p className="py-8 text-center text-sm text-slate-400">趋势数据加载中...</p>
          ) : resolvedTrendChamberId ? (
            <TrendChart points={trendPoints} />
          ) : (
            <p className="py-8 text-center text-sm text-slate-400">请选择设备分室。</p>
          )}
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
        <h3 className="text-base font-semibold text-slate-900">压差月度记录</h3>
        {loading ? (
          <p className="py-8 text-center text-sm text-slate-400">月度记录加载中...</p>
        ) : safeMonthly.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-400">暂无压差月度记录。</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="min-w-[980px] text-left text-sm">
              <thead className="border-b border-slate-200 text-xs text-slate-500">
                <tr>
                  <th className="px-3 py-2">设备</th>
                  <th className="px-3 py-2">分室</th>
                  <th className="px-3 py-2">作业区</th>
                  <th className="px-3 py-2">月份</th>
                  <th className="px-3 py-2">压差</th>
                  <th className="px-3 py-2">数据状态</th>
                  <th className="px-3 py-2">备注</th>
                </tr>
              </thead>
              <tbody>
                {safeMonthly.map((row) => (
                  <tr key={String(row.id)} className="border-b border-slate-100">
                    <td className="px-3 py-2 font-medium text-slate-700">
                      {row.device_name ?? '—'}
                    </td>
                    <td className="px-3 py-2 text-slate-500">
                      {row.chamber_name || row.chamber_no || '—'}
                    </td>
                    <td className="px-3 py-2 text-slate-500">{row.workshop ?? '—'}</td>
                    <td className="px-3 py-2 text-slate-500">{formatMonth(row.record_month)}</td>
                    <td className="px-3 py-2 text-slate-700">{formatNumber(row.pressure_diff)}</td>
                    <td className="px-3 py-2">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                          row.data_status === 'missing'
                            ? 'bg-orange-50 text-orange-700'
                            : row.data_status === 'normal'
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-red-50 text-red-700'
                        }`}
                      >
                        {pressureStatusLabel(row.data_status)}
                      </span>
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
        {safeRules.length > 0 ? (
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
                {safeRules.map((rule) => (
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

class PressurePanelErrorBoundary extends Component<
  { children: ReactNode },
  { error: string | null }
> {
  state: { error: string | null } = { error: null };

  static getDerivedStateFromError(error: unknown): { error: string } {
    return {
      error: error instanceof Error ? error.message : '压差倾向页面加载失败',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('PressurePanel render failed', error, info);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">
          <div className="font-semibold">压差倾向页面加载失败</div>
          <div className="mt-1 break-all">{this.state.error}</div>
          <button
            type="button"
            onClick={() => this.setState({ error: null })}
            className="mt-3 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100"
          >
            重试
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function PressurePanel() {
  return (
    <PressurePanelErrorBoundary>
      <PressurePanelContent />
    </PressurePanelErrorBoundary>
  );
}
