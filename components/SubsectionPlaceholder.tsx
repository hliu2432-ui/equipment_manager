type SubsectionPlaceholderProps = {
  title: string;
  description: string;
  tableName: string;
};

const ACTION_BUTTONS = ['新增', '筛选', '导入', '导出'] as const;

export default function SubsectionPlaceholder({
  title,
  description,
  tableName,
}: SubsectionPlaceholderProps) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
      <div className="flex flex-col gap-4 border-b border-slate-100 pb-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold tracking-tight text-slate-900">{title}</h2>
            <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-700">
              待接入
            </span>
          </div>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-500">{description}</p>
          <p className="mt-2 text-xs text-slate-400">
            待接入专用表：
            <code className="ml-1 rounded bg-slate-100 px-1.5 py-0.5 text-slate-600">
              {tableName}
            </code>
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap gap-2">
          {ACTION_BUTTONS.map((label) => (
            <button
              key={label}
              type="button"
              disabled
              title="占位按钮，待后续接入"
              className="cursor-not-allowed rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm font-medium text-slate-400"
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4 flex min-h-[260px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/50 px-6 py-12 text-center">
        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-slate-100 text-slate-400">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.6}
            strokeLinecap="round"
            strokeLinejoin="round"
            className="h-7 w-7"
            aria-hidden="true"
          >
            <rect x="4" y="4" width="16" height="16" rx="2" />
            <path d="M4 9h16M9 4v16" />
          </svg>
        </span>
        <p className="mt-4 text-sm font-medium text-slate-500">暂无数据</p>
        <p className="mt-1 text-xs text-slate-400">
          专用表、接口和规则骨架已登记，等待后续接入完整业务。
        </p>
      </div>
    </section>
  );
}
