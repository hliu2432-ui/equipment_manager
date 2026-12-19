'use client';

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';

type ChatMessage = {
  role: 'user' | 'assistant';
  content: string;
};

const INITIAL_MESSAGE: ChatMessage = {
  role: 'assistant',
  content:
    '你好，我是点检助手。可以问我当前点检员的待办任务、逾期设备或台账到期情况。',
};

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

    setInput('');
    setStreaming(true);
    setMessages((previous) => [
      ...previous,
      { role: 'user', content: question },
      { role: 'assistant', content: '' },
    ]);

    let received = false;

    try {
      const response = await fetch('/api/todo-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: question,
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
            };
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
        if (last?.role === 'assistant' && !last.content) {
          next[next.length - 1] = { ...last, content: `出错了：${message}` };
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
                    className={`max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-sm leading-6 ${
                      message.role === 'user'
                        ? 'rounded-br-md bg-blue-600 text-white'
                        : 'rounded-bl-md border border-slate-200 bg-white text-slate-700 shadow-sm'
                    }`}
                  >
                    {message.role === 'assistant' && !message.content && streaming ? (
                      <span className="animate-pulse text-slate-400">正在查询数据并思考…</span>
                    ) : (
                      message.content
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
