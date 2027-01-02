'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { PurchasePlan } from '@/lib/sparePartsTypes';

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
    const body = (await response.json()) as { error?: unknown };
    if (typeof body.error === 'string' && body.error) return body.error;
  } catch {
    // ignore
  }
  return `请求失败（${response.status}）`;
}

function formatQty(value: number | string | null | undefined): string {
  if (value === null || value === undefined) return '—';
  const number = Number(value);
  return Number.isFinite(number) ? number.toFixed(2).replace(/\.?0+$/, '') : '—';
}

export default function PurchasePlanPanel() {
  const [plans, setPlans] = useState<PurchasePlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [quarter, setQuarter] = useState('');
  const [appliedQuarter, setAppliedQuarter] = useState('');

  const loadPlans = useCallback(async (value: string) => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (value.trim()) params.set('quarter', value.trim());
      const response = await fetch(
        `/api/purchase-plan${params.toString() ? `?${params.toString()}` : ''}`,
        { cache: 'no-store' },
      );
      if (!response.ok) throw new Error(await readError(response));
      const data: unknown = await response.json();
      setPlans(Array.isArray(data) ? (data as PurchasePlan[]) : []);
      setError(null);
    } catch (err) {
      setPlans([]);
      setError(errorMessageOf(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void (async () => {
      await loadPlans(appliedQuarter);
    })();
  }, [appliedQuarter, loadPlans]);

  const apply = (event: FormEvent) => {
    event.preventDefault();
    setAppliedQuarter(quarter);
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h3 className="text-base font-semibold text-slate-900">采购计划</h3>
          <p className="mt-1 text-sm text-slate-500">
            查看历史生成结果。采购计划生成和导出请从“库存总览”发起。
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadPlans(appliedQuarter)}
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

      <form onSubmit={apply} className="mt-4 flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:flex-row sm:items-end">
        <label className="flex-1 text-sm text-slate-600">
          季度
          <input
            type="text"
            value={quarter}
            onChange={(event) => setQuarter(event.target.value)}
            placeholder="2026Q1"
            className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
          />
        </label>
        <button
          type="submit"
          className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
        >
          筛选
        </button>
        <button
          type="button"
          onClick={() => {
            setQuarter('');
            setAppliedQuarter('');
          }}
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
        >
          清除
        </button>
      </form>

      {loading ? (
        <p className="py-8 text-center text-sm text-slate-400">采购计划加载中...</p>
      ) : plans.length === 0 ? (
        <p className="py-8 text-center text-sm text-slate-400">暂无采购计划。</p>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="min-w-[1400px] text-left text-sm">
            <thead className="border-b border-slate-200 text-xs text-slate-500">
              <tr>
                <th className="px-3 py-2">序号</th>
                <th className="px-3 py-2">季度</th>
                <th className="px-3 py-2">货位编码</th>
                <th className="px-3 py-2">物料位置</th>
                <th className="px-3 py-2">物料编号</th>
                <th className="px-3 py-2">物料名称</th>
                <th className="px-3 py-2">规格型号</th>
                <th className="px-3 py-2">单位</th>
                <th className="px-3 py-2">安装位置</th>
                <th className="px-3 py-2">当前结存</th>
                <th className="px-3 py-2">安全库存</th>
                <th className="px-3 py-2">建议采购数</th>
                <th className="px-3 py-2">需求日期</th>
                <th className="px-3 py-2">状态</th>
                <th className="px-3 py-2">备注</th>
              </tr>
            </thead>
            <tbody>
              {plans.map((plan, index) => (
                <tr key={String(plan.id)} className="border-b border-slate-100">
                  <td className="px-3 py-2 text-slate-400">{index + 1}</td>
                  <td className="px-3 py-2 text-slate-500">{plan.quarter}</td>
                  <td className="px-3 py-2 text-slate-500">{plan.warehouse_code ?? '—'}</td>
                  <td className="px-3 py-2 text-slate-500">
                    {plan.warehouse_location ?? '—'}
                  </td>
                  <td className="px-3 py-2 text-slate-500">{plan.part_no || '—'}</td>
                  <td className="px-3 py-2 font-medium text-slate-700">
                    {plan.part_name ?? '—'}
                  </td>
                  <td className="px-3 py-2 text-slate-500">{plan.spec ?? '—'}</td>
                  <td className="px-3 py-2 text-slate-500">{plan.unit ?? '—'}</td>
                  <td className="px-3 py-2 text-slate-500">{plan.install_location ?? '—'}</td>
                  <td className="px-3 py-2 text-slate-500">{formatQty(plan.balance_qty)}</td>
                  <td className="px-3 py-2 text-slate-500">{formatQty(plan.safety_stock)}</td>
                  <td className="px-3 py-2 font-medium text-slate-700">
                    {formatQty(plan.suggest_qty)}
                  </td>
                  <td className="px-3 py-2 text-slate-500">{plan.required_date ?? '—'}</td>
                  <td className="px-3 py-2 text-slate-500">{plan.status ?? '—'}</td>
                  <td className="px-3 py-2 text-slate-500">{plan.remark ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
