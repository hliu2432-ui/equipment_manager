'use client';

import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { createLedgerRows, type DeviceCategory } from '../lib/dbClient';
import { FIELD_LABELS } from '../lib/deviceSchema';
import { buildImportPreview, buildImportPreviewFromTable, type ImportPreview } from '../lib/importLedger';
import { parseWorkbookToTable } from '../lib/xlsxImport';

type ImportDialogProps = {
  deviceCategory?: DeviceCategory;
  onClose: () => void;
  onRefresh: () => void | Promise<void>;
};

const BATCH_SIZE = 100;

function errorTextOf(error: unknown): string {
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  return '导入失败，请稍后重试。';
}

export default function ImportDialog({
  deviceCategory,
  onClose,
  onRefresh,
}: ImportDialogProps) {
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [fileName, setFileName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [imported, setImported] = useState(0);
  const [done, setDone] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !importing) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [importing, onClose]);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setDone(false);
    setImported(0);

    try {
      const isExcel =
        /\.(xlsx|xls)$/i.test(file.name) ||
        file.type === 'application/vnd.ms-excel' ||
        file.type === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

      const nextPreview = isExcel
        ? buildImportPreviewFromTable(await parseWorkbookToTable(await file.arrayBuffer()))
        : buildImportPreview(await file.text());

      if (nextPreview.rows.length === 0) {
        setPreview(null);
        setError(
          nextPreview.dataLines === 0
            ? '文件里没有数据行，请确认第一行是表头。'
            : '没有可导入的有效行：请确认表头包含设备名称和设备编号。',
        );
        return;
      }
      setPreview(nextPreview);
      setFileName(file.name);
    } catch (err) {
      setError(errorTextOf(err));
    }
  };

  const handleInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    void handleFile(event.target.files?.[0]);
    event.target.value = '';
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    void handleFile(event.dataTransfer.files?.[0]);
  };

  const handleImport = async () => {
    if (!preview || importing) return;
    setImporting(true);
    setError(null);
    setImported(0);

    try {
      for (let index = 0; index < preview.rows.length; index += BATCH_SIZE) {
        const chunk = preview.rows.slice(index, index + BATCH_SIZE);
        await createLedgerRows(
          chunk.map((row) => ({
            ...row,
            device_category: deviceCategory ?? 'special',
          })),
        );
        setImported(Math.min(index + chunk.length, preview.rows.length));
      }
      await onRefresh();
      setDone(true);
    } catch (err) {
      setError(errorTextOf(err));
    } finally {
      setImporting(false);
    }
  };

  const mappedCount = preview ? preview.columns.filter((column) => column.field).length : 0;

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={importing ? undefined : onClose} aria-hidden="true" />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-title"
        className="relative flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div>
            <h2 id="import-title" className="text-lg font-semibold text-slate-900">
              批量导入设备
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">支持 Excel（.xlsx / .xls）与 CSV / TSV，Excel 读取第一个工作表</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={importing}
            aria-label="关闭"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 disabled:opacity-50"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.8}
              strokeLinecap="round"
              className="h-5 w-5"
              aria-hidden="true"
            >
              <path d="m6 6 12 12M18 6 6 18" />
            </svg>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-5">
          {done ? (
            <div className="flex flex-col items-center gap-3 py-10 text-center">
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="h-7 w-7"
                  aria-hidden="true"
                >
                  <path d="m5 12 4 4 10-10" />
                </svg>
              </span>
              <p className="text-base font-semibold text-slate-900">导入完成</p>
              <p className="text-sm text-slate-500">已成功写入 {imported} 条设备记录。</p>
            </div>
          ) : !preview ? (
            <div className="space-y-4">
              <div
                onDragOver={(event) => event.preventDefault()}
                onDrop={handleDrop}
                className="flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-slate-200 bg-slate-50/60 px-6 py-12 text-center"
              >
                <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-blue-600 shadow-sm">
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={1.8}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="h-6 w-6"
                    aria-hidden="true"
                  >
                    <path d="M12 16V4m0 0L7 9m5-5 5 5" />
                    <path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
                  </svg>
                </span>
                <div>
                  <p className="text-sm font-medium text-slate-700">把 Excel / CSV 文件拖到这里，或点击选择文件</p>
                  <p className="mt-1 text-xs text-slate-400">Excel 读取第一个工作表；第一行必须是表头，建议包含「设备名称」「设备编号」</p>
                </div>
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-blue-700"
                >
                  选择文件
                </button>
                <input
                  ref={inputRef}
                  type="file"
                  accept=".csv,.tsv,.txt,.xlsx,.xls,text/csv,text/tab-separated-values,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                  onChange={handleInputChange}
                  className="hidden"
                />
              </div>

              <p className="text-xs leading-5 text-slate-400">
                导入会调用 CloudBase 的 ledger 写入接口，请确认对应环境的数据权限。
                设备编号重复时该批次会失败并给出提示。
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">
                  可导入 {preview.rows.length} 条
                </span>
                <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
                  跳过 {preview.skipped.length} 行
                </span>
                <span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700">
                  识别 {mappedCount}/{preview.columns.length} 列
                </span>
                <span className="max-w-[240px] truncate text-xs text-slate-400" title={fileName}>
                  {fileName}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setPreview(null);
                    setFileName('');
                    setError(null);
                  }}
                  className="ml-auto text-xs font-medium text-blue-600 hover:text-blue-700"
                >
                  重新选择
                </button>
              </div>

              <div className="rounded-xl border border-slate-200">
                <div className="border-b border-slate-100 bg-slate-50/70 px-3 py-2 text-xs font-semibold text-slate-500">
                  表头映射
                </div>
                <div className="flex flex-wrap gap-2 p-3">
                  {preview.columns.map((column) => (
                    <span
                      key={`${column.header}-${column.field ?? 'x'}`}
                      className={`rounded-full px-2 py-1 text-xs ring-1 ring-inset ${
                        column.field
                          ? 'bg-white text-slate-600 ring-slate-200'
                          : 'bg-amber-50 text-amber-700 ring-amber-200'
                      }`}
                      title={column.header}
                    >
                      {column.header || '(空表头)'} → {column.field ? FIELD_LABELS[column.field] ?? column.field : '未识别'}
                    </span>
                  ))}
                </div>
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full min-w-[640px] text-left text-sm">
                  <thead className="bg-slate-50 text-xs text-slate-500">
                    <tr>
                      <th className="px-3 py-2 font-semibold">设备名称</th>
                      <th className="px-3 py-2 font-semibold">设备编号</th>
                      <th className="px-3 py-2 font-semibold">种类</th>
                      <th className="px-3 py-2 font-semibold">储气罐</th>
                      <th className="px-3 py-2 font-semibold">安全阀</th>
                      <th className="px-3 py-2 font-semibold">压力表</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {preview.rows.slice(0, 6).map((row, index) => (
                      <tr key={index}>
                        <td className="max-w-[200px] truncate px-3 py-2 text-slate-800">
                          {String(row.device_name ?? '—')}
                        </td>
                        <td className="px-3 py-2 font-mono text-xs text-slate-500">
                          {String(row.device_no ?? '—')}
                        </td>
                        <td className="px-3 py-2 text-xs text-slate-500">
                          {row.device_type === 'pressure' ? '简单压力容器' : '特种设备'}
                        </td>
                        <td className="px-3 py-2 text-xs tabular-nums text-slate-600">
                          {String(row.tank_date ?? '—')}
                        </td>
                        <td className="px-3 py-2 text-xs tabular-nums text-slate-600">
                          {String(row.safety_valve_date ?? '—')}
                        </td>
                        <td className="px-3 py-2 text-xs tabular-nums text-slate-600">
                          {String(row.pressure_gauge_date ?? '—')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {preview.rows.length > 6 ? (
                <p className="text-right text-xs text-slate-400">仅预览前 6 行，共 {preview.rows.length} 行</p>
              ) : null}

              {preview.skipped.length > 0 ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  <p className="font-medium">以下行已跳过：</p>
                  <ul className="mt-1 max-h-24 overflow-y-auto">
                    {preview.skipped.slice(0, 10).map((item) => (
                      <li key={item.line}>
                        第 {item.line} 行：{item.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {importing ? (
                <div className="rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-700">
                  正在写入 {imported}/{preview.rows.length} 条…
                </div>
              ) : null}
            </div>
          )}

          {error ? (
            <p className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs leading-5 text-red-600">
              {error}
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-200 px-5 py-4">
          {done ? (
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-blue-700"
            >
              完成
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={onClose}
                disabled={importing}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-50 disabled:opacity-60"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => void handleImport()}
                disabled={!preview || importing || preview.rows.length === 0}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {importing ? `导入中 ${imported}/${preview?.rows.length ?? 0}` : `确认导入${preview ? ` ${preview.rows.length} 条` : ''}`}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
