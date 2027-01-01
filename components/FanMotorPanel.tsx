'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  FAN_AXES,
  FAN_AXIS_LABELS,
  FAN_MEASURE_GROUPS,
  FAN_MEASURE_GROUP_LABELS,
  FAN_POSITIONS,
  FAN_POSITION_LABELS,
  type FanAxis,
  type FanMeasureGroup,
  type FanMotorDevice,
  type FanMotorImportSummary,
  type FanMotorMeasurement,
  type FanMotorMonthlyEnriched,
  type FanMotorTrendPoint,
  type FanPosition,
} from '@/lib/fanMotorTypes';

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

type RuleDraft = {
  threshold: string;
  thresholdMax: string;
  enabled: boolean;
  sourceDoc: string;
  remark: string;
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

function inputValue(value: number | string | null): string {
  return value === null || value === undefined ? '' : String(value);
}

function ruleDraftFrom(rule: RuleView): RuleDraft {
  return {
    threshold: inputValue(rule.threshold),
    thresholdMax: inputValue(rule.threshold_max),
    enabled: rule.enabled,
    sourceDoc: rule.source_doc ?? '',
    remark: rule.remark ?? '',
  };
}

function parseOptionalNumberInput(value: string): number | null | 'invalid' {
  const text = value.trim();
  if (!text) return null;
  const number = Number(text);
  return Number.isFinite(number) ? number : 'invalid';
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

function formatNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  return value.slice(0, 10);
}

function trendChartPath(points: FanMotorTrendPoint[], width: number, height: number): string {
  if (points.length === 0) return '';
  const values = points.map((point) => point.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || Math.max(Math.abs(max), 1) * 0.1;
  const padding = 20;

  return points
    .map((point, index) => {
      const x =
        points.length === 1
          ? width / 2
          : padding + (index / (points.length - 1)) * (width - padding * 2);
      const y =
        height - padding - ((point.value - min) / range) * (height - padding * 2);
      return `${index === 0 ? 'M' : 'L'} ${x.toFixed(2)} ${y.toFixed(2)}`;
    })
    .join(' ');
}

function TrendChart({ points }: { points: FanMotorTrendPoint[] }) {
  const width = 640;
  const height = 190;
  const path = trendChartPath(points, width, height);

  if (points.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50 text-sm text-slate-400">
        暂无趋势数据
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="按月份的风机电机测点趋势"
        className="h-48 w-full overflow-visible"
      >
        <line
          x1="20"
          y1={height - 20}
          x2={width - 20}
          y2={height - 20}
          stroke="#e2e8f0"
          strokeWidth="1"
        />
        <line x1="20" y1="20" x2="20" y2={height - 20} stroke="#e2e8f0" strokeWidth="1" />
        <path d={path} fill="none" stroke="#2563eb" strokeWidth="2.5" strokeLinejoin="round" />
        {points.map((point, index) => {
          const values = points.map((item) => item.value);
          const min = Math.min(...values);
          const max = Math.max(...values);
          const range = max - min || Math.max(Math.abs(max), 1) * 0.1;
          const x =
            points.length === 1
              ? width / 2
              : 20 + (index / (points.length - 1)) * (width - 40);
          const y = height - 20 - ((point.value - min) / range) * (height - 40);
          return (
            <circle key={`${point.record_month}-${index}`} cx={x} cy={y} r="4" fill="#2563eb" />
          );
        })}
      </svg>
      <div className="mt-2 grid grid-cols-2 gap-2 text-xs text-slate-500 sm:grid-cols-4">
        {points.map((point) => (
          <div key={`${point.record_month}-${point.measure_group}-${point.position ?? ''}-${point.axis ?? ''}`}>
            <span className="font-medium text-slate-700">{point.record_month}</span>
            <span className="ml-1">
              {formatNumber(point.value)} {point.unit ?? ''}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function FanMotorPanel() {
  const [devices, setDevices] = useState<FanMotorDevice[]>([]);
  const [monthly, setMonthly] = useState<FanMotorMonthlyEnriched[]>([]);
  const [deviceFilter, setDeviceFilter] = useState('');
  const [monthFilter, setMonthFilter] = useState('');
  const [monthlyLoading, setMonthlyLoading] = useState(true);
  const [selectedMonthlyId, setSelectedMonthlyId] = useState('');
  const [measurements, setMeasurements] = useState<FanMotorMeasurement[]>([]);
  const [measurementLoading, setMeasurementLoading] = useState(false);
  const [trendDeviceId, setTrendDeviceId] = useState('');
  const [trendGroup, setTrendGroup] = useState<FanMeasureGroup>('fan_vibration');
  const [trendPosition, setTrendPosition] = useState('load');
  const [trendAxis, setTrendAxis] = useState('horizontal');
  const [trend, setTrend] = useState<FanMotorTrendPoint[]>([]);
  const [trendLoading, setTrendLoading] = useState(false);
  const [rules, setRules] = useState<RuleView[]>([]);
  const [ruleDrafts, setRuleDrafts] = useState<Record<string, RuleDraft>>({});
  const [savingRule, setSavingRule] = useState<string | null>(null);
  const [readiness, setReadiness] = useState<RuleReadiness>(EMPTY_READINESS);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [importMonth, setImportMonth] = useState('');
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importResult, setImportResult] = useState<FanMotorImportSummary | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadDevices = useCallback(async () => {
    const response = await fetch('/api/fan-motor/devices', { cache: 'no-store' });
    if (!response.ok) throw new Error(await readError(response));
    const list = (await response.json()) as FanMotorDevice[];
    setDevices(Array.isArray(list) ? list : []);
    setTrendDeviceId((current) => current || (list[0] ? String(list[0].id) : ''));
  }, []);

  const loadMonthly = useCallback(async () => {
    setMonthlyLoading(true);
    try {
      const params = new URLSearchParams();
      if (deviceFilter) params.set('device_id', deviceFilter);
      if (monthFilter) params.set('record_month', monthFilter);
      const response = await fetch(
        `/api/fan-motor/monthly${params.toString() ? `?${params.toString()}` : ''}`,
        { cache: 'no-store' },
      );
      if (!response.ok) throw new Error(await readError(response));
      const list = (await response.json()) as FanMotorMonthlyEnriched[];
      setMonthly(Array.isArray(list) ? list : []);
      setError(null);
    } catch (err) {
      setMonthly([]);
      setError(errorMessageOf(err));
    } finally {
      setMonthlyLoading(false);
    }
  }, [deviceFilter, monthFilter]);

  const loadRules = useCallback(async () => {
    try {
      const response = await fetch('/api/fan-motor/rules', { cache: 'no-store' });
      if (!response.ok) throw new Error(await readError(response));
      const data = (await response.json()) as RulesResponse;
      const list = Array.isArray(data.rules) ? data.rules : [];
      setRules(list);
      setRuleDrafts(Object.fromEntries(list.map((rule) => [rule.rule_code, ruleDraftFrom(rule)])));
      setReadiness(data.readiness ?? EMPTY_READINESS);
    } catch (err) {
      setError(errorMessageOf(err));
    }
  }, []);

  const loadTrend = useCallback(async () => {
    if (!trendDeviceId) {
      setTrend([]);
      return;
    }

    setTrendLoading(true);
    try {
      const params = new URLSearchParams({ device_id: trendDeviceId, measure_group: trendGroup });
      if (trendPosition) params.set('position', trendPosition);
      if (trendAxis) params.set('axis', trendAxis);
      const response = await fetch(`/api/fan-motor/trend?${params.toString()}`, {
        cache: 'no-store',
      });
      if (!response.ok) throw new Error(await readError(response));
      const points = (await response.json()) as FanMotorTrendPoint[];
      setTrend(Array.isArray(points) ? points : []);
    } catch (err) {
      setTrend([]);
      setError(errorMessageOf(err));
    } finally {
      setTrendLoading(false);
    }
  }, [trendDeviceId, trendGroup, trendPosition, trendAxis]);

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
    void (async () => {
      await loadTrend();
    })();
  }, [loadTrend]);

  const selectedMonthly = useMemo(
    () => monthly.find((item) => String(item.id) === selectedMonthlyId) ?? null,
    [monthly, selectedMonthlyId],
  );

  const groupedMeasurements = useMemo(() => {
    const map = new Map<FanMeasureGroup, FanMotorMeasurement[]>();
    for (const group of FAN_MEASURE_GROUPS) map.set(group, []);
    for (const measurement of measurements) {
      const list = map.get(measurement.measure_group);
      if (list) list.push(measurement);
    }
    return map;
  }, [measurements]);

  const selectMonthly = async (row: FanMotorMonthlyEnriched) => {
    setSelectedMonthlyId(String(row.id));
    setMeasurementLoading(true);
    setMeasurements([]);
    setMessage(null);
    try {
      const response = await fetch(
        `/api/fan-motor/measurements?monthly_id=${encodeURIComponent(String(row.id))}`,
        { cache: 'no-store' },
      );
      if (!response.ok) throw new Error(await readError(response));
      const list = (await response.json()) as FanMotorMeasurement[];
      setMeasurements(Array.isArray(list) ? list : []);
      setTrendDeviceId(String(row.device_id));
      if (Array.isArray(list) && list.length > 0) {
        setTrendGroup(list[0].measure_group);
        setTrendPosition(list[0].position ?? '');
        setTrendAxis(list[0].axis ?? '');
      }
    } catch (err) {
      setError(errorMessageOf(err));
    } finally {
      setMeasurementLoading(false);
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
      if (importMonth.trim()) formData.append('record_month', importMonth.trim());

      const response = await fetch('/api/fan-motor/import', {
        method: 'POST',
        body: formData,
      });
      if (!response.ok) throw new Error(await readError(response));
      const result = (await response.json()) as FanMotorImportSummary;
      setImportResult(result);
      setMessage(
        `导入完成：设备匹配 ${result.devicesMatched}，新建 ${result.devicesCreated}，月度新增 ${result.monthlyCreated}，测点 ${result.measurementsInserted}。`,
      );
      setImportFile(null);
      setImportMonth('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      await Promise.all([loadDevices(), loadMonthly(), loadRules()]);
    } catch (err) {
      setError(errorMessageOf(err));
    } finally {
      setImporting(false);
    }
  };

  const updateRuleDraft = (rule: RuleView, patch: Partial<RuleDraft>) => {
    setRuleDrafts((current) => ({
      ...current,
      [rule.rule_code]: {
        ...(current[rule.rule_code] ?? ruleDraftFrom(rule)),
        ...patch,
      },
    }));
  };

  const saveRule = async (ruleCode: string) => {
    const draft = ruleDrafts[ruleCode];
    if (!draft || savingRule) return;

    const threshold = parseOptionalNumberInput(draft.threshold);
    const thresholdMax = parseOptionalNumberInput(draft.thresholdMax);
    if (threshold === 'invalid' || thresholdMax === 'invalid') {
      setError('阈值和阈值上限必须是数字或留空');
      return;
    }

    setSavingRule(ruleCode);
    setError(null);
    setMessage(null);
    try {
      const response = await fetch('/api/fan-motor/rules', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rule_code: ruleCode,
          threshold,
          threshold_max: thresholdMax,
          enabled: draft.enabled,
          source_doc: draft.sourceDoc,
          remark: draft.remark,
        }),
      });
      if (!response.ok) throw new Error(await readError(response));
      setMessage(`规则 ${ruleCode} 已保存`);
      await loadRules();
    } catch (err) {
      setError(errorMessageOf(err));
    } finally {
      setSavingRule(null);
    }
  };

  const applyFilters = () => {
    void (async () => {
      await loadMonthly();
    })();
  };

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-slate-900">风机电机运行数据</h2>
            <p className="mt-1 text-sm text-slate-500">
              月度导入、测点明细与按 record_month 的趋势查询。规则阈值和启用状态可在下方规则区维护。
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

        <div className="mt-4 grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2 lg:grid-cols-4">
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
                  {device.device_no} · {device.device_name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm text-slate-600">
            记录月份
            <input
              type="month"
              value={monthFilter}
              onChange={(event) => setMonthFilter(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
            />
          </label>
          <div className="flex items-end">
            <button
              type="button"
              onClick={applyFilters}
              className="w-full rounded-lg bg-slate-800 px-3 py-2 text-sm font-medium text-white hover:bg-slate-700"
            >
              查询月度记录
            </button>
          </div>
          <div className="flex items-end">
            <button
              type="button"
              onClick={() => {
                setDeviceFilter('');
                setMonthFilter('');
              }}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
            >
              清除筛选
            </button>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-base font-semibold text-slate-900">月度导入</h3>
            <p className="mt-1 text-sm text-slate-500">
              支持多层表头 Excel；设备按 device_no/main_system_code/device_name 匹配或新建，同设备同月幂等更新。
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
            月份（可选，留空取 Sheet 名）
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

        {importResult ? (
          <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
            <div>
              处理 Sheet {importResult.sheetsProcessed} 个，跳过 {importResult.skippedRows} 行，规则检查：
              <span className="font-medium text-slate-800">
                {importResult.ruleCheck.skipped ? '已跳过' : '已执行/待执行'}
              </span>
            </div>
            <div className="mt-1 text-xs text-slate-500">{importResult.ruleCheck.reason}</div>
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
        <p className="mt-1 text-xs text-slate-400">
          阈值未填写或未启用时，该规则不参与规则检查；修改后请点击对应行“保存”。
        </p>

        {rules.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-slate-200 py-6 text-center text-sm text-slate-400">
            规则加载中或暂无规则。
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="min-w-[980px] text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="px-2 py-2">规则</th>
                  <th className="px-2 py-2">测点 / 对象</th>
                  <th className="px-2 py-2">条件</th>
                  <th className="px-2 py-2">阈值</th>
                  <th className="px-2 py-2">阈值上限</th>
                  <th className="px-2 py-2">启用</th>
                  <th className="px-2 py-2">来源文件</th>
                  <th className="px-2 py-2">备注</th>
                  <th className="px-2 py-2">操作</th>
                </tr>
              </thead>
              <tbody>
                {rules.map((rule) => {
                  const draft = ruleDrafts[rule.rule_code] ?? ruleDraftFrom(rule);
                  return (
                    <tr key={rule.rule_code} className="border-b border-slate-100 align-top">
                      <td className="px-2 py-2">
                        <div className="font-mono text-[11px] text-slate-500">{rule.rule_code}</div>
                        <div className="mt-0.5 text-slate-700">{rule.rule_name}</div>
                      </td>
                      <td className="px-2 py-2 text-slate-500">
                        <div>{rule.measure_group ?? '—'}</div>
                        <div className="text-[11px] text-slate-400">{rule.object_type}</div>
                      </td>
                      <td className="px-2 py-2 text-slate-500">
                        <div>{rule.operator}</div>
                        {rule.duration_scope ? (
                          <div className="text-[11px] text-slate-400">
                            {rule.duration_scope} {rule.duration_n ?? ''}
                          </div>
                        ) : null}
                      </td>
                      <td className="px-2 py-2">
                        <input
                          type="number"
                          step="any"
                          value={draft.threshold}
                          onChange={(event) =>
                            updateRuleDraft(rule, { threshold: event.target.value })
                          }
                          placeholder="待配置"
                          className="w-24 rounded-md border border-slate-200 px-2 py-1 text-xs text-slate-700"
                        />
                      </td>
                      <td className="px-2 py-2">
                        <input
                          type="number"
                          step="any"
                          value={draft.thresholdMax}
                          onChange={(event) =>
                            updateRuleDraft(rule, { thresholdMax: event.target.value })
                          }
                          placeholder="可空"
                          className="w-24 rounded-md border border-slate-200 px-2 py-1 text-xs text-slate-700"
                        />
                      </td>
                      <td className="px-2 py-2">
                        <label className="inline-flex items-center gap-1 text-slate-500">
                          <input
                            type="checkbox"
                            checked={draft.enabled}
                            onChange={(event) =>
                              updateRuleDraft(rule, { enabled: event.target.checked })
                            }
                          />
                          启用
                        </label>
                      </td>
                      <td className="px-2 py-2">
                        <input
                          type="text"
                          value={draft.sourceDoc}
                          onChange={(event) =>
                            updateRuleDraft(rule, { sourceDoc: event.target.value })
                          }
                          placeholder="来源文件"
                          className="w-32 rounded-md border border-slate-200 px-2 py-1 text-xs text-slate-700"
                        />
                      </td>
                      <td className="px-2 py-2">
                        <input
                          type="text"
                          value={draft.remark}
                          onChange={(event) =>
                            updateRuleDraft(rule, { remark: event.target.value })
                          }
                          placeholder="备注"
                          className="w-32 rounded-md border border-slate-200 px-2 py-1 text-xs text-slate-700"
                        />
                      </td>
                      <td className="px-2 py-2">
                        <button
                          type="button"
                          onClick={() => void saveRule(rule.rule_code)}
                          disabled={savingRule === rule.rule_code}
                          className="rounded-md bg-blue-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300"
                        >
                          {savingRule === rule.rule_code ? '保存中...' : '保存'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-slate-900">月度记录</h3>
          <span className="text-xs text-slate-400">点击“查看测点”查看测点明细</span>
        </div>
        {monthlyLoading ? (
          <p className="py-8 text-center text-sm text-slate-400">月度记录加载中...</p>
        ) : monthly.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-400">暂无月度记录，请导入 Excel 数据。</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs text-slate-500">
                <tr>
                  <th className="px-3 py-2">设备编号</th>
                  <th className="px-3 py-2">主系统</th>
                  <th className="px-3 py-2">设备名称</th>
                  <th className="px-3 py-2">记录月份</th>
                  <th className="px-3 py-2">记录日期</th>
                  <th className="px-3 py-2">除尘总压差</th>
                  <th className="px-3 py-2">备注</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {monthly.map((row) => {
                  const active = String(row.id) === selectedMonthlyId;
                  return (
                    <tr
                      key={String(row.id)}
                      className={`border-b border-slate-100 ${active ? 'bg-blue-50/60' : ''}`}
                    >
                      <td className="px-3 py-2 font-medium text-slate-700">{row.device_no ?? '—'}</td>
                      <td className="px-3 py-2 text-slate-500">{row.main_system_code ?? '—'}</td>
                      <td className="px-3 py-2 text-slate-700">{row.device_name ?? '—'}</td>
                      <td className="px-3 py-2 text-slate-600">{row.record_month}</td>
                      <td className="px-3 py-2 text-slate-500">{formatDate(row.record_date)}</td>
                      <td className="px-3 py-2 text-slate-500">{formatNumber(row.dust_total_pressure)}</td>
                      <td className="px-3 py-2 text-slate-500">{row.remark ?? '—'}</td>
                      <td className="px-3 py-2 text-right">
                        <button
                          type="button"
                          onClick={() => void selectMonthly(row)}
                          className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                        >
                          查看测点
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
        <h3 className="text-base font-semibold text-slate-900">测点明细</h3>
        {!selectedMonthly ? (
          <p className="py-8 text-center text-sm text-slate-400">请选择一条月度记录。</p>
        ) : measurementLoading ? (
          <p className="py-8 text-center text-sm text-slate-400">测点加载中...</p>
        ) : measurements.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-400">该月度记录暂无测点明细。</p>
        ) : (
          <div className="mt-3 grid gap-4 lg:grid-cols-2">
            {FAN_MEASURE_GROUPS.map((group) => {
              const rows = groupedMeasurements.get(group) ?? [];
              if (rows.length === 0) return null;
              return (
                <div key={group} className="rounded-xl border border-slate-200 p-3">
                  <h4 className="text-sm font-semibold text-slate-800">
                    {FAN_MEASURE_GROUP_LABELS[group]}
                  </h4>
                  <div className="mt-2 overflow-x-auto">
                    <table className="min-w-full text-left text-xs">
                      <thead className="border-b border-slate-200 text-slate-500">
                        <tr>
                          <th className="px-2 py-1.5">位置</th>
                          <th className="px-2 py-1.5">方向</th>
                          <th className="px-2 py-1.5">数值</th>
                          <th className="px-2 py-1.5">单位</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((measurement) => (
                          <tr key={String(measurement.id)} className="border-b border-slate-100 last:border-0">
                            <td className="px-2 py-1.5 text-slate-600">
                              {measurement.position
                                ? FAN_POSITION_LABELS[measurement.position]
                                : '—'}
                            </td>
                            <td className="px-2 py-1.5 text-slate-600">
                              {measurement.axis ? FAN_AXIS_LABELS[measurement.axis] : '—'}
                            </td>
                            <td className="px-2 py-1.5 font-medium text-slate-800">
                              {formatNumber(measurement.value)}
                            </td>
                            <td className="px-2 py-1.5 text-slate-500">{measurement.unit ?? '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900">按 record_month 趋势</h3>
            <p className="mt-1 text-sm text-slate-500">选择设备、测点组、位置和方向查看历史趋势。</p>
          </div>
          <button
            type="button"
            onClick={() => {
              void (async () => {
                await loadTrend();
              })();
            }}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-50"
          >
            查询趋势
          </button>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-sm text-slate-600">
            设备
            <select
              value={trendDeviceId}
              onChange={(event) => setTrendDeviceId(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
            >
              <option value="">请选择设备</option>
              {devices.map((device) => (
                <option key={String(device.id)} value={String(device.id)}>
                  {device.device_no} · {device.device_name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm text-slate-600">
            测点组
            <select
              value={trendGroup}
              onChange={(event) => {
                const group = event.target.value as FanMeasureGroup;
                setTrendGroup(group);
                if (group === 'motor_phase_temperature') {
                  setTrendPosition('U');
                  setTrendAxis('');
                } else {
                  setTrendPosition('load');
                  setTrendAxis('horizontal');
                }
              }}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
            >
              {FAN_MEASURE_GROUPS.map((group) => (
                <option key={group} value={group}>
                  {FAN_MEASURE_GROUP_LABELS[group]}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm text-slate-600">
            位置
            <select
              value={trendPosition}
              onChange={(event) => setTrendPosition(event.target.value as FanPosition | '')}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
            >
              <option value="">全部</option>
              {FAN_POSITIONS.map((position) => (
                <option key={position} value={position}>
                  {FAN_POSITION_LABELS[position]}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm text-slate-600">
            方向
            <select
              value={trendAxis}
              onChange={(event) => setTrendAxis(event.target.value as FanAxis | '')}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
            >
              <option value="">全部</option>
              {FAN_AXES.map((axis) => (
                <option key={axis} value={axis}>
                  {FAN_AXIS_LABELS[axis]}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="mt-4">
          {trendLoading ? (
            <p className="py-8 text-center text-sm text-slate-400">趋势加载中...</p>
          ) : (
            <TrendChart points={trend} />
          )}
        </div>
      </section>
    </div>
  );
}
