import { NextResponse } from 'next/server';
import {
  fetchInspectors,
  fetchLedgerData,
  fetchTodos,
  type TodoRow,
} from '@/lib/dbClient';
import { getDeviceStatus } from '@/lib/ledger';

function errorMessageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  return '点检助手请求失败';
}

function todoPromptRow(todo: TodoRow) {
  return {
    title: todo.title,
    status: todo.status,
    priority: todo.priority,
    assignee: todo.assignee,
    due_date: todo.due_date,
    task_type: todo.task_type,
    cycle: todo.cycle,
  };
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
      message?: unknown;
      inspector_id?: unknown;
      inspector_name?: unknown;
      status?: unknown;
    };

    const message = typeof body.message === 'string' ? body.message.trim() : '';
    if (!message) {
      return NextResponse.json({ error: '问题不能为空' }, { status: 400 });
    }

    const inspectorId =
      body.inspector_id === undefined || body.inspector_id === null
        ? ''
        : String(body.inspector_id).trim();

    let inspectorName =
      typeof body.inspector_name === 'string' ? body.inspector_name.trim() : '';

    if (inspectorId) {
      const inspectors = await fetchInspectors();
      const matched = inspectors.find((item) => String(item.id) === inspectorId);
      if (matched?.name) inspectorName = matched.name;
    }

    const todos = await fetchTodos();
    const status = body.status === 'pending' || body.status === 'done' ? body.status : null;

    const scopedTodos = todos.filter((todo) => {
      if (inspectorId) {
        const byId = String(todo.inspector_id ?? '') === inspectorId;
        const byLegacyName =
          !todo.inspector_id &&
          Boolean(inspectorName) &&
          todo.assignee?.trim().toLowerCase() === inspectorName.toLowerCase();
        if (!byId && !byLegacyName) return false;
      } else if (inspectorName && todo.assignee?.trim().toLowerCase() !== inspectorName.toLowerCase()) {
        return false;
      }
      if (status && todo.status !== status) return false;
      return true;
    });

    const ledgerRows = await fetchLedgerData();
    const scopedLedger = ledgerRows.filter((row) => {
      if (!inspectorName) return true;
      return (row.inspector ?? '').includes(inspectorName);
    });

    const ledgerPromptRows = scopedLedger.map((row) => ({
      device_no: row.device_no,
      device_name: row.device_name,
      inspector: row.inspector,
      install_addr: row.install_addr,
      use_dept: row.use_dept,
      tank_date: row.tank_date,
      safety_valve_date: row.safety_valve_date,
      pressure_gauge_date: row.pressure_gauge_date,
      equipment_status: getDeviceStatus(row).tone,
      status_label: getDeviceStatus(row).label,
    }));

    const dataPrompt = [
      `当前点检员：${inspectorName || '全部点检员'}`,
      `待办任务（${scopedTodos.length} 条）：`,
      JSON.stringify(scopedTodos.map(todoPromptRow)),
      '',
      `台账设备（${ledgerPromptRows.length} 条）：`,
      JSON.stringify(ledgerPromptRows),
    ].join('\n');

    const upstream = await fetch('https://api.deepseek.com/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: 'deepseek-chat',
        stream: true,
        temperature: 0.2,
        messages: [
          {
            role: 'system',
            content: [
              '你是“宝钢除尘智能点检”的点检助手。',
              '你只能根据下方提供的待办任务和台账设备数据回答，不要编造不存在的数据。',
              '回答要简洁、可执行：先给结论，再列出相关任务或设备；如数据为空，明确说明没有相关记录。',
              '日期使用 YYYY-MM-DD，回答使用中文。',
            ].join('\n'),
          },
          {
            role: 'user',
            content: `用户问题：${message}\n\n以下是系统实时查询到的数据：\n${dataPrompt}`,
          },
        ],
      }),
    });

    if (!upstream.ok || !upstream.body) {
      const detail = await upstream.text().catch(() => '');
      return NextResponse.json(
        {
          error: `DeepSeek API 请求失败（${upstream.status}）`,
          detail: detail.slice(0, 2000),
        },
        { status: upstream.status >= 400 && upstream.status < 600 ? upstream.status : 502 },
      );
    }

    return new Response(upstream.body, {
      status: 200,
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
      },
    });
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}
