import { connection, NextResponse } from 'next/server';
import type { TodoRow } from '@/lib/dbClient';
import { selectRows } from '@/lib/serverDb';

export async function GET() {
  await connection();

  try {
    const todos = await selectRows<TodoRow>('todos');
    const names = new Set<string>();

    for (const todo of todos) {
      const name = todo.assignee?.trim();
      if (name) names.add(name);
    }

    const assignees = [...names].sort((a, b) => a.localeCompare(b, 'zh-CN'));
    return NextResponse.json(assignees);
  } catch (error) {
    const message = error instanceof Error ? error.message : '点检员加载失败';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
