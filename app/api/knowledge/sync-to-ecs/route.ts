import { NextResponse } from 'next/server';
import { getKnowledgeDb } from '@/lib/cloudbaseServer';
import { kbErrorMessage, kbPath, kbRequest } from '@/lib/kbService';

function sdkError(error: unknown): string {
  if (typeof error === 'string') return error;
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  return String(error);
}

type CloudBaseRow = {
  source?: unknown;
  chunk_index?: unknown;
  content?: unknown;
  category?: unknown;
};

/**
 * 一次性把 CloudBase knowledge_docs 中已有的全部文档按 source 聚合后转发到 ECS /ingest。
 * 只写 ECS，不修改 CloudBase。
 */
export async function POST() {
  if (!process.env.KB_SERVICE_URL?.trim() || !process.env.KB_API_KEY?.trim()) {
    return NextResponse.json(
      { error: 'KB_SERVICE_URL 或 KB_API_KEY 未配置' },
      { status: 500 },
    );
  }

  try {
    const db = getKnowledgeDb();
    const { data, error } = await db
      .from('knowledge_docs')
      .select('source, chunk_index, content, category')
      .limit(5000);

    if (error) {
      return NextResponse.json({ error: sdkError(error) }, { status: 500 });
    }

    const grouped = new Map<
      string,
      { category: string; chunks: Array<{ index: number; content: string }> }
    >();

    for (const raw of Array.isArray(data) ? data : []) {
      const row = raw as CloudBaseRow;
      const source = typeof row.source === 'string' ? row.source.trim() : '';
      const content = typeof row.content === 'string' ? row.content : '';
      if (!source || !content.trim()) continue;

      const category =
        typeof row.category === 'string' && row.category.trim()
          ? row.category.trim()
          : '其他资料';

      const current = grouped.get(source) ?? { category, chunks: [] };
      current.chunks.push({
        index: Number(row.chunk_index ?? 0),
        content,
      });
      grouped.set(source, current);
    }

    const errors: Array<{ source: string; error: string }> = [];
    let synced = 0;

    for (const [source, item] of grouped) {
      const text = item.chunks
        .sort((a, b) => a.index - b.index)
        .map((chunk) => chunk.content)
        .join('\n\n');

      try {
        await kbRequest(kbPath('ingest'), {
          method: 'POST',
          body: { source, text, category: item.category },
        });
        synced += 1;
      } catch (error) {
        errors.push({ source, error: kbErrorMessage(error) });
      }
    }

    return NextResponse.json({
      ok: errors.length === 0,
      total: grouped.size,
      synced,
      failed: errors.length,
      errors,
    });
  } catch (error) {
    return NextResponse.json({ error: sdkError(error) }, { status: 500 });
  }
}
