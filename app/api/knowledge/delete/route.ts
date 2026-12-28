import { kbPath, proxyKbJson } from '@/lib/kbService';

export async function DELETE(request: Request) {
  const source = new URL(request.url).searchParams.get('source')?.trim() ?? '';
  if (!source) {
    return Response.json({ error: 'source 不能为空' }, { status: 400 });
  }

  return proxyKbJson(
    `${kbPath('delete')}?source=${encodeURIComponent(source)}`,
    { method: 'DELETE' },
  );
}
