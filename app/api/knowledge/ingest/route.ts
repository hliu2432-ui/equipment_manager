import { NextResponse } from 'next/server';
import { getKnowledgeDb } from '@/lib/cloudbaseServer';
import { splitTextIntoChunks } from '@/lib/knowledge';

function errorMessageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  return '知识库入库失败';
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      source?: unknown;
      text?: unknown;
    };

    const source = typeof body.source === 'string' ? body.source.trim() : '';
    const text = typeof body.text === 'string' ? body.text.trim() : '';

    if (!source) {
      return NextResponse.json({ error: 'source 不能为空' }, { status: 400 });
    }
    if (!text) {
      return NextResponse.json({ error: 'text 不能为空' }, { status: 400 });
    }

    const chunks = splitTextIntoChunks(text, 1000);
    if (chunks.length === 0) {
      return NextResponse.json({ error: '没有可入库的文本片段' }, { status: 400 });
    }

    const db = getKnowledgeDb();

    // 同一个 source 再次入库时，chunk_index 从已有最大值之后继续。
    const existing = await db
      .from('knowledge_docs')
      .select('chunk_index')
      .eq('source', source);

    if (existing.error) {
      throw new Error(
        typeof existing.error === 'object' && existing.error && 'message' in existing.error
          ? String((existing.error as { message?: unknown }).message)
          : String(existing.error),
      );
    }

    const maxIndex = (Array.isArray(existing.data) ? existing.data : []).reduce(
      (max: number, row: { chunk_index?: unknown }) => {
        const value = Number(row.chunk_index);
        return Number.isFinite(value) && value > max ? value : max;
      },
      -1,
    );

    const rows = chunks.map((content, index) => ({
      source,
      chunk_index: maxIndex + 1 + index,
      content,
    }));

    const { error } = await db.from('knowledge_docs').insert(rows);
    if (error) {
      throw new Error(
        typeof error === 'object' && error && 'message' in error
          ? String((error as { message?: unknown }).message)
          : String(error),
      );
    }

    return NextResponse.json(
      {
        ok: true,
        source,
        chunks: rows.length,
        chunk_index_start: maxIndex + 1,
      },
      { status: 201 },
    );
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}
