'use client';

import Link from 'next/link';

export type ToastTone = 'success' | 'error' | 'info';

export type ToastMessage = {
  tone: ToastTone;
  message: string;
  actionHref?: string;
  actionLabel?: string;
};

const TONE_STYLE: Record<ToastTone, string> = {
  success: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  error: 'border-red-200 bg-red-50 text-red-800',
  info: 'border-blue-200 bg-blue-50 text-blue-800',
};

const TONE_ICON: Record<ToastTone, string> = {
  success: '✓',
  error: '!',
  info: 'i',
};

export default function Toast({
  toast,
  onClose,
}: {
  toast: ToastMessage;
  onClose: () => void;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed bottom-5 right-5 z-[70] flex max-w-[calc(100vw-2.5rem)] items-start gap-3 rounded-xl border px-4 py-3 shadow-lg ${TONE_STYLE[toast.tone]}`}
    >
      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/70 text-xs font-bold">
        {TONE_ICON[toast.tone]}
      </span>

      <div className="min-w-0">
        <p className="text-sm font-medium leading-5">{toast.message}</p>
        {toast.actionHref && toast.actionLabel ? (
          <Link
            href={toast.actionHref}
            onClick={onClose}
            className="mt-1 inline-flex text-xs font-semibold underline underline-offset-2"
          >
            {toast.actionLabel}
          </Link>
        ) : null}
      </div>

      <button
        type="button"
        onClick={onClose}
        aria-label="关闭提示"
        className="ml-1 shrink-0 rounded p-0.5 text-xs opacity-60 transition hover:opacity-100"
      >
        ✕
      </button>
    </div>
  );
}
