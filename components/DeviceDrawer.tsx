'use client';

import { useEffect, useState, type ReactNode } from 'react';
import {
  createLedgerRows,
  deleteLedgerRow,
  updateLedgerRow,
  type DeviceCategory,
} from '../lib/dbClient';

/* ------------------------------ 类型 ------------------------------ */

export type DeviceRecord = {
  id?: string | number | null;
  device_no?: string | null;
  device_name?: string | null;
  device_category?: string | null;
  install_addr?: string | null;
  use_dept?: string | null;
  device_type?: string | null;
  device_variety?: string | null;
  tank_date?: string | null;
  safety_valve_date?: string | null;
  pressure_gauge_date?: string | null;
  equip_status?: string | null;
  inspector?: string | null;
  reg_code?: string | null;
  use_cert_no?: string | null;
  manufacture_date?: string | null;
  design_life?: string | null;
  commission_date?: string | null;
  tank_service_std?: string | null;
  valve_service_std?: string | null;
  gauge_service_std?: string | null;
  inlet_dn?: string | null;
  outlet_dn?: string | null;
  outlet_length?: string | null;
  frost_protection?: string | null;
  updated_at?: string | null;
  [key: string]: unknown;
};

export type DeviceDrawerProps = {
  device: DeviceRecord | null;
  deviceCategory?: DeviceCategory;
  mode?: 'create' | 'edit';
  onClose: () => void;
  onRefresh: () => void | Promise<void>;
};

type FieldType = 'text' | 'date' | 'select';

type FieldDef = {
  key: string;
  label: string;
  type?: FieldType;
  required?: boolean;
  full?: boolean;
  options?: string[];
  placeholder?: string;
};

/* ----------------------------- 字段配置 ----------------------------- */

const BASE_FIELDS: FieldDef[] = [
  { key: 'device_name', label: '设备名称', required: true, placeholder: '如：1#储气罐' },
  { key: 'device_no', label: '设备编号', required: true, placeholder: '如：630183M11' },
  { key: 'reg_code', label: '设备注册代码' },
  { key: 'use_cert_no', label: '使用证编号' },
  { key: 'manufacture_date', label: '制造日期', type: 'date' },
  { key: 'design_life', label: '设计使用年限' },
  { key: 'commission_date', label: '投入使用日期', type: 'date' },
  { key: 'device_variety', label: '设备品种' },
  { key: 'install_addr', label: '设备安装地址', full: true },
  { key: 'use_dept', label: '设备使用部门' },
  { key: 'inspector', label: '责任点检' },
  { key: 'equip_status', label: '设备状态', type: 'select', options: ['在用', '停用'] },
];

const COMMON_SECTIONS: Array<{ id: string; title: string; fields: FieldDef[] }> = [
  {
    id: 'tank',
    title: '储气罐检验信息',
    fields: [
      { key: 'tank_service_std', label: '检修标准' },
      { key: 'tank_date', label: '下次检验日期', type: 'date' },
    ],
  },
  {
    id: 'valve',
    title: '安全阀检验信息',
    fields: [
      { key: 'valve_service_std', label: '检修标准' },
      { key: 'safety_valve_date', label: '下次检验日期', type: 'date' },
    ],
  },
  {
    id: 'gauge',
    title: '压力表检验信息',
    fields: [
      { key: 'gauge_service_std', label: '检修标准' },
      { key: 'pressure_gauge_date', label: '下次检验日期', type: 'date' },
    ],
  },
  {
    id: 'pipe',
    title: '储气罐管路信息',
    fields: [
      { key: 'inlet_dn', label: '入口管径' },
      { key: 'outlet_dn', label: '出口管径' },
      { key: 'outlet_length', label: '出口长度' },
      { key: 'frost_protection', label: '防冻保温' },
    ],
  },
];

const ALL_FIELDS = [...BASE_FIELDS, ...COMMON_SECTIONS.flatMap((section) => section.fields)];

/* ----------------------------- 数据转换 ----------------------------- */

function toText(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value);
}

function toDateInput(value: unknown): string {
  const text = toText(value);
  const match = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(text);
  if (!match) return '';
  return `${match[1]}-${String(match[2]).padStart(2, '0')}-${String(match[3]).padStart(2, '0')}`;
}

function normalizeType(value: unknown): 'special' | 'pressure' {
  const text = toText(value).toLowerCase();
  return text.includes('pressure') || text.includes('压力容器') || text.includes('简单压力')
    ? 'pressure'
    : 'special';
}

function normalizeStatus(value: unknown): '在用' | '停用' {
  const text = toText(value).trim();
  return text === '停用' || text.toLowerCase() === 'disabled' ? '停用' : '在用';
}

function buildForm(device: DeviceRecord | null): Record<string, string> {
  const form: Record<string, string> = {};
  for (const field of ALL_FIELDS) {
    const raw = device ? device[field.key] : undefined;
    form[field.key] = field.type === 'date' ? toDateInput(raw) : toText(raw);
  }
  form.device_type = normalizeType(device?.device_type);
  form.equip_status = normalizeStatus(device?.equip_status);
  return form;
}

function getErrorMessage(error: unknown): string {
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  return '保存失败，请稍后重试。';
}

/* ------------------------------ 子组件 ------------------------------ */

function Field({
  field,
  value,
  error,
  onChange,
}: {
  field: FieldDef;
  value: string;
  error?: string;
  onChange: (key: string, value: string) => void;
}) {
  const id = `device-field-${field.key}`;
  const borderClass = error
    ? 'border-red-300 focus:border-red-400 focus:ring-red-100'
    : 'border-slate-200 focus:border-blue-500 focus:ring-blue-100';
  const controlClass = `w-full rounded-lg border bg-white px-3 py-2 text-sm text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:ring-4 ${borderClass}`;

  return (
    <div className={field.full ? 'sm:col-span-2' : ''}>
      <label htmlFor={id} className="mb-1.5 block text-xs font-semibold text-slate-600">
        {field.label}
        {field.required ? <span className="ml-0.5 text-red-500">*</span> : null}
      </label>

      {field.type === 'select' ? (
        <select
          id={id}
          value={value}
          onChange={(event) => onChange(field.key, event.target.value)}
          className={controlClass}
        >
          {(field.options ?? []).map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      ) : (
        <input
          id={id}
          type={field.type === 'date' ? 'date' : 'text'}
          value={value}
          placeholder={field.placeholder}
          onChange={(event) => onChange(field.key, event.target.value)}
          className={controlClass}
        />
      )}

      {error ? <p className="mt-1 text-xs text-red-500">{error}</p> : null}
    </div>
  );
}

function Section({
  index,
  title,
  children,
}: {
  index: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="flex items-center gap-2 border-b border-slate-100 bg-slate-50 px-4 py-2.5">
        <span className="flex h-5 w-5 items-center justify-center rounded bg-blue-100 text-[11px] font-bold text-blue-700">
          {index}
        </span>
        <h3 className="text-sm font-semibold text-slate-800">{title}</h3>
      </div>
      <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2">{children}</div>
    </section>
  );
}

/* ------------------------------ 抽屉主体 ------------------------------ */

function DeviceDrawerPanel({
  device,
  deviceCategory,
  mode,
  onClose,
  onRefresh,
}: {
  device: DeviceRecord | null;
  deviceCategory?: DeviceCategory;
  mode: 'create' | 'edit';
  onClose: () => void;
  onRefresh: () => void | Promise<void>;
}) {
  const isCreate = mode === 'create';
  const [form, setForm] = useState<Record<string, string>>(() => buildForm(device));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const isPressure = form.device_type === 'pressure';

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const updateField = (key: string, value: string) => {
    setForm((previous) => ({ ...previous, [key]: value }));
    setErrors((previous) => (previous[key] ? { ...previous, [key]: '' } : previous));
  };

  const handleSave = async () => {
    const nextErrors: Record<string, string> = {};
    for (const field of BASE_FIELDS) {
      if (field.required && !(form[field.key] ?? '').trim()) {
        nextErrors[field.key] = `请填写${field.label}`;
      }
    }
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    if (!isCreate && !device?.id) {
      setSaveError('缺少记录主键 id，无法更新。');
      return;
    }

    setSaving(true);
    setSaveError(null);

    try {
      const payload: Record<string, unknown> = {};

      for (const field of ALL_FIELDS) {
        const raw = (form[field.key] ?? '').trim();
        payload[field.key] = field.type === 'date' ? raw || null : raw || null;
      }

      payload.device_type = isPressure ? 'pressure' : 'special';
      payload.device_category =
        (device?.device_category as string | undefined) ?? deviceCategory ?? 'special';
      payload.updated_at = new Date().toISOString();

      if (isCreate) {
        payload.category = 'special';
        payload.factory = form.use_dept || null;
        await createLedgerRows(payload);
      } else {
        if (!device?.id) {
          setSaveError('缺少记录 id，无法更新。');
          return;
        }
        await updateLedgerRow(device.id, payload);
      }

      try {
        await onRefresh();
      } catch {
        // 刷新失败不影响已保存结果
      }
      onClose();
    } catch (error) {
      setSaveError(getErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!device?.id || isCreate) return;

    setDeleting(true);
    setSaveError(null);

    try {
      await deleteLedgerRow(device.id);

      try {
        await onRefresh();
      } catch {
        // 删除已成功，刷新失败不影响结果
      }
      onClose();
    } catch (error) {
      setSaveError(getErrorMessage(error));
    } finally {
      setDeleting(false);
    }
  };

  const deviceName = isCreate ? '新增设备' : form.device_name || '设备详情';
  const deviceNo = isCreate ? '填写基础信息后保存到 ledger 表' : form.device_no || '—';

  return (
    <div className="fixed inset-0 z-50">
      <style>{`
        @keyframes device-drawer-in { from { transform: translateX(100%); } to { transform: translateX(0); } }
        @keyframes device-drawer-fade { from { opacity: 0; } to { opacity: 1; } }
      `}</style>

      <div
        className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm"
        style={{ animation: 'device-drawer-fade 200ms ease-out' }}
        onClick={onClose}
        aria-hidden="true"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="device-drawer-title"
        className="absolute right-0 top-0 flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl"
        style={{ animation: 'device-drawer-in 260ms cubic-bezier(0.16, 1, 0.3, 1)' }}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-5 sm:px-6">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-600">设备档案</p>
            <h2 id="device-drawer-title" className="mt-1 truncate text-lg font-semibold text-slate-900">
              {deviceName}
            </h2>
            <p className="mt-0.5 truncate font-mono text-xs text-slate-400">{deviceNo}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭抽屉"
            className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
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

        <div className="flex-1 overflow-y-auto bg-slate-50/60 px-5 py-5 sm:px-6">
          <div className="space-y-4">
            <Section index="1" title={isPressure ? '简单压力容器基础信息' : '特种设备基础信息'}>
              <div className="sm:col-span-2">
                <span className="mb-1.5 block text-xs font-semibold text-slate-600">设备种类</span>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { value: 'special', label: '特种设备' },
                    { value: 'pressure', label: '简单压力容器' },
                  ].map((item) => {
                    const active = form.device_type === item.value;
                    return (
                      <button
                        key={item.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => updateField('device_type', item.value)}
                        className={`rounded-xl border px-3 py-2.5 text-left text-sm font-medium transition ${
                          active
                            ? 'border-blue-500 bg-blue-50 text-blue-700 ring-1 ring-blue-200'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-1.5 text-[11px] text-slate-400">
                  当前表结构中两种设备共用同一组基础字段，切换只影响保存的 device_type。
                </p>
              </div>

              {BASE_FIELDS.map((field) => (
                <Field
                  key={field.key}
                  field={field}
                  value={form[field.key] ?? ''}
                  error={errors[field.key]}
                  onChange={updateField}
                />
              ))}
            </Section>

            {COMMON_SECTIONS.map((section, sectionIndex) => (
              <Section key={section.id} index={String(sectionIndex + 2)} title={section.title}>
                {section.fields.map((field) => (
                  <Field
                    key={field.key}
                    field={field}
                    value={form[field.key] ?? ''}
                    error={errors[field.key]}
                    onChange={updateField}
                  />
                ))}
              </Section>
            ))}
          </div>
        </div>

        <div className="border-t border-slate-200 bg-white px-5 py-4 sm:px-6">
          <div className="flex flex-wrap items-center gap-3">
            {!isCreate ? (
              confirmDelete ? (
                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium text-red-600">确认删除该设备？</span>
                  <button
                    type="button"
                    onClick={() => void handleDelete()}
                    disabled={deleting}
                    className="rounded-md bg-red-600 px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {deleting ? '删除中…' : '确认删除'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    disabled={deleting}
                    className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-500 transition hover:bg-slate-50 disabled:opacity-60"
                  >
                    取消
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  disabled={saving}
                  className="text-xs font-medium text-red-600 transition hover:text-red-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  删除设备
                </button>
              )
            ) : null}

            <p className="mr-auto min-w-0 flex-1 truncate text-xs text-red-600">{saveError ?? ''}</p>
            <button
              type="button"
              onClick={onClose}
              disabled={saving || deleting}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
            >
              取消
            </button>
            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={saving || deleting}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-70"
            >
              {saving ? (
                <>
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2}
                    className="h-4 w-4 animate-spin"
                    aria-hidden="true"
                  >
                    <path d="M12 3a9 9 0 1 1-6.4 2.6" />
                  </svg>
                  {isCreate ? '创建中…' : '保存中…'}
                </>
              ) : isCreate ? (
                '创建设备'
              ) : (
                '保存修改'
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------ 对外组件 ------------------------------ */

export default function DeviceDrawer({
  device,
  deviceCategory,
  mode = 'edit',
  onClose,
  onRefresh,
}: DeviceDrawerProps) {
  if (mode === 'edit' && !device) return null;
  return (
    <DeviceDrawerPanel
      key={mode === 'create' ? 'create' : String(device?.id ?? 'device')}
      device={device}
      deviceCategory={deviceCategory}
      mode={mode}
      onClose={onClose}
      onRefresh={onRefresh}
    />
  );
}
