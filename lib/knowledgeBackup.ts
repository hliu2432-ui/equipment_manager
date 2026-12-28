import { getKnowledgeDb } from './cloudbaseServer';
import { splitTextIntoChunks } from './knowledge';

/**
 * CloudBase knowledge_docs 仅作为 ECS 的异步备份，不作为查询源。
 */
export async function backupKnowledgeToCloudBase(
  source: string,
  text: string,
  category: string,
): Promise<number> {
  const chunks = splitTextIntoChunks(text, 1000);
  if (chunks.length === 0) return 0;

  const db = getKnowledgeDb();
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

  const existingRows = Array.isArray(existing.data) ? existing.data : [];

  if (existingRows.length > 0) {
    const { error: categoryError } = await db
      .from('knowledge_docs')
      .update({ category })
      .eq('source', source);
    if (categoryError) {
      throw new Error(
        typeof categoryError === 'object' && categoryError && 'message' in categoryError
          ? String((categoryError as { message?: unknown }).message)
          : String(categoryError),
      );
    }
  }

  const maxIndex = existingRows.reduce(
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
    category,
  }));

  const { error } = await db.from('knowledge_docs').insert(rows);
  if (error) {
    throw new Error(
      typeof error === 'object' && error && 'message' in error
        ? String((error as { message?: unknown }).message)
        : String(error),
    );
  }

  return rows.length;
}
