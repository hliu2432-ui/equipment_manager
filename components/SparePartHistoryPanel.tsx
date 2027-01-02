'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { SparePartHistory } from '@/lib/sparePartsTypes';
import { SPARE_HISTORY_TYPE_LABELS } from '@/lib/sparePartsTypes';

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

export default function SparePartHistoryPanel() {
  const [history, setHistory] = useState<SparePartHistory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [installLocation, setInstallLocation] = useState('');
  const [partNo, setPartNo] = useState('');
  const [applied, setApplied] = useState({ installLocation: '', partNo: '' });

  const loadHistory = useCallback(async (filters: { installLocation: string; partNo: string }) => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (filters.installLocation.trim()) {
        params.set('install_location', filters.installLocation.trim());
      }
      if (filters.partNo.trim()) params.set('part_no', filters.partNo.trim());
      const response = await fetch(
        `/api/spare-part-history${params.toString() ? `?${params.toString()}` : ''}`,
        { cache: 'no-store' },
      );
      if (!response.ok) throw new Error(await readError(response));
      const data: unknown = await response.json();
      setHistory(Array.isArray(data) ? (data as SparePartHistory[]) : []);
      setError(null);
    } catch (err) {
      setHistory([]);
      setError(errorMessageOf(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void (async () => {
      await loadHistory(applied);
    })();
  }, [applied, loadHistory]);

  const apply = (event: FormEvent) => {
    event.preventDefault();
    setApplied({ installLocation, partNo });
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h3 className="text-base font-semibold text-slate-900">备件履历</h3>
          <p className="mt-1 text-sm text-slate-500">
            查看库存变动历史。履历导出请从“库存总览”按当前安装位置发起。
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadHistory(applied)}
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

      <form onSubmit={apply} className="mt-4 grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-3">
        <label className="text-sm text-slate-600">
          安装位置
          <input
            type="text"
            value={installLocation}
            onChange={(event) => setInstallLocation(event.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
          />
        </label>
        <label className="text-sm text-slate-600">
          备件编码
          <input
            type="text"
            value={partNo}
            onChange={(event) => setPartNo(event.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
          />
        </label>
        <div className="flex items-end gap-2">
          <button
            type="submit"
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            筛选
          </button>
          <button
            type="button"
            onClick={() => {
              setInstallLocation('');
              setPartNo('');
              setApplied({ installLocation: '', partNo: '' });
            }}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
          >
            清除
          </button>
        </div>
      </form>

      {loading ? (
        <p className="py-8 text-center text-sm text-slate-400">备件履历加载中...</p>
      ) : history.length === 0 ? (
        <p className="py-8 text-center text-sm text-slate-400">暂无备件履历。</p>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="min-w-[1650px] text-left text-sm">
            <thead className="border-b border-slate-200 text-xs text-slate-500">
              <tr>
                <th className="px-3 py-2">序号</th>
                <th className="px-3 py-2">履历ID</th>
                <th className="px-3 py-2">关联库存ID</th>
                <th className="px-3 py-2">货位编码</th>
                <th className="px-3 py-2">物料位置</th>
                <th className="px-3 py-2">物料编号</th>
                <th className="px-3 py-2">物料名称</th>
                <th className="px-3 py-2">规格型号</th>
                <th className="px-3 py-2">单位</th>
                <th className="px-3 py-2">变动类型</th>
                <th className="px-3 py-2">变动数量</th>
                <th className="px-3 py-2">安装位置</th>
                <th className="px-3 py-2">关联设备</th>
                <th className="px-3 py-2">领用人/操作人</th>
                <th className="px-3 py-2">变动日期</th>
                <th className="px-3 py-2">备注</th>
              </tr>
            </thead>
            <tbody>
              {history.map((row, index) => (
                <tr key={String(row.id)} className="border-b border-slate-100">
                  <td className="px-3 py-2 text-slate-400">{index + 1}</td>
                  <td className="px-3 py-2 text-slate-500">{row.id}</td>
                  <td className="px-3 py-2 text-slate-500">{row.spare_part_id ?? '—'}</td>
                  <td className="px-3 py-2 text-slate-500">{row.warehouse_code ?? '—'}</td>
                  <td className="px-3 py-2 text-slate-500">
                    {row.warehouse_location ?? '—'}
                  </td>
                  <td className="px-3 py-2 text-slate-500">{row.part_no || '—'}</td>
                  <td className="px-3 py-2 font-medium text-slate-700">
                    {row.part_name ?? '—'}
                  </td>
                  <td className="px-3 py-2 text-slate-500">{row.spec ?? '—'}</td>
                  <td className="px-3 py-2 text-slate-500">{row.unit ?? '—'}</td>
                  <td className="px-3 py-2 text-slate-500">
                    {row.change_type
                      ? (SPARE_HISTORY_TYPE_LABELS[row.change_type] ?? row.change_type)
                      : '—'}
                  </td>
                  <td className="px-3 py-2 text-slate-500">{formatQty(row.qty)}</td>
                  <td className="px-3 py-2 text-slate-500">
                    {row.install_location ?? '—'}
                  </td>
                  <td className="px-3 py-2 text-slate-500">{row.related_device ?? '—'}</td>
                  <td className="px-3 py-2 text-slate-500">{row.operator ?? '—'}</td>
                  <td className="px-3 py-2 text-slate-500">{row.change_date ?? '—'}</td>
                  <td className="px-3 py-2 text-slate-500">{row.remark ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
