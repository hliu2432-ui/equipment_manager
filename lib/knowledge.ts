import { getKnowledgeDb } from './cloudbaseServer';

export type KnowledgeHit = {
  source: string;
  content: string;
};

type KnowledgeRow = {
  id?: unknown;
  source?: unknown;
  content?: unknown;
  chunk_index?: unknown;
};

const STOP_WORDS = new Set([
  '请问',
  '请',
  '帮我',
  '帮忙',
  '查询',
  '查一下',
  '告诉',
  '我想',
  '想',
  '关于',
  '相关',
  '一下',
  '什么',
  '怎么',
  '怎样',
  '如何',
  '哪些',
  '哪个',
  '哪里',
  '哪儿',
  '为什么',
  '什么时候',
  '是否',
  '能否',
  '可否',
  '可以',
  '需要',
  '应该',
  '多少',
  '几',
  '的',
  '了',
  '吗',
  '呢',
  '吧',
  '啊',
  '在',
  '是',
  '有',
  '和',
  '与',
  '及',
  '或',
  '我',
  '你',
  '他',
  '它',
  '这',
  '那',
  '一个',
  '知识库',
  '文档',
  '内容',
]);

type SegmenterCtor = new (
  locale: string,
  options: { granularity: 'word' },
) => { segment(input: string): Iterable<{ segment: string }> };

function segmentText(text: string): string[] {
  const Segmenter = (Intl as unknown as { Segmenter?: SegmenterCtor }).Segmenter;

  if (Segmenter) {
    try {
      return [...new Segmenter('zh-CN', { granularity: 'word' }).segment(text)]
        .map((item) => item.segment.trim())
        .filter(Boolean);
    } catch {
      // 回退到空格分词
    }
  }

  return text.split(/\s+/).filter(Boolean);
}

export function extractKeywords(question: string): string[] {
  const cleaned = question
    .replace(/[，。！？；：、,.!?;:"'“”‘’（）()【】\[\]《》<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return [];

  const keywords = new Set<string>();

  for (const segment of segmentText(cleaned)) {
    const value = segment.trim();
    if (value.length < 2) continue;
    if (STOP_WORDS.has(value.toLowerCase())) continue;
    keywords.add(value);
  }

  if (keywords.size === 0) {
    for (const token of cleaned.split(/\s+/)) {
      if (token.length >= 2 && !STOP_WORDS.has(token.toLowerCase())) {
        keywords.add(token);
      }
    }
  }

  return [...keywords].slice(0, 8);
}

function sdkError(error: unknown): string {
  if (typeof error === 'string') return error;
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  try {
    return JSON.stringify(error);
  } catch {
    return String(error);
  }
}

export async function searchKnowledge(question: string): Promise<KnowledgeHit[]> {
  const keywords = extractKeywords(question);
  if (keywords.length === 0) return [];

  const db = getKnowledgeDb();
  const patterns = keywords
    .map((keyword) => keyword.replace(/[%_,()]/g, '').trim())
    .filter(Boolean)
    .map((keyword) => `content.like.%${keyword}%`);

  if (patterns.length === 0) return [];

  let rows: KnowledgeRow[] = [];

  const filtered = await db
    .from('knowledge_docs')
    .select('id, source, content, chunk_index')
    .or(patterns.join(','))
    .limit(100);

  if (filtered.error) {
    // .or() 查询失败时启用全量扫描兜底，但仍按关键词评分。
    const fallback = await db
      .from('knowledge_docs')
      .select('id, source, content, chunk_index')
      .limit(2000);

    if (fallback.error) {
      throw new Error(sdkError(fallback.error));
    }
    rows = Array.isArray(fallback.data) ? (fallback.data as KnowledgeRow[]) : [];
  } else {
    rows = Array.isArray(filtered.data) ? (filtered.data as KnowledgeRow[]) : [];
  }

  const loweredKeywords = keywords.map((keyword) => keyword.toLowerCase());

  return rows
    .map((row) => {
      const content = typeof row.content === 'string' ? row.content : '';
      const source = typeof row.source === 'string' && row.source.trim() ? row.source.trim() : '未知来源';
      const lowerContent = content.toLowerCase();
      const score = loweredKeywords.reduce(
        (total, keyword) => total + (lowerContent.includes(keyword) ? 1 : 0),
        0,
      );
      return { source, content, score };
    })
    .filter((row) => row.score > 0 && row.content)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map(({ source, content }) => ({ source, content }));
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
