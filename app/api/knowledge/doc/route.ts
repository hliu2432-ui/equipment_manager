import { connection } from 'next/server';
import { kbPath, proxyKbJson } from '@/lib/kbService';

export async function GET(request: Request) {
  await connection();

  const source = new URL(request.url).searchParams.get('source')?.trim() ?? '';
  if (!source) {
    return Response.json({ error: 'source 不能为空' }, { status: 400 });
  }

  return proxyKbJson(
    `${kbPath('doc')}?source=${encodeURIComponent(source)}`,
  );
}
