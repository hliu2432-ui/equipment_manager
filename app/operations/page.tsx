'use client';

import { useState } from 'react';
import DatabasePage from '@/app/database/page';
import ProjectsPage from '@/app/projects/page';
import FanMotorPanel from '@/components/FanMotorPanel';
import EmissionPanel from '@/components/EmissionPanel';
import BasicPanel from '@/components/BasicPanel';
import PowerPanel from '@/components/PowerPanel';
import PressurePanel from '@/components/PressurePanel';
import SparePartsPanel from '@/components/SparePartsPanel';
import SparePartHistoryPanel from '@/components/SparePartHistoryPanel';
import PurchasePlanPanel from '@/components/PurchasePlanPanel';
import DustCollectorPanel from '@/components/DustCollectorPanel';
import DustPipePanel from '@/components/DustPipePanel';
import SubsectionPlaceholder from '@/components/SubsectionPlaceholder';
import { getTableRegistryEntry } from '@/lib/tableRegistry';

type MainTab = 'ledger' | 'operations' | 'projects' | 'spares';

const MAIN_TABS: Array<{ key: MainTab; label: string }> = [
  { key: 'ledger', label: '设备台账' },
  { key: 'operations', label: '运行数据' },
  { key: 'projects', label: '检修项目' },
  { key: 'spares', label: '备件库存' },
];

const LEDGER_TABS = [
  { key: 'dust_collector', label: '除尘本体', table: 'ledger_dust_collector' },
  { key: 'dust_pipe', label: '除尘管道', table: 'ledger_dust_pipe' },
] as const;

const OPERATIONS_TABS = [
  { key: 'special', label: '特种设备', table: 'ledger' },
  { key: 'fan', label: '风机电机', table: 'run_fan_motor_device' },
  { key: 'emission', label: '排放检测', table: 'run_emission_monthly' },
  { key: 'basic', label: '基础管理', table: 'run_basic_check' },
  { key: 'power', label: '电量统计', table: 'run_power_monthly' },
  { key: 'pressure', label: '压差倾向', table: 'run_pressure_monthly' },
] as const;

const SPARES_TABS = [
  { key: 'overview', label: '库存总览', table: 'spare_parts' },
  { key: 'history', label: '备件履历', table: 'spare_part_history' },
  { key: 'purchase', label: '采购计划', table: 'purchase_plan' },
] as const;

type LedgerTabKey = (typeof LEDGER_TABS)[number]['key'];
type OperationsTabKey = (typeof OPERATIONS_TABS)[number]['key'];
type SparesTabKey = (typeof SPARES_TABS)[number]['key'];

function SubTabBar<T extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: ReadonlyArray<{ key: T; label: string }>;
  value: T;
  onChange: (key: T) => void;
}) {
  return (
    <div className="flex w-fit max-w-full gap-1 overflow-x-auto rounded-lg bg-slate-100 p-1">
      {tabs.map((item) => {
        const active = value === item.key;
        return (
          <button
            key={item.key}
            type="button"
            onClick={() => onChange(item.key)}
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
  );
}

function PlaceholderForTable({ table, fallbackTitle }: { table: string; fallbackTitle: string }) {
  const entry = getTableRegistryEntry(table);
  return (
    <SubsectionPlaceholder
      title={entry?.name ?? fallbackTitle}
      description={entry?.description ?? '待接入专用表和业务数据。'}
      tableName={table}
    />
  );
}

export default function OperationsPage() {
  const [tab, setTab] = useState<MainTab>('operations');
  const [ledgerTab, setLedgerTab] = useState<LedgerTabKey>('dust_collector');
  const [operationsTab, setOperationsTab] = useState<OperationsTabKey>('special');
  const [sparesTab, setSparesTab] = useState<SparesTabKey>('overview');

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
          <SubTabBar tabs={LEDGER_TABS} value={ledgerTab} onChange={setLedgerTab} />
          <div className="mt-4">
            {ledgerTab === 'dust_collector' ? (
              <DustCollectorPanel />
            ) : ledgerTab === 'dust_pipe' ? (
              <DustPipePanel />
            ) : (
              <PlaceholderForTable
                table={
                  LEDGER_TABS.find((item) => item.key === ledgerTab)?.table ??
                  'ledger_dust_collector'
                }
                fallbackTitle={
                  LEDGER_TABS.find((item) => item.key === ledgerTab)?.label ?? '除尘本体'
                }
              />
            )}
          </div>
        </div>
      ) : null}

      {tab === 'operations' ? (
        <div className="mx-auto w-full max-w-7xl px-4 py-5 sm:px-6 lg:px-8">
          <SubTabBar tabs={OPERATIONS_TABS} value={operationsTab} onChange={setOperationsTab} />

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
            ) : operationsTab === 'fan' ? (
              <FanMotorPanel />
            ) : operationsTab === 'emission' ? (
              <EmissionPanel />
            ) : operationsTab === 'basic' ? (
              <BasicPanel />
            ) : operationsTab === 'power' ? (
              <PowerPanel />
            ) : operationsTab === 'pressure' ? (
              <PressurePanel />
            ) : (
              <PlaceholderForTable
                table={
                  OPERATIONS_TABS.find((item) => item.key === operationsTab)?.table ??
                  'run_fan_motor_device'
                }
                fallbackTitle={
                  OPERATIONS_TABS.find((item) => item.key === operationsTab)?.label ?? '风机电机'
                }
              />
            )}
          </div>
        </div>
      ) : null}

      {tab === 'projects' ? <ProjectsPage /> : null}

      {tab === 'spares' ? (
        <div className="mx-auto w-full max-w-7xl px-4 py-5 sm:px-6 lg:px-8">
          <SubTabBar tabs={SPARES_TABS} value={sparesTab} onChange={setSparesTab} />
          <div className="mt-4">
            {sparesTab === 'overview' ? (
              <SparePartsPanel />
            ) : sparesTab === 'history' ? (
              <SparePartHistoryPanel />
            ) : (
              <PurchasePlanPanel />
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
