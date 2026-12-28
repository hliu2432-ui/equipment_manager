import { kbPath, proxyKbJson } from '@/lib/kbService';

export async function PATCH(request: Request) {
  try {
    const body = (await request.json()) as {
      source?: unknown;
      category?: unknown;
    };

    const source = typeof body.source === 'string' ? body.source.trim() : '';
    const category = typeof body.category === 'string' ? body.category.trim() : '';

    if (!source) {
      return Response.json({ error: 'source 不能为空' }, { status: 400 });
    }
    if (!category) {
      return Response.json({ error: 'category 不能为空' }, { status: 400 });
    }

    return proxyKbJson(kbPath('move'), {
      method: 'PATCH',
      body: { source, category },
    });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : '请求格式错误' },
      { status: 400 },
    );
  }
}
