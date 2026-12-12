'use client';

import { useMemo, useRef, useState, type ChangeEvent } from 'react';

type CategoryKey = 'inspection' | 'safety' | 'operation' | 'emergency' | 'other';

type KnowledgeDoc = {
  id: string;
  name: string;
  content: string;
  createdAt: string;
};

const CATEGORIES: Array<{ key: CategoryKey; label: string; hint: string }> = [
  { key: 'inspection', label: '点检四大标准', hint: '点检标准、给油脂标准、维修技术标准、维修作业标准' },
  { key: 'safety', label: '安全事故分析', hint: '事故案例、原因分析与防范措施' },
  { key: 'operation', label: '设备操作规程', hint: '设备启停、运行与维护规程' },
  { key: 'emergency', label: '应急预案', hint: '异常处置与应急响应流程' },
  { key: 'other', label: '其他资料', hint: '培训材料、制度文件等' },
];

const INITIAL_DOCS: Record<CategoryKey, KnowledgeDoc[]> = {
  inspection: [
    {
      id: 'sample-inspection',
      name: '点检四大标准（示例）.md',
      createdAt: '示例文档',
      content: `# 点检四大标准

## 1. 点检标准
明确设备各部位的点检项目、点检方法、判定基准和点检周期。

## 2. 给油脂标准
明确润滑部位、油脂牌号、加注量和加注周期。

## 3. 维修技术标准
明确设备主要零部件的装配间隙、磨损极限和更换标准。

## 4. 维修作业标准
明确检修步骤、工时、工器具、备件和安全注意事项。

> 本页面当前为静态知识库框架，可上传 .txt / .md 文件替换示例内容。`,
    },
  ],
  safety: [
    {
      id: 'sample-safety',
      name: '安全事故分析（示例）.md',
      createdAt: '示例文档',
      content: `# 安全事故分析

## 案例背景
某除尘系统储气罐安全阀未按期校验，运行中发生异常泄压。

## 原因分析
1. 安全阀校验计划未纳入点检待办；
2. 到期提醒未闭环；
3. 现场巡检未记录安全阀铅封状态。

## 防范措施
- 将安全阀校验纳入月度点检计划；
- 到期前 30 天生成待办；
- 点检时确认铅封、铭牌和校验标签。`,
    },
  ],
  operation: [],
  emergency: [],
  other: [],
};

function todayLabel(): string {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60_000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}

export default function KnowledgePage() {
  const [activeCategory, setActiveCategory] = useState<CategoryKey>('inspection');
  const [docs, setDocs] = useState<Record<CategoryKey, KnowledgeDoc[]>>(INITIAL_DOCS);
  const [selectedId, setSelectedId] = useState<string | null>('sample-inspection');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const activeDocs = docs[activeCategory];
  const selectedDoc = useMemo(
    () => activeDocs.find((doc) => doc.id === selectedId) ?? activeDocs[0] ?? null,
    [activeDocs, selectedId],
  );

  const activeCategoryMeta = CATEGORIES.find((item) => item.key === activeCategory) ?? CATEGORIES[0];

  const switchCategory = (key: CategoryKey) => {
    setActiveCategory(key);
    setSelectedId(docs[key][0]?.id ?? null);
  };

  const handleUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const content = await file.text();
    const doc: KnowledgeDoc = {
      id: `${Date.now()}-${file.name}`,
      name: file.name,
      content,
      createdAt: todayLabel(),
    };

    setDocs((previous) => ({
      ...previous,
      [activeCategory]: [doc, ...previous[activeCategory]],
    }));
    setSelectedId(doc.id);
    event.target.value = '';
  };

  const handleNewText = () => {
    const doc: KnowledgeDoc = {
      id: `new-${Date.now()}`,
      name: '未命名文档.txt',
      content: '',
      createdAt: todayLabel(),
    };

    setDocs((previous) => ({
      ...previous,
      [activeCategory]: [doc, ...previous[activeCategory]],
    }));
    setSelectedId(doc.id);
  };

  const updateContent = (content: string) => {
    if (!selectedDoc) return;
    setDocs((previous) => ({
      ...previous,
      [activeCategory]: previous[activeCategory].map((doc) =>
        doc.id === selectedDoc.id ? { ...doc, content } : doc,
      ),
    }));
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <main className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">知识库</h1>
            <p className="mt-1 text-sm text-slate-500">沉淀点检标准、事故案例和作业文件。</p>
          </div>

          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,.md,.csv,text/plain,text/markdown"
              onChange={(event) => void handleUpload(event)}
              className="hidden"
            />
            <button
              type="button"
              onClick={handleNewText}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50"
            >
              新建文本
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="rounded-lg bg-blue-600 px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700"
            >
              上传文件
            </button>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-5 lg:grid-cols-[280px_minmax(0,1fr)]">
          <aside className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
            <p className="px-2 pb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
              分类
            </p>
            <ul className="space-y-1">
              {CATEGORIES.map((category) => {
                const active = category.key === activeCategory;
                const count = docs[category.key].length;

                return (
                  <li key={category.key}>
                    <button
                      type="button"
                      onClick={() => switchCategory(category.key)}
                      className={`w-full rounded-xl px-3 py-2.5 text-left transition ${
                        active
                          ? 'bg-blue-50 text-blue-700'
                          : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                      }`}
                    >
                      <span className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium">{category.label}</span>
                        <span
                          className={`rounded-full px-1.5 py-0.5 text-[11px] ${
                            active ? 'bg-blue-100 text-blue-600' : 'bg-slate-100 text-slate-400'
                          }`}
                        >
                          {count}
                        </span>
                      </span>
                      <span className="mt-0.5 block truncate text-[11px] text-slate-400">
                        {category.hint}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>

            <p className="mt-4 border-t border-slate-100 px-2 pt-3 text-[11px] leading-5 text-slate-400">
              当前文档仅保存在本次页面会话中，刷新后会恢复示例内容。
            </p>
          </aside>

          <section className="min-h-[520px] rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-blue-600">{activeCategoryMeta.label}</p>
                <h2 className="mt-0.5 truncate text-sm font-semibold text-slate-900">
                  {selectedDoc ? selectedDoc.name : '文档展示区'}
                </h2>
              </div>
              {selectedDoc ? (
                <span className="text-xs text-slate-400">{selectedDoc.createdAt}</span>
              ) : null}
            </div>

            {selectedDoc ? (
              <div className="grid grid-cols-1 xl:grid-cols-[220px_minmax(0,1fr)]">
                <div className="border-b border-slate-100 p-3 xl:border-b-0 xl:border-r">
                  <p className="px-1 pb-2 text-xs font-semibold text-slate-400">文档列表</p>
                  <ul className="space-y-1">
                    {activeDocs.map((doc) => {
                      const active = doc.id === selectedDoc.id;
                      return (
                        <li key={doc.id}>
                          <button
                            type="button"
                            onClick={() => setSelectedId(doc.id)}
                            className={`w-full truncate rounded-lg px-2.5 py-2 text-left text-xs transition ${
                              active
                                ? 'bg-slate-100 font-medium text-slate-900'
                                : 'text-slate-500 hover:bg-slate-50'
                            }`}
                          >
                            {doc.name}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>

                <div className="min-w-0 p-4 sm:p-5">
                  <textarea
                    value={selectedDoc.content}
                    onChange={(event) => updateContent(event.target.value)}
                    spellCheck={false}
                    placeholder="在这里粘贴或编辑文本内容…"
                    className="h-[430px] w-full resize-none rounded-xl border border-slate-200 bg-slate-50/60 p-4 font-mono text-sm leading-6 text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-blue-400 focus:bg-white focus:ring-4 focus:ring-blue-50"
                  />
                  <p className="mt-2 text-right text-[11px] text-slate-400">
                    支持 .txt / .md / .csv，直接编辑后仅保存在当前会话
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex min-h-[440px] flex-col items-center justify-center px-6 py-16 text-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-xl text-slate-400">
                  📚
                </span>
                <h3 className="mt-4 text-sm font-semibold text-slate-700">该分类暂无文档</h3>
                <p className="mt-1 text-xs text-slate-400">上传 .txt / .md 文件，或新建文本开始编辑。</p>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="mt-4 rounded-lg bg-blue-600 px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-blue-700"
                >
                  上传文件
                </button>
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
