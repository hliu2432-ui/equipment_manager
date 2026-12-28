import { connection } from 'next/server';
import { kbPath, proxyKbJson } from '@/lib/kbService';

export async function GET(request: Request) {
  await connection();

  const category = new URL(request.url).searchParams.get('category')?.trim() ?? '';
  const query = category ? `?category=${encodeURIComponent(category)}` : '';
  return proxyKbJson(`${kbPath('list')}${query}`);
}
