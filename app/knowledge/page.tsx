'use client';

import { useRef, useState } from 'react';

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
  const [source, setSource] = useState('');
  const [text, setText] = useState('');
  const [ingesting, setIngesting] = useState(false);
  const [ingestMessage, setIngestMessage] = useState<string | null>(null);
  const [ingestError, setIngestError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [answer, setAnswer] = useState('');
  const [sources, setSources] = useState<string[]>([]);
  const [askError, setAskError] = useState<string | null>(null);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;

    setIngestError(null);
    setIngestMessage(null);

    try {
      const content = await file.text();
      setText(content);
      if (!source.trim()) setSource(file.name);
      setIngestMessage(`已读取文件：${file.name}，确认后点击“入库”。`);
    } catch (error) {
      setIngestError(error instanceof Error ? error.message : '文件读取失败');
    }
  };

  const handleIngest = async () => {
    if (ingesting) return;

    const nextSource = source.trim();
    const nextText = text.trim();
    if (!nextSource) {
      setIngestError('请填写来源名称，例如文件名。');
      return;
    }
    if (!nextText) {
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
        body: JSON.stringify({ source: nextSource, text: nextText }),
      });
      if (!response.ok) throw new Error(await readError(response));

      const result = (await response.json()) as {
        chunks?: number;
        chunk_index_start?: number;
      };
      setIngestMessage(
        `入库成功：${result.chunks ?? 0} 个片段，起始 chunk_index = ${
          result.chunk_index_start ?? 0
        }。`,
      );
      setText('');
    } catch (error) {
      setIngestError(error instanceof Error ? error.message : '知识入库失败');
    } finally {
      setIngesting(false);
    }
  };

  const handleAsk = async () => {
    if (asking) return;

    const nextQuestion = question.trim();
    if (!nextQuestion) {
      setAskError('请输入问题。');
      return;
    }

    setAsking(true);
    setAskError(null);
    setAnswer('');
    setSources([]);

    try {
      const response = await fetch('/api/knowledge/answer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: nextQuestion }),
      });
      if (!response.ok) throw new Error(await readError(response));

      const result = (await response.json()) as {
        answer?: unknown;
        sources?: unknown;
      };
      setAnswer(typeof result.answer === 'string' ? result.answer : '知识库中暂无相关文档');
      setSources(
        Array.isArray(result.sources)
          ? result.sources.filter((item): item is string => typeof item === 'string')
          : [],
      );
    } catch (error) {
      setAskError(error instanceof Error ? error.message : '知识库问答失败');
    } finally {
      setAsking(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <main className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">
            知识库
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            上传或粘贴制度、规程、案例，入库后基于知识片段问答。
          </p>
        </div>

        <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-800">文档入库</h2>
              <p className="mt-1 text-xs text-slate-400">
                按空行分段，每块最多 1000 字；embedding 暂不生成。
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

          <div className="mt-4">
            <label htmlFor="knowledge-source" className="mb-1.5 block text-xs font-semibold text-slate-600">
              来源名称
            </label>
            <input
              id="knowledge-source"
              value={source}
              onChange={(event) => setSource(event.target.value)}
              placeholder="例如：特种设备点检标准.md"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
            />
          </div>

          <div className="mt-4">
            <label htmlFor="knowledge-text" className="mb-1.5 block text-xs font-semibold text-slate-600">
              知识文本
            </label>
            <textarea
              id="knowledge-text"
              value={text}
              onChange={(event) => setText(event.target.value)}
              rows={10}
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
              disabled={ingesting || !source.trim() || !text.trim()}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {ingesting ? '入库中…' : '入库'}
            </button>
          </div>
        </section>

        <section className="mt-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div>
            <h2 className="text-sm font-semibold text-slate-800">知识库问答</h2>
            <p className="mt-1 text-xs text-slate-400">
              先在 knowledge_docs 中检索最多 5 个相关片段，再交给 DeepSeek 总结回答。
            </p>
          </div>

          <div className="mt-4">
            <label htmlFor="knowledge-question" className="mb-1.5 block text-xs font-semibold text-slate-600">
              问题
            </label>
            <textarea
              id="knowledge-question"
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              rows={4}
              placeholder="例如：安全阀多久校验一次？"
              className="w-full resize-y rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm leading-6 text-slate-800 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
            />
          </div>

          {askError ? (
            <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {askError}
            </p>
          ) : null}

          <div className="mt-4 flex justify-end">
            <button
              type="button"
              onClick={() => void handleAsk()}
              disabled={asking || !question.trim()}
              className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {asking ? '查询中…' : '提问'}
            </button>
          </div>

          {answer ? (
            <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-xs font-semibold text-slate-500">回答</p>
              <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-7 text-slate-800">
                {answer}
              </p>

              <div className="mt-4 border-t border-slate-200 pt-3">
                <p className="text-xs font-semibold text-slate-500">来源</p>
                {sources.length === 0 ? (
                  <p className="mt-1 text-xs text-slate-400">暂无来源</p>
                ) : (
                  <ul className="mt-1 space-y-1">
                    {sources.map((item) => (
                      <li key={item} className="text-xs text-slate-600">
                        · {item}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          ) : null}
        </section>
      </main>
    </div>
  );
}
