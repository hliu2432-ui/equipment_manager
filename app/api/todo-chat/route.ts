import { NextResponse } from 'next/server';
import { getServerCloudBase } from '@/lib/cloudbaseServer';
import { getDeviceStatus, type DeviceRow } from '@/lib/ledger';
import { searchKnowledge } from '@/lib/knowledge';

const DEEPSEEK_URL = 'https://api.deepseek.com/v1/chat/completions';
const MAX_HISTORY_MESSAGES = 20;
const SYSTEM_PROMPT = [
  '你是宝钢除尘智能点检助手，可调用工具查询设备台账、点检待办、知识库，也可创建和更新点检待办。',
  '回答必须基于工具返回的真实数据，不要编造设备、日期、任务或文档内容。',
  '新增待办时，assignee 默认使用当前点检员；只有用户明确指定其他负责人时才使用用户指定的人。',
  '用户没有明确给出截止日期时，不要编造 2025-01-01 之类的日期；create_todo 工具会自动使用今天。',
  '当用户补充或修改刚创建待办的日期时，必须调用 update_todo，使用上一轮 create_todo 工具结果中的 id，不要重新创建。',
  '如果工具没有返回相关数据或校验失败，明确说明原因。',
  '涉及人员时使用纯姓名；回答使用中文，尽量简洁并给出关键数据。',
].join('\n');

const KNOWLEDGE_QUESTION_HINT =
  /(检修标准|安全规范|事故案例|操作规程|应急预案|知识库|标准|规范|规程|案例|预案|多久|周期|校验|安全阀|压力表|储气罐|检修|安全)/;

function isKnowledgeQuestion(text: string): boolean {
  return KNOWLEDGE_QUESTION_HINT.test(text);
}

const SSE_HEADERS = {
  'Content-Type': 'text/event-stream; charset=utf-8',
  'Cache-Control': 'no-cache, no-transform',
  Connection: 'keep-alive',
};

type ToolCall = {
  id?: string;
  type?: string;
  function?: { name?: string; arguments?: unknown };
};

type DeepSeekMessage =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: ToolCall[] }
  | { role: 'tool'; tool_call_id: string; content: string };

type IncomingMessage = {
  role?: unknown;
  content?: unknown;
  tools?: unknown;
};

type AgentToolEvent = {
  id: string;
  name: string;
  arguments: string;
  result: string;
};

const TOOL_DEFINITIONS = [
  {
    type: 'function',
    function: {
      name: 'query_todos',
      description: '查询 todos 表中的点检待办。',
      parameters: {
        type: 'object',
        properties: {
          assignee: { type: 'string', description: '责任点检姓名，纯姓名，如：刘虎' },
          status: {
            type: 'string',
            enum: ['pending', 'done', 'all'],
            description: '待办状态，默认 all',
          },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'query_ledger',
      description: '查询 ledger 表中的设备台账，可按责任点检和设备状态筛选。',
      parameters: {
        type: 'object',
        properties: {
          inspector: { type: 'string', description: '责任点检姓名，纯姓名，如：刘虎' },
          status: {
            type: 'string',
            enum: ['expired', 'soon', 'ok'],
            description: '设备状态，不传表示全部',
          },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_todo',
      description:
        '向 todos 表新增一条点检待办。若用户未给出截止日期，工具会自动使用今天；不要编造日期。',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: '待办标题，不能为空' },
          assignee: {
            type: 'string',
            description: '责任点检姓名，默认当前点检员，如：刘虎',
          },
          priority: {
            type: 'string',
            enum: ['urgent', 'important', 'normal'],
            description: '优先级，默认 normal',
          },
          due_date: { type: 'string', description: '截止日期，格式 YYYY-MM-DD' },
          task_type: {
            type: 'string',
            enum: ['single', 'recurring'],
            description: '任务类型，默认 single',
          },
        },
        required: ['title', 'assignee', 'due_date'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_todo',
      description:
        '更新已有待办的截止日期。用户补充或修改刚创建待办的日期时必须使用此工具，不要重新创建。',
      parameters: {
        type: 'object',
        properties: {
          id: { type: 'string', description: '待办 id，来自上一轮 create_todo 返回的 id' },
          due_date: { type: 'string', description: '新的截止日期，格式 YYYY-MM-DD' },
        },
        required: ['id', 'due_date'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'query_knowledge',
      description: '按关键词检索 knowledge_docs 知识库，返回最多 5 个相关片段及来源。',
      parameters: {
        type: 'object',
        properties: {
          keyword: { type: 'string', description: '关键词或问题，如：安全阀校验周期' },
        },
        required: ['keyword'],
      },
    },
  },
];

function errorMessageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  return '点检助手请求失败';
}

function sdkError(error: unknown): string {
  if (typeof error === 'string') return error;
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  try {
    return JSON.stringify(error);
  } catch {
    return String(error);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function pureName(value: unknown): string {
  const text = typeof value === 'string' ? value.trim() : '';
  return text.includes('-') ? text.slice(text.indexOf('-') + 1).trim() : text;
}

function toolError(message: string): string {
  return JSON.stringify({ ok: false, error: message });
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function todayLocal(): string {
  const now = new Date();
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** 支持 2026-12-21、2026.12.21、2026/12/21，并返回标准 YYYY-MM-DD。 */
function normalizeDate(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const match = /^(\d{4})\s*[./-]\s*(\d{1,2})\s*[./-]\s*(\d{1,2})$/.exec(value.trim());
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);

  if (
    Number.isNaN(date.getTime()) ||
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }

  return `${year}-${pad(month)}-${pad(day)}`;
}

function hasDateReference(text: string): boolean {
  return (
    /\d{4}\s*[年./-]\s*\d{1,2}\s*[月./-]\s*\d{1,2}/.test(text) ||
    /\d{1,2}\s*月\s*\d{1,2}\s*日/.test(text) ||
    /(今天|明天|后天|大后天|本周|下周|周[一二三四五六日天]|星期[一二三四五六日天]|月底|月初)/.test(
      text,
    )
  );
}

function parseArguments(raw: unknown): Record<string, unknown> {
  if (isRecord(raw)) return raw;
  if (typeof raw !== 'string' || !raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    return isRecord(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

async function queryTodos(args: Record<string, unknown>): Promise<string> {
  const db = getServerCloudBase().rdb();
  const { data, error } = await db
    .from('todos')
    .select('id, title, status, priority, assignee, due_date, task_type, cycle')
    .limit(1000);

  if (error) return toolError(sdkError(error));

  const assignee = pureName(args.assignee);
  const status = typeof args.status === 'string' ? args.status : 'all';
  const rows = Array.isArray(data) ? data : [];

  const filtered = rows.filter((row: Record<string, unknown>) => {
    if (assignee && pureName(row.assignee) !== assignee) return false;
    if (status !== 'all' && row.status !== status) return false;
    return true;
  });

  return JSON.stringify({
    total: filtered.length,
    items: filtered.slice(0, 100).map((row: Record<string, unknown>) => ({
      id: row.id,
      title: row.title,
      status: row.status,
      priority: row.priority,
      assignee: pureName(row.assignee),
      due_date: row.due_date,
      task_type: row.task_type,
      cycle: row.cycle,
    })),
  });
}

async function queryLedger(args: Record<string, unknown>): Promise<string> {
  const db = getServerCloudBase().rdb();
  const { data, error } = await db.from('ledger').select('*').limit(1000);

  if (error) return toolError(sdkError(error));

  const inspector = pureName(args.inspector);
  const status = typeof args.status === 'string' ? args.status : 'all';
  const rows = Array.isArray(data) ? data : [];

  const filtered = rows.filter((row: Record<string, unknown>) => {
    const device = row as unknown as DeviceRow;
    if (inspector && pureName(device.inspector) !== inspector) return false;
    if (status !== 'all' && getDeviceStatus(device).tone !== status) return false;
    return true;
  });

  return JSON.stringify({
    total: filtered.length,
    items: filtered.slice(0, 50).map((row: Record<string, unknown>) => {
      const device = row as unknown as DeviceRow;
      return {
        id: device.id,
        device_no: device.device_no,
        device_name: device.device_name,
        inspector: pureName(device.inspector),
        status: getDeviceStatus(device).tone,
        tank_date: device.tank_date,
        safety_valve_date: device.safety_valve_date,
        pressure_gauge_date: device.pressure_gauge_date,
      };
    }),
  });
}

async function createTodo(
  args: Record<string, unknown>,
  currentAssignee: string,
  latestUserMessage: string,
): Promise<string> {
  const title = typeof args.title === 'string' ? args.title.trim() : '';
  const requestedAssignee = pureName(args.assignee);
  const assignee = requestedAssignee || currentAssignee;

  if (!title) return toolError('title 不能为空');
  if (!assignee) return toolError('assignee 不能为空，请先选择或指定点检员');

  let dueDate = normalizeDate(args.due_date);

  // 用户本轮没有给日期时，不让模型臆造日期，默认使用今天。
  if (!hasDateReference(latestUserMessage)) {
    dueDate = todayLocal();
  }

  if (!dueDate) {
    return toolError('due_date 必须是合法的 YYYY-MM-DD 日期');
  }

  const priority =
    args.priority === 'urgent' || args.priority === 'important' || args.priority === 'normal'
      ? args.priority
      : 'normal';
  const taskType = args.task_type === 'recurring' ? 'recurring' : 'single';

  const db = getServerCloudBase().rdb();

  let inspectorId: string | number | null = null;
  try {
    const inspectors = await db.from('inspectors').select('id, name').limit(1000);
    if (!inspectors.error && Array.isArray(inspectors.data)) {
      const matched = (inspectors.data as Array<Record<string, unknown>>).find(
        (item) => pureName(item.name) === assignee,
      );
      if (matched?.id !== undefined && matched?.id !== null) {
        inspectorId = matched.id as string | number;
      }
    }
  } catch {
    // inspectors 查询失败不影响待办插入
  }

  const { data, error } = await db
    .from('todos')
    .insert({
      title,
      status: 'pending',
      priority,
      assignee,
      inspector_id: inspectorId,
      due_date: dueDate,
      task_type: taskType,
      cycle: null,
      created_at: new Date().toISOString(),
    })
    .select();

  if (error) return toolError(sdkError(error));

  const inserted = Array.isArray(data) ? data[0] : data;
  const id =
    inserted && typeof inserted === 'object' && 'id' in inserted
      ? (inserted as { id?: unknown }).id
      : null;

  return JSON.stringify({
    ok: true,
    id,
    title,
    assignee,
    priority,
    due_date: dueDate,
    task_type: taskType,
  });
}

async function updateTodo(args: Record<string, unknown>): Promise<string> {
  const idText = typeof args.id === 'string' || typeof args.id === 'number' ? String(args.id).trim() : '';
  if (!idText || !/^\d+$/.test(idText)) {
    return toolError('id 必须是有效的待办编号');
  }

  const dueDate = normalizeDate(args.due_date);
  if (!dueDate) return toolError('due_date 必须是合法的 YYYY-MM-DD 日期');

  const db = getServerCloudBase().rdb();
  const { data, error } = await db
    .from('todos')
    .update({ due_date: dueDate })
    .eq('id', Number(idText))
    .select('id, title, due_date');

  if (error) return toolError(sdkError(error));

  const updated = Array.isArray(data) ? data[0] : data;
  if (!updated) return toolError(`未找到 id=${idText} 的待办`);

  return JSON.stringify({
    ok: true,
    id: (updated as { id?: unknown }).id ?? Number(idText),
    title: (updated as { title?: unknown }).title,
    due_date: (updated as { due_date?: unknown }).due_date ?? dueDate,
  });
}

async function executeTool(
  name: string,
  args: Record<string, unknown>,
  currentAssignee: string,
  latestUserMessage: string,
): Promise<string> {
  // 知识库查询只走 ECS；失败直接向上抛出，返回明确错误，不降级到 CloudBase。
  if (name === 'query_knowledge') {
    const keyword = typeof args.keyword === 'string' ? args.keyword.trim() : '';
    if (!keyword) return toolError('keyword 不能为空');
    const hits = await searchKnowledge(keyword);
    return JSON.stringify({ total: hits.length, items: hits });
  }

  try {
    if (name === 'query_todos') return await queryTodos(args);
    if (name === 'query_ledger') return await queryLedger(args);
    if (name === 'create_todo') return await createTodo(args, currentAssignee, latestUserMessage);
    if (name === 'update_todo') return await updateTodo(args);
    return toolError(`未知工具：${name}`);
  } catch (error) {
    return toolError(errorMessageOf(error));
  }
}

async function callDeepSeek(
  apiKey: string,
  messages: DeepSeekMessage[],
): Promise<{ content: string | null; tool_calls?: ToolCall[] }> {
  const response = await fetch(DEEPSEEK_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: 'deepseek-chat',
      temperature: 0.2,
      stream: false,
      tools: TOOL_DEFINITIONS,
      tool_choice: 'auto',
      messages,
    }),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(`DeepSeek API 请求失败（${response.status}）：${detail.slice(0, 1000)}`);
  }

  const result = (await response.json()) as {
    choices?: Array<{
      message?: {
        content?: string | null;
        tool_calls?: ToolCall[];
      };
    }>;
  };
  const message = result.choices?.[0]?.message;
  if (!message) throw new Error('DeepSeek 没有返回消息');
  return {
    content: typeof message.content === 'string' ? message.content : null,
    tool_calls: message.tool_calls,
  };
}

function toolEventFrom(value: unknown, fallbackIndex: number): AgentToolEvent | null {
  if (!isRecord(value)) return null;
  const id = typeof value.id === 'string' ? value.id : '';
  const name = typeof value.name === 'string' ? value.name : '';
  const rawArguments = value.arguments;
  const argumentsText =
    typeof rawArguments === 'string'
      ? rawArguments
      : JSON.stringify(rawArguments ?? {});
  const result = typeof value.result === 'string' ? value.result : JSON.stringify(value.result ?? {});

  if (!name) return null;
  return {
    id: id || `call_${fallbackIndex}`,
    name,
    arguments: argumentsText,
    result,
  };
}

/**
 * 把前端 user/assistant 历史还原成 DeepSeek messages。
 * assistant 消息上的 tools 元数据会还原成 assistant tool_calls + tool 消息，
 * 这样下一轮模型就能看到上一轮调用过的工具和返回值。
 */
function buildHistoryMessages(rawMessages: unknown[]): DeepSeekMessage[] {
  const messages: DeepSeekMessage[] = [];
  const recent = rawMessages.slice(-MAX_HISTORY_MESSAGES);

  for (const item of recent) {
    if (!isRecord(item as IncomingMessage)) continue;
    const record = item as IncomingMessage;
    const role = record.role;
    const content = typeof record.content === 'string' ? record.content : '';

    if (role === 'user') {
      if (content.trim()) messages.push({ role: 'user', content });
      continue;
    }

    if (role === 'assistant') {
      const tools = Array.isArray(record.tools)
        ? record.tools
            .map((tool, index) => toolEventFrom(tool, messages.length * 100 + index))
            .filter((tool): tool is AgentToolEvent => Boolean(tool))
        : [];

      if (tools.length > 0) {
        const toolCalls: ToolCall[] = tools.map((tool) => ({
          id: tool.id,
          type: 'function',
          function: { name: tool.name, arguments: tool.arguments },
        }));

        messages.push({
          role: 'assistant',
          content: null,
          tool_calls: toolCalls,
        });

        for (const tool of tools) {
          messages.push({
            role: 'tool',
            tool_call_id: tool.id,
            content: tool.result,
          });
        }

        if (content.trim()) {
          messages.push({ role: 'assistant', content });
        }
      } else if (content.trim()) {
        messages.push({ role: 'assistant', content });
      }
    }
  }

  return messages;
}

function frame(data: unknown): string {
  return `data: ${JSON.stringify(data)}\n\n`;
}

function streamAnswer(answer: string, toolEvents: AgentToolEvent[]): Response {
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        const chunkSize = 16;
        for (let index = 0; index < answer.length; index += chunkSize) {
          const chunk = answer.slice(index, index + chunkSize);
          controller.enqueue(
            encoder.encode(frame({ choices: [{ delta: { content: chunk } }] })),
          );
          await new Promise((resolve) => setTimeout(resolve, 8));
        }

        if (toolEvents.length > 0) {
          controller.enqueue(encoder.encode(frame({ tool_events: toolEvents })));
        }
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
      } catch (error) {
        controller.enqueue(encoder.encode(frame({ error: errorMessageOf(error) })));
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, { status: 200, headers: SSE_HEADERS });
}

export async function POST(request: Request) {
  try {
    const apiKey = process.env.DEEPSEEK_API_KEY?.trim();
    if (!apiKey) {
      return NextResponse.json(
        { error: 'DEEPSEEK_API_KEY 未配置，请先在环境变量中设置。' },
        { status: 500 },
      );
    }

    const body = (await request.json()) as {
      messages?: unknown;
      message?: unknown;
      assignee?: unknown;
      inspector_name?: unknown;
    };

    const rawMessages = Array.isArray(body.messages)
      ? body.messages
      : typeof body.message === 'string'
        ? [{ role: 'user', content: body.message }]
        : [];

    const history = buildHistoryMessages(rawMessages);

    if (!history.some((message) => message.role === 'user')) {
      return NextResponse.json({ error: '用户问题不能为空' }, { status: 400 });
    }

    const latestUserMessage =
      [...history].reverse().find((message) => message.role === 'user')?.content ?? '';
    const currentAssignee =
      pureName(body.assignee) || pureName(body.inspector_name);

    const knowledgeQuestion = isKnowledgeQuestion(latestUserMessage);
    let knowledgeHits: Awaited<ReturnType<typeof searchKnowledge>> = [];

    if (knowledgeQuestion) {
      try {
        knowledgeHits = await searchKnowledge(latestUserMessage);
      } catch (error) {
        return NextResponse.json(
          {
            error: `知识库服务不可用：${
              error instanceof Error ? error.message : String(error)
            }`,
          },
          { status: 502 },
        );
      }
    }

    const knowledgePrompt =
      knowledgeHits.length > 0
        ? [
            '',
            '你是宝钢除尘点检助手。请基于以下知识库片段回答问题，并注明引用来源：',
            ...knowledgeHits.map(
              (hit) => `[来源: ${hit.source}] ${hit.content}`,
            ),
            '回答里保留引用来源 source，如果知识库没有相关内容，明确说“知识库中暂无相关文档”，不要编造。',
          ].join('\n')
        : knowledgeQuestion
          ? '\n如果知识库没有相关内容，明确说“知识库中暂无相关文档”，不要编造。'
          : '';

    const messages: DeepSeekMessage[] = [
      {
        role: 'system',
        content: `${SYSTEM_PROMPT}\n当前点检员：${
          currentAssignee || '未选择'
        }${knowledgePrompt}`,
      },
      ...history,
    ];

    const toolEvents: AgentToolEvent[] = [];

    for (let step = 0; step < 5; step += 1) {
      const assistant = await callDeepSeek(apiKey, messages);
      const toolCalls = assistant.tool_calls ?? [];

      messages.push({
        role: 'assistant',
        content: assistant.content,
        ...(toolCalls.length > 0 ? { tool_calls: toolCalls } : {}),
      });

      if (toolCalls.length === 0) {
        const answer = assistant.content?.trim();
        if (!answer) throw new Error('DeepSeek 没有返回回答内容');
        return streamAnswer(answer, toolEvents);
      }

      for (let index = 0; index < toolCalls.length; index += 1) {
        const call = toolCalls[index];
        const name = call.function?.name ?? '';
        const args = parseArguments(call.function?.arguments);
        const result = await executeTool(name, args, currentAssignee, latestUserMessage);
        const id = call.id || `call_${step}_${index}`;

        toolEvents.push({
          id,
          name,
          arguments:
            typeof call.function?.arguments === 'string'
              ? call.function.arguments
              : JSON.stringify(call.function?.arguments ?? {}),
          result,
        });

        messages.push({
          role: 'tool',
          tool_call_id: id,
          content: result,
        });
      }
    }

    throw new Error('工具调用超过最大轮次，未能生成最终回答');
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}
