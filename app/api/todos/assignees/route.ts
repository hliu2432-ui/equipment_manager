import { connection, NextResponse } from 'next/server';
import { fetchTodos } from '@/lib/dbClient';

export async function GET() {
  await connection();

  try {
    const todos = await fetchTodos();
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
