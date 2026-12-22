import { fetchLedgerData, fetchTodos } from './dbClient';
import { getDeviceStatus } from './ledger';
import { searchKnowledge } from './knowledge';

export const TODO_AGENT_SYSTEM_PROMPT = [
  '你是宝钢除尘智能点检助手，可调用工具查询设备台账、点检待办、知识库。',
  '回答必须基于工具返回的真实数据，不要编造设备、日期、任务或文档内容。',
  '如果工具没有返回相关数据，明确说明没有查询到相关记录。',
  '涉及人员时使用纯姓名；回答使用中文，尽量简洁并给出关键数据。',
].join('\n');

export function pureInspectorName(value: string | null | undefined): string {
  const text = (value ?? '').trim();
  if (!text) return '';
  return text.includes('-') ? text.slice(text.indexOf('-') + 1).trim() : text;
}

function ledgerTool() {
  return {
    name: 'query_ledger',
    description:
      '查询设备台账 ledger。可按责任点检姓名（如：刘虎）和设备状态（expired/soon/ok/all）筛选，返回设备编号、名称、责任点检、检验日期和状态。',
    parameters: {
      type: 'object',
      properties: {
        assignee: {
          type: 'string',
          description: '责任点检姓名，纯姓名，例如：刘虎',
        },
        status: {
          type: 'string',
          enum: ['expired', 'soon', 'ok', 'all'],
          description: '设备状态：expired 已过期，soon 临期，ok 正常，all 全部',
        },
      },
      required: [],
    },
    fn: async (args: { assignee?: string; status?: string }) => {
      const rows = await fetchLedgerData();
      const assignee = pureInspectorName(args?.assignee);
      const status = args?.status ?? 'all';

      const filtered = rows.filter((row) => {
        if (assignee && pureInspectorName(row.inspector) !== assignee) return false;
        if (status !== 'all' && getDeviceStatus(row).tone !== status) return false;
        return true;
      });

      const items = filtered.slice(0, 50).map((row) => ({
        device_no: row.device_no,
        device_name: row.device_name,
        inspector: pureInspectorName(row.inspector),
        status: getDeviceStatus(row).tone,
        tank_date: row.tank_date,
        safety_valve_date: row.safety_valve_date,
        pressure_gauge_date: row.pressure_gauge_date,
      }));

      return JSON.stringify({
        total: filtered.length,
        returned: items.length,
        truncated: filtered.length > items.length,
        items,
      });
    },
  };
}

function todosTool() {
  return {
    name: 'query_todos',
    description:
      '查询点检待办 todos。可按责任点检姓名和任务状态（pending/done/all）筛选，返回标题、状态、优先级、责任点检、截止日期、任务类型和周期。',
    parameters: {
      type: 'object',
      properties: {
        assignee: {
          type: 'string',
          description: '责任点检姓名，纯姓名，例如：刘虎',
        },
        status: {
          type: 'string',
          enum: ['pending', 'done', 'all'],
          description: '待办状态：pending 未完成，done 已完成，all 全部',
        },
      },
      required: [],
    },
    fn: async (args: { assignee?: string; status?: string }) => {
      const todos = await fetchTodos();
      const assignee = pureInspectorName(args?.assignee);
      const status = args?.status ?? 'all';

      const filtered = todos.filter((todo) => {
        if (assignee && pureInspectorName(todo.assignee) !== assignee) return false;
        if (status !== 'all' && todo.status !== status) return false;
        return true;
      });

      return JSON.stringify({
        total: filtered.length,
        items: filtered.map((todo) => ({
          title: todo.title,
          status: todo.status,
          priority: todo.priority,
          assignee: pureInspectorName(todo.assignee),
          due_date: todo.due_date,
          task_type: todo.task_type,
          cycle: todo.cycle,
        })),
      });
    },
  };
}

function knowledgeTool() {
  return {
    name: 'query_knowledge',
    description:
      '按关键词检索知识库 knowledge_docs，返回最相关的最多 5 个知识片段及来源文件名。',
    parameters: {
      type: 'object',
      properties: {
        keyword: {
          type: 'string',
          description: '查询关键词或问题，例如：安全阀校验周期',
        },
      },
      required: ['keyword'],
    },
    fn: async (args: { keyword?: string }) => {
      const keyword = typeof args?.keyword === 'string' ? args.keyword.trim() : '';
      if (!keyword) return JSON.stringify({ total: 0, items: [] });

      const hits = await searchKnowledge(keyword);
      return JSON.stringify({
        total: hits.length,
        items: hits,
      });
    },
  };
}

export function getTodoAgentTools() {
  return [ledgerTool(), todosTool(), knowledgeTool()];
}
