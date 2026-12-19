'use client';

import { useState } from 'react';
import DatabasePage from '@/app/database/page';
import ProjectsPage from '@/app/projects/page';

type MainTab = 'ledger' | 'operations' | 'projects' | 'spares';
type OperationsTab = 'special' | 'fan' | 'emission' | 'basic';

const MAIN_TABS: Array<{ key: MainTab; label: string }> = [
  { key: 'ledger', label: '设备台账' },
  { key: 'operations', label: '运行数据' },
  { key: 'projects', label: '检修项目' },
  { key: 'spares', label: '备件库存' },
];

const OPERATIONS_TABS: Array<{ key: OperationsTab; label: string }> = [
  { key: 'special', label: '特种设备' },
  { key: 'fan', label: '风机电机' },
  { key: 'emission', label: '排放检测' },
  { key: 'basic', label: '基础管理' },
];

function EmptyState({ text }: { text: string }) {
  return (
    <div className="flex min-h-[280px] flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-white px-6 py-12 text-center shadow-sm">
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
      <p className="mt-4 text-sm text-slate-400">{text}</p>
    </div>
  );
}

export default function OperationsPage() {
  const [tab, setTab] = useState<MainTab>('operations');
  const [operationsTab, setOperationsTab] = useState<OperationsTab>('special');

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <div className="mx-auto w-full max-w-7xl px-4 pt-8 sm:px-6 lg:px-8">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">
            设备运维
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            设备台账、运行数据、检修项目与备件库存统一入口。
          </p>
        </div>

        <div className="mt-5 flex w-fit max-w-full gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
          {MAIN_TABS.map((item) => {
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                aria-pressed={active}
                className={`whitespace-nowrap rounded-lg px-4 py-2 text-sm font-medium transition ${
                  active
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-slate-500 hover:bg-slate-50 hover:text-slate-800'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {tab === 'ledger' ? (
        <div className="mx-auto w-full max-w-7xl px-4 py-5 sm:px-6 lg:px-8">
          <EmptyState text="暂无设备台账数据" />
        </div>
      ) : null}

      {tab === 'operations' ? (
        <div className="mx-auto w-full max-w-7xl px-4 py-5 sm:px-6 lg:px-8">
          <div className="flex w-fit max-w-full gap-1 overflow-x-auto rounded-lg bg-slate-100 p-1">
            {OPERATIONS_TABS.map((item) => {
              const active = operationsTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setOperationsTab(item.key)}
                  aria-pressed={active}
                  className={`whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium transition ${
                    active
                      ? 'bg-white text-blue-600 shadow-sm'
                      : 'text-slate-500 hover:text-slate-700'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          <div className="mt-4">
            {operationsTab === 'special' ? (
              <div className="operations-ledger-embed">
                <DatabasePage />
                <style>{`
                  .operations-ledger-embed > div { min-height: 0; }
                  .operations-ledger-embed > div > header { display: none; }
                  .operations-ledger-embed > div > main > div > div:first-child { display: none; }
                `}</style>
              </div>
            ) : (
              <EmptyState text="暂无数据，待接入" />
            )}
          </div>
        </div>
      ) : null}

      {tab === 'projects' ? <ProjectsPage /> : null}

      {tab === 'spares' ? (
        <div className="mx-auto w-full max-w-7xl px-4 py-5 sm:px-6 lg:px-8">
          <EmptyState text="暂无备件库存数据" />
        </div>
      ) : null}
    </div>
  );
}
