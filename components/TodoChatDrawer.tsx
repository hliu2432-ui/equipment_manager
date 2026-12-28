'use client';

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

type AgentToolEvent = {
  id: string;
  name: string;
  arguments: string;
  result: string;
};

type ChatMessage = {
  role: 'user' | 'assistant';
  content: string;
  tools?: AgentToolEvent[];
};

const MAX_HISTORY_MESSAGES = 20;

const INITIAL_MESSAGE: ChatMessage = {
  role: 'assistant',
  content:
    '你好，我是点检助手。可以查当前点检员的待办、逾期设备或台账到期情况，也可以让我新增待办，或查询检修标准、安全规范、事故案例等知识库内容。',
};

function isAgentToolEvent(value: unknown): value is AgentToolEvent {
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.id === 'string' &&
    typeof record.name === 'string' &&
    typeof record.arguments === 'string' &&
    typeof record.result === 'string'
  );
}

function MarkdownContent({ content }: { content: string }) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      components={{
        p: ({ children }) => <p className="mb-2 last:mb-0">{children}</p>,
        strong: ({ children }) => <strong className="font-semibold">{children}</strong>,
        ul: ({ children }) => <ul className="my-2 list-disc space-y-1 pl-5">{children}</ul>,
        ol: ({ children }) => <ol className="my-2 list-decimal space-y-1 pl-5">{children}</ol>,
        li: ({ children }) => <li className="leading-6">{children}</li>,
        blockquote: ({ children }) => (
          <blockquote className="my-2 border-l-4 border-slate-300 pl-3 text-slate-500">
            {children}
          </blockquote>
        ),
        code: ({ children }) => (
          <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[12px]">{children}</code>
        ),
        pre: ({ children }) => (
          <pre className="my-2 overflow-x-auto rounded-lg bg-slate-100 p-3 text-xs leading-5">
            {children}
          </pre>
        ),
        table: ({ children }) => (
          <div className="my-2 overflow-x-auto">
            <table className="w-full border-collapse text-xs">{children}</table>
          </div>
        ),
        th: ({ children }) => (
          <th className="border border-slate-200 bg-slate-100 px-2 py-1 text-left font-semibold">
            {children}
          </th>
        ),
        td: ({ children }) => <td className="border border-slate-200 px-2 py-1">{children}</td>,
        a: ({ children, href }) => (
          <a href={href} target="_blank" rel="noreferrer" className="text-blue-600 underline">
            {children}
          </a>
        ),
        h1: ({ children }) => <h1 className="mb-2 mt-3 text-base font-semibold">{children}</h1>,
        h2: ({ children }) => <h2 className="mb-2 mt-3 text-sm font-semibold">{children}</h2>,
        h3: ({ children }) => <h3 className="mb-1 mt-2 text-sm font-semibold">{children}</h3>,
      }}
    >
      {content}
    </ReactMarkdown>
  );
}

export default function TodoChatDrawer({
  inspectorId,
  inspectorName,
}: {
  inspectorId: string;
  inspectorName: string;
}) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([INITIAL_MESSAGE]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, open]);

  const handleSend = async (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    const question = input.trim();
    if (!question || streaming) return;

    const userMessage: ChatMessage = { role: 'user', content: question };
    const historyForRequest = [...messages, userMessage]
      .slice(-MAX_HISTORY_MESSAGES)
      .map((message) => ({
        role: message.role,
        content: message.content,
        ...(message.tools && message.tools.length > 0 ? { tools: message.tools } : {}),
      }));

    setInput('');
    setStreaming(true);
    setMessages((previous) => [
      ...previous,
      userMessage,
      { role: 'assistant', content: '' },
    ]);

    let received = false;

    try {
      const response = await fetch('/api/todo-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: historyForRequest,
          assignee: inspectorName || null,
          inspector_id: inspectorId || null,
          inspector_name: inspectorName || null,
        }),
      });

      if (!response.ok) {
        let message = `请求失败（${response.status}）`;
        try {
          const body = (await response.json()) as { error?: unknown; detail?: unknown };
          const detail =
            typeof body.error === 'string'
              ? body.error
              : typeof body.detail === 'string'
                ? body.detail
                : '';
          if (detail) message = detail;
        } catch {
          // ignore
        }
        throw new Error(message);
      }

      if (!response.body) throw new Error('服务端没有返回流式响应');

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith('data:')) continue;
          const data = trimmed.slice(5).trim();
          if (!data || data === '[DONE]') continue;

          try {
            const payload = JSON.parse(data) as {
              choices?: Array<{ delta?: { content?: unknown } }>;
              tool_events?: unknown;
              error?: unknown;
            };
            if (typeof payload.error === 'string' && payload.error) {
              throw new Error(payload.error);
            }

            if (Array.isArray(payload.tool_events)) {
              const events = payload.tool_events.filter(isAgentToolEvent);
              setMessages((previous) => {
                const next = [...previous];
                const last = next[next.length - 1];
                if (last?.role === 'assistant') {
                  next[next.length - 1] = { ...last, tools: events };
                }
                return next;
              });
              continue;
            }

            const delta = payload.choices?.[0]?.delta?.content;
            if (typeof delta === 'string' && delta) {
              received = true;
              setMessages((previous) => {
                const next = [...previous];
                const last = next[next.length - 1];
                if (last?.role === 'assistant') {
                  next[next.length - 1] = { ...last, content: last.content + delta };
                }
                return next;
              });
            }
          } catch {
            // 忽略无法解析的 SSE 片段
          }
        }
      }

      if (!received) {
        setMessages((previous) => {
          const next = [...previous];
          const last = next[next.length - 1];
          if (last?.role === 'assistant') {
            next[next.length - 1] = { ...last, content: last.content || '（没有返回内容）' };
          }
          return next;
        });
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : '点检助手请求失败';
      setMessages((previous) => {
        const next = [...previous];
        const last = next[next.length - 1];
        if (last?.role === 'assistant') {
          next[next.length - 1] = {
            ...last,
            content: last.content ? `${last.content}\n\n出错了：${message}` : `出错了：${message}`,
          };
        } else {
          next.push({ role: 'assistant', content: `出错了：${message}` });
        }
        return next;
      });
    } finally {
      setStreaming(false);
    }
  };

  const handleInputKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void handleSend();
    }
  };

  return (
    <>
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="fixed bottom-6 right-6 z-40 inline-flex items-center gap-2 rounded-full bg-slate-900 px-4 py-3 text-sm font-semibold text-white shadow-lg transition hover:bg-slate-800"
        >
          🤖 点检助手
        </button>
      ) : null}

      {open ? (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="absolute inset-0 bg-slate-900/30 backdrop-blur-[1px]"
            onClick={() => setOpen(false)}
          />

          <aside className="relative flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">🤖 点检助手</h2>
                <p className="mt-0.5 text-xs text-slate-400">
                  当前范围：{inspectorName || '全部点检员'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="关闭点检助手"
                className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
              >
                ✕
              </button>
            </div>

            <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto bg-slate-50 p-4">
              {messages.map((message, index) => (
                <div
                  key={`${message.role}-${index}`}
                  className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[85%] break-words rounded-2xl px-3 py-2 text-sm leading-6 ${
                      message.role === 'user'
                        ? 'rounded-br-md bg-blue-600 text-white'
                        : 'rounded-bl-md border border-slate-200 bg-white text-slate-700 shadow-sm'
                    }`}
                  >
                    {message.role === 'assistant' && !message.content && streaming ? (
                      <span className="animate-pulse text-slate-400">正在查询数据并思考…</span>
                    ) : (
                      <MarkdownContent content={message.content} />
                    )}
                  </div>
                </div>
              ))}
            </div>

            <form onSubmit={(event) => void handleSend(event)} className="border-t border-slate-200 p-3">
              <div className="flex items-end gap-2">
                <textarea
                  value={input}
                  onChange={(event) => setInput(event.target.value)}
                  onKeyDown={handleInputKeyDown}
                  rows={2}
                  placeholder="问我：当前有哪些逾期待办？"
                  disabled={streaming}
                  className="min-h-[44px] flex-1 resize-none rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-100 disabled:bg-slate-50"
                />
                <button
                  type="submit"
                  disabled={streaming || !input.trim()}
                  className="h-10 shrink-0 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {streaming ? '…' : '发送'}
                </button>
              </div>
              <p className="mt-1.5 text-[11px] text-slate-400">Enter 发送，Shift + Enter 换行</p>
            </form>
          </aside>
        </div>
      ) : null}
    </>
  );
}
