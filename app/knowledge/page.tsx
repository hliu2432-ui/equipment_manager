'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

type KnowledgeDocSummary = {
  source: string;
  chunks: number;
  created_at: string | null;
  category: string | null;
};

type KnowledgeChunk = {
  id?: string | number;
  source?: string;
  chunk_index?: string | number;
  content?: string;
  category?: string | null;
  created_at?: string | null;
};

type KnowledgeDocument = {
  source: string;
  category: string | null;
  chunks: KnowledgeChunk[];
};

const FIXED_CATEGORIES = [
  '点检四大标准',
  '安全事故分析',
  '设备操作规程',
  '应急预案',
  '其他资料',
];

const DEFAULT_CATEGORY = '其他资料';

function formatTime(value: string | null | undefined): string {
  if (!value) return '时间未知';
  return value.slice(0, 16).replace('T', ' ');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function assertEcsSuccess(payload: unknown, fallbackMessage: string): void {
  if (isRecord(payload) && payload.ok === false) {
    const message =
      typeof payload.error === 'string' && payload.error
        ? payload.error
        : fallbackMessage;
    throw new Error(message);
  }
}

async function readJsonLoose(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return {};
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return {};
  }
}

function extractArray(payload: unknown): unknown[] {
  if (Array.isArray(payload)) return payload;
  if (!isRecord(payload)) return [];

  for (const key of ['documents', 'docs', 'items', 'results', 'data']) {
    const value = payload[key];
    if (Array.isArray(value)) return value;
  }

  for (const key of ['data', 'result', 'payload']) {
    const value = payload[key];
    if (isRecord(value)) {
      const nested = extractArray(value);
      if (nested.length > 0) return nested;
    }
  }

  return [];
}

function normalizeDocSummaries(
  payload: unknown,
  fallbackCategory: string,
): KnowledgeDocSummary[] {
  const rows = extractArray(payload);
  const map = new Map<string, KnowledgeDocSummary>();

  for (const raw of rows) {
    if (!isRecord(raw)) continue;
    const source = typeof raw.source === 'string' ? raw.source.trim() : '';
    if (!source) continue;

    const hasSummary =
      'chunks' in raw ||
      'chunk_count' in raw ||
      'fragment_count' in raw ||
      'count' in raw;
    const chunksValue = hasSummary
      ? raw.chunks ?? raw.chunk_count ?? raw.fragment_count ?? raw.count
      : 1;
    const chunks = Number(chunksValue);
    const createdAtValue = raw.created_at ?? raw.createdAt ?? raw.updated_at;
    const createdAt =
      typeof createdAtValue === 'string' && createdAtValue ? createdAtValue : null;
    const categoryValue = raw.category;
    const category =
      typeof categoryValue === 'string' && categoryValue.trim()
        ? categoryValue.trim()
        : fallbackCategory;

    const current = map.get(source);
    if (!current) {
      map.set(source, {
        source,
        chunks: Number.isFinite(chunks) && chunks > 0 ? chunks : 1,
        created_at: createdAt,
        category,
      });
    } else {
      if (!hasSummary) current.chunks += 1;
      if (
        createdAt &&
        (!current.created_at || createdAt.localeCompare(current.created_at) < 0)
      ) {
        current.created_at = createdAt;
      }
    }
  }

  return [...map.values()].sort((a, b) => {
    const byTime = (b.created_at ?? '').localeCompare(a.created_at ?? '');
    return byTime !== 0 ? byTime : a.source.localeCompare(b.source, 'zh-CN');
  });
}

function normalizeDocument(
  payload: unknown,
  fallbackSource: string,
  fallbackCategory: string,
): KnowledgeDocument {
  const record = isRecord(payload) ? payload : {};
  const envelope = isRecord(record.data)
    ? record.data
    : isRecord(record.result)
      ? record.result
      : isRecord(record.document)
        ? record.document
        : record;
  let chunks: unknown[] = [];

  if (Array.isArray(payload)) {
    chunks = payload;
  } else if (Array.isArray(envelope.chunks)) {
    chunks = envelope.chunks;
  } else if (Array.isArray(envelope.fragments)) {
    chunks = envelope.fragments;
  } else if (Array.isArray(envelope.data)) {
    chunks = envelope.data;
  } else if (Array.isArray(envelope.results)) {
    chunks = envelope.results;
  } else if (Array.isArray(envelope.doc)) {
    chunks = envelope.doc;
  } else if (typeof envelope.content === 'string') {
    chunks = [envelope];
  }

  const normalizedChunks = chunks.filter(isRecord) as KnowledgeChunk[];
  const first = normalizedChunks[0] ?? envelope;
  const source =
    typeof envelope.source === 'string' && envelope.source.trim()
      ? envelope.source.trim()
      : typeof record.source === 'string' && record.source.trim()
        ? record.source.trim()
        : typeof first.source === 'string' && first.source.trim()
          ? first.source.trim()
          : fallbackSource;
  const categoryValue = envelope.category ?? record.category ?? first.category;
  const category =
    typeof categoryValue === 'string' && categoryValue.trim()
      ? categoryValue.trim()
      : fallbackCategory;

  return {
    source,
    category,
    chunks: normalizedChunks,
  };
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

export default function KnowledgePage() {
  const [categories, setCategories] = useState<string[]>([...FIXED_CATEGORIES]);
  const [activeCategory, setActiveCategory] = useState(DEFAULT_CATEGORY);

  const [docs, setDocs] = useState<KnowledgeDocSummary[]>([]);
  const [docsLoading, setDocsLoading] = useState(true);
  const [selectedSource, setSelectedSource] = useState<string | null>(null);
  const [document, setDocument] = useState<KnowledgeDocument | null>(null);
  const [docLoading, setDocLoading] = useState(false);
  const [moveTarget, setMoveTarget] = useState('');
  const [workspaceMessage, setWorkspaceMessage] = useState<string | null>(null);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);

  const [newCategoryOpen, setNewCategoryOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [categoryError, setCategoryError] = useState<string | null>(null);

  const [ingestSource, setIngestSource] = useState('');
  const [ingestText, setIngestText] = useState('');
  const [ingestCategory, setIngestCategory] = useState(DEFAULT_CATEGORY);
  const [ingesting, setIngesting] = useState(false);
  const [ingestMessage, setIngestMessage] = useState<string | null>(null);
  const [ingestError, setIngestError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadDocs = useCallback(async () => {
    setDocsLoading(true);
    try {
      const response = await fetch(
        `/api/knowledge/list?category=${encodeURIComponent(activeCategory)}`,
        { cache: 'no-store' },
      );
      if (!response.ok) throw new Error(await readError(response));
      const payload = (await response.json()) as unknown;
      assertEcsSuccess(payload, '文档列表加载失败');
      setDocs(normalizeDocSummaries(payload, activeCategory));
      setWorkspaceError(null);
    } catch (error) {
      setDocs([]);
      setWorkspaceError(error instanceof Error ? error.message : '文档列表加载失败');
    } finally {
      setDocsLoading(false);
    }
  }, [activeCategory]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadDocs();
  }, [loadDocs]);

  const selectCategory = (category: string) => {
    if (category === activeCategory) return;
    setActiveCategory(category);
    setSelectedSource(null);
    setDocument(null);
    setMoveTarget('');
    setWorkspaceMessage(null);
    setWorkspaceError(null);
  };

  const selectDocument = async (source: string) => {
    setSelectedSource(source);
    setDocument(null);
    setDocLoading(true);
    setWorkspaceError(null);
    setWorkspaceMessage(null);

    try {
      const response = await fetch(
        `/api/knowledge/doc?source=${encodeURIComponent(source)}`,
        { cache: 'no-store' },
      );
      if (!response.ok) throw new Error(await readError(response));

      const payload = (await response.json()) as unknown;
      assertEcsSuccess(payload, '文档内容加载失败');
      const data = normalizeDocument(payload, source, activeCategory);
      setDocument(data);
      const target = categories.find((category) => category !== data.category);
      setMoveTarget(target ?? '');
    } catch (error) {
      setWorkspaceError(error instanceof Error ? error.message : '文档内容加载失败');
    } finally {
      setDocLoading(false);
    }
  };

  const handleAddCategory = () => {
    const name = newCategoryName.trim();
    if (!name) {
      setCategoryError('请输入分类名称');
      return;
    }
    if (categories.includes(name)) {
      setCategoryError('分类已存在');
      return;
    }

    setCategories((previous) => [...previous, name]);
    setNewCategoryOpen(false);
    setNewCategoryName('');
    setCategoryError(null);
    setIngestCategory(name);
    selectCategory(name);
  };

  const handleMove = async () => {
    if (!document || !moveTarget) return;

    setWorkspaceError(null);
    setWorkspaceMessage(null);

    try {
      const response = await fetch('/api/knowledge/move', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          source: document.source,
          category: moveTarget,
        }),
      });
      if (!response.ok) throw new Error(await readError(response));

      const result = await readJsonLoose(response);
      assertEcsSuccess(result, '移动文档失败');
      const movedCategory =
        isRecord(result) && typeof result.category === 'string' && result.category
          ? result.category
          : moveTarget;

      setWorkspaceMessage(`已移动到「${movedCategory}」`);
      setSelectedSource(null);
      setDocument(null);
      await loadDocs();
    } catch (error) {
      setWorkspaceError(error instanceof Error ? error.message : '移动文档失败');
    }
  };

  const handleDelete = async () => {
    if (!document) return;
    if (!window.confirm(`确定删除文档「${document.source}」吗？`)) return;

    setWorkspaceError(null);
    setWorkspaceMessage(null);

    try {
      const response = await fetch(
        `/api/knowledge/delete?source=${encodeURIComponent(document.source)}`,
        { method: 'DELETE' },
      );
      if (!response.ok) throw new Error(await readError(response));

      const result = await readJsonLoose(response);
      assertEcsSuccess(result, '删除文档失败');
      setWorkspaceMessage('文档已删除');
      setSelectedSource(null);
      setDocument(null);
      await loadDocs();
    } catch (error) {
      setWorkspaceError(error instanceof Error ? error.message : '删除文档失败');
    }
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;

    setIngestError(null);
    setIngestMessage(null);
    try {
      const content = await file.text();
      setIngestText(content);
      if (!ingestSource.trim()) setIngestSource(file.name);
      setIngestMessage(`已读取文件：${file.name}，确认分类后点击“入库”。`);
    } catch (error) {
      setIngestError(error instanceof Error ? error.message : '文件读取失败');
    }
  };

  const handleIngest = async () => {
    if (ingesting) return;

    const source = ingestSource.trim();
    const text = ingestText.trim();
    if (!source) {
      setIngestError('请填写来源名称，例如文件名。');
      return;
    }
    if (!text) {
      setIngestError('请粘贴或上传知识文本。');
      return;
    }

    setIngesting(true);
    setIngestError(null);
    setIngestMessage(null);

    try {
      const response = await fetch('/api/knowledge/ingest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          source,
          text,
          category: ingestCategory,
        }),
      });
      if (!response.ok) throw new Error(await readError(response));

      const result = await readJsonLoose(response);
      assertEcsSuccess(result, '知识入库失败');
      const resultRecord = isRecord(result) ? result : {};
      const chunksValue = resultRecord.chunks ?? resultRecord.chunk_count;
      const chunksCount =
        typeof chunksValue === 'number' && Number.isFinite(chunksValue)
          ? `：${chunksValue} 个片段`
          : '';
      const category =
        typeof resultRecord.category === 'string' && resultRecord.category.trim()
          ? resultRecord.category.trim()
          : ingestCategory;

      setIngestMessage(`入库成功${chunksCount}，分类「${category}」`);
      setIngestText('');
      setIngestSource('');

      if (activeCategory === ingestCategory) {
        await loadDocs();
      } else {
        selectCategory(ingestCategory);
      }
    } catch (error) {
      setIngestError(error instanceof Error ? error.message : '知识入库失败');
    } finally {
      setIngesting(false);
    }
  };

  const moveOptions = document
    ? categories.filter((category) => category !== document.category)
    : [];

  return (
    <div className="min-h-screen bg-slate-50">
      <main className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">
              知识库
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              以笔记本方式管理知识文档，问答请使用「点检助手」。
            </p>
          </div>
        </div>

        <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-800">文档入库</h2>
              <p className="mt-1 text-xs text-slate-400">
                上传或粘贴文本，按空行分段，每块最多 1000 字；同时写入 CloudBase 与 ECS。
              </p>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,.md,.csv,text/plain,text/markdown,text/csv"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                void handleFile(file);
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm transition hover:bg-slate-50"
            >
              上传 .txt / .md / .csv
            </button>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label htmlFor="knowledge-source" className="mb-1.5 block text-xs font-semibold text-slate-600">
                来源名称
              </label>
              <input
                id="knowledge-source"
                value={ingestSource}
                onChange={(event) => setIngestSource(event.target.value)}
                placeholder="例如：特种设备点检标准.md"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
              />
            </div>
            <div>
              <label htmlFor="knowledge-category" className="mb-1.5 block text-xs font-semibold text-slate-600">
                归属分类
              </label>
              <select
                id="knowledge-category"
                value={ingestCategory}
                onChange={(event) => setIngestCategory(event.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 shadow-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
              >
                {categories.map((category) => (
                  <option key={category} value={category}>
                    {category}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="mt-4">
            <label htmlFor="knowledge-text" className="mb-1.5 block text-xs font-semibold text-slate-600">
              知识文本
            </label>
            <textarea
              id="knowledge-text"
              value={ingestText}
              onChange={(event) => setIngestText(event.target.value)}
              rows={6}
              placeholder="在此粘贴知识内容，或先上传文本文件。"
              className="w-full resize-y rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm leading-6 text-slate-800 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
            />
          </div>

          {ingestError ? (
            <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {ingestError}
            </p>
          ) : null}
          {ingestMessage ? (
            <p className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
              {ingestMessage}
            </p>
          ) : null}

          <div className="mt-4 flex justify-end">
            <button
              type="button"
              onClick={() => void handleIngest()}
              disabled={ingesting || !ingestSource.trim() || !ingestText.trim()}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {ingesting ? '入库中…' : '入库'}
            </button>
          </div>
        </section>

        {workspaceError ? (
          <p className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {workspaceError}
          </p>
        ) : null}
        {workspaceMessage ? (
          <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            {workspaceMessage}
          </p>
        ) : null}

        <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-[220px_minmax(0,1fr)_minmax(0,1.25fr)]">
          <aside className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-800">分类</h2>
              <button
                type="button"
                onClick={() => {
                  setNewCategoryOpen(true);
                  setNewCategoryName('');
                  setCategoryError(null);
                }}
                className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 transition hover:bg-blue-100"
              >
                + 新建分类
              </button>
            </div>

            {newCategoryOpen ? (
              <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <input
                  value={newCategoryName}
                  onChange={(event) => setNewCategoryName(event.target.value)}
                  placeholder="分类名称"
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-800 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                />
                {categoryError ? (
                  <p className="mt-1.5 text-xs text-red-600">{categoryError}</p>
                ) : null}
                <div className="mt-2 flex gap-2">
                  <button
                    type="button"
                    onClick={handleAddCategory}
                    className="rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    确定
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNewCategoryOpen(false);
                      setNewCategoryName('');
                      setCategoryError(null);
                    }}
                    className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-50"
                  >
                    取消
                  </button>
                </div>
              </div>
            ) : null}

            <ul className="mt-3 space-y-1">
              {categories.map((category) => {
                const active = category === activeCategory;
                return (
                  <li key={category}>
                    <button
                      type="button"
                      onClick={() => selectCategory(category)}
                      className={`w-full rounded-lg px-3 py-2 text-left text-sm transition ${
                        active
                          ? 'bg-blue-50 font-semibold text-blue-700'
                          : 'text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {category}
                    </button>
                  </li>
                );
              })}
            </ul>
          </aside>

          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-800">文档列表</h2>
              <span className="text-xs text-slate-400">{docs.length} 个文档</span>
            </div>

            <div className="mt-3 space-y-2">
              {docsLoading ? (
                <div className="space-y-2">
                  {Array.from({ length: 4 }).map((_, index) => (
                    <div key={index} className="h-16 animate-pulse rounded-xl bg-slate-100" />
                  ))}
                </div>
              ) : docs.length === 0 ? (
                <p className="py-12 text-center text-sm text-slate-400">该分类暂无文档</p>
              ) : (
                docs.map((item) => {
                  const active = item.source === selectedSource;
                  return (
                    <button
                      key={item.source}
                      type="button"
                      onClick={() => void selectDocument(item.source)}
                      className={`w-full rounded-xl border px-3 py-3 text-left transition ${
                        active
                          ? 'border-blue-300 bg-blue-50'
                          : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      <p className="truncate text-sm font-medium text-slate-800">
                        {item.source}
                      </p>
                      <p className="mt-1 text-xs text-slate-400">
                        {item.chunks} 个片段 · {formatTime(item.created_at)}
                      </p>
                    </button>
                  );
                })
              )}
            </div>
          </section>

          <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            {docLoading ? (
              <p className="py-16 text-center text-sm text-slate-400">正在加载文档内容…</p>
            ) : !document ? (
              <p className="py-16 text-center text-sm text-slate-400">请选择左侧文档查看内容</p>
            ) : (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
                  <div className="min-w-0">
                    <h2 className="truncate text-sm font-semibold text-slate-800">
                      {document.source}
                    </h2>
                    <p className="mt-1 text-xs text-slate-400">
                      {document.category || '未分类'} · {document.chunks.length} 个片段
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={moveTarget}
                      onChange={(event) => setMoveTarget(event.target.value)}
                      disabled={moveOptions.length === 0}
                      className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-600 outline-none focus:border-blue-500"
                    >
                      <option value="">移动到其他分类</option>
                      {moveOptions.map((category) => (
                        <option key={category} value={category}>
                          {category}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => void handleMove()}
                      disabled={!moveTarget}
                      className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      移动
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete()}
                      className="rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-100"
                    >
                      删除文档
                    </button>
                  </div>
                </div>

                <div className="mt-4 space-y-4">
                  {document.chunks.length === 0 ? (
                    <p className="py-8 text-center text-xs text-slate-400">暂无内容片段</p>
                  ) : (
                    document.chunks.map((chunk, index) => (
                      <article
                        key={String(chunk.id ?? `${document.source}-${index}`)}
                        className="rounded-xl border border-slate-200 bg-slate-50 p-3"
                      >
                        <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                          片段 {Number(chunk.chunk_index ?? index) + 1}
                        </p>
                        <p className="whitespace-pre-wrap break-words text-sm leading-7 text-slate-700">
                          {chunk.content ?? ''}
                        </p>
                      </article>
                    ))
                  )}
                </div>
              </>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
