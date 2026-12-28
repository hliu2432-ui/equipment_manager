export type KnowledgeHit = {
  source: string;
  content: string;
};

function kbErrorDetail(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  return String(error);
}

/**
 * 知识检索只调用 ECS /query，不再回退 CloudBase。
 * ECS 未配置、请求失败或响应异常时抛出明确错误，由调用方返回给前端。
 */
export async function searchKnowledge(question: string): Promise<KnowledgeHit[]> {
  const kbUrl = process.env.KB_SERVICE_URL?.trim();
  const kbKey = process.env.KB_API_KEY?.trim();

  if (!kbUrl || !kbKey) {
    throw new Error('KB_SERVICE_URL 或 KB_API_KEY 未配置，无法查询 ECS 知识库');
  }

  let resp: Response;
  try {
    resp = await fetch(`${kbUrl.replace(/\/+$/, '')}/query`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-Key': kbKey,
      },
      body: JSON.stringify({ question }),
      cache: 'no-store',
    });
  } catch (error) {
    console.error('[kb-query] ECS error', error);
    throw new Error(`ECS 知识库不可达：${kbErrorDetail(error)}`);
  }

  if (!resp.ok) {
    const detail = await resp.text().catch(() => '');
    console.error('[kb-query] ECS query failed', resp.status, detail);
    throw new Error(
      `ECS 知识库查询失败（${resp.status}）${detail ? `：${detail.slice(0, 500)}` : ''}`,
    );
  }

  let data: { results?: unknown };
  try {
    data = (await resp.json()) as { results?: unknown };
  } catch (error) {
    throw new Error(`ECS 知识库返回格式错误：${kbErrorDetail(error)}`);
  }

  if (!Array.isArray(data.results)) return [];

  return data.results
    .map((item): KnowledgeHit | null => {
      if (!item || typeof item !== 'object') return null;
      const record = item as { content?: unknown; source?: unknown };
      if (typeof record.content !== 'string' || !record.content.trim()) return null;
      return {
        content: record.content.trim(),
        source:
          typeof record.source === 'string' && record.source.trim()
            ? record.source.trim()
            : '未知来源',
      };
    })
    .filter((item): item is KnowledgeHit => Boolean(item))
    .slice(0, 5);
}

function hardSplit(text: string, maxLength: number): string[] {
  const chunks: string[] = [];
  for (let start = 0; start < text.length; start += maxLength) {
    chunks.push(text.slice(start, start + maxLength));
  }
  return chunks;
}

function splitLongParagraph(paragraph: string, maxLength: number): string[] {
  const sentences = paragraph.match(/[^。！？.!?；;\n]+[。！？.!?；;]?/g) ?? [paragraph];
  const chunks: string[] = [];
  let current = '';

  for (const sentence of sentences) {
    if (!sentence) continue;

    if (sentence.length > maxLength) {
      if (current.trim()) chunks.push(current.trim());
      current = '';
      chunks.push(...hardSplit(sentence, maxLength));
      continue;
    }

    if (current && current.length + sentence.length > maxLength) {
      chunks.push(current.trim());
      current = sentence;
    } else {
      current += sentence;
    }
  }

  if (current.trim()) chunks.push(current.trim());
  return chunks.filter(Boolean);
}

/**
 * 按空行分段；单段超过 1000 字时再按句子/硬切分，保证每块不超过 maxLength。
 */
export function splitTextIntoChunks(text: string, maxLength = 1000): string[] {
  const normalized = text.replace(/\r\n?/g, '\n').trim();
  if (!normalized) return [];

  const paragraphs = normalized
    .split(/\n\s*\n+/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);

  const chunks: string[] = [];

  for (const paragraph of paragraphs) {
    if (paragraph.length <= maxLength) {
      chunks.push(paragraph);
    } else {
      chunks.push(...splitLongParagraph(paragraph, maxLength));
    }
  }

  return chunks.filter((chunk) => chunk.trim().length > 0);
}
