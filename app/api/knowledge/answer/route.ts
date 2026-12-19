import { NextResponse } from 'next/server';
import { searchKnowledge } from '@/lib/knowledge';

function errorMessageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  return '知识库问答失败';
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { question?: unknown };
    const question = typeof body.question === 'string' ? body.question.trim() : '';

    if (!question) {
      return NextResponse.json({ error: 'question 不能为空' }, { status: 400 });
    }

    // 与 /api/knowledge/query 共用同一套关键词检索逻辑。
    const hits = await searchKnowledge(question);

    if (hits.length === 0) {
      return NextResponse.json({
        answer: '知识库中暂无相关文档',
        sources: [],
      });
    }

    const apiKey = process.env.DEEPSEEK_API_KEY?.trim();
    if (!apiKey) {
      return NextResponse.json(
        { error: 'DEEPSEEK_API_KEY 未配置，请先在环境变量中设置。' },
        { status: 500 },
      );
    }

    const context = hits
      .map((hit, index) => `[片段 ${index + 1}] 来源：${hit.source}\n${hit.content}`)
      .join('\n\n');

    const upstream = await fetch('https://api.deepseek.com/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: 'deepseek-chat',
        temperature: 0.2,
        stream: false,
        messages: [
          {
            role: 'system',
            content: [
              '你是“宝钢除尘智能点检”知识库问答助手。',
              '只能根据用户消息中提供的知识库片段回答问题，不要编造片段之外的内容。',
              '如果片段不足以回答问题，直接回复：知识库中暂无相关文档。',
              '回答应简洁、准确，使用中文，并在末尾列出参考来源。',
            ].join('\n'),
          },
          {
            role: 'user',
            content: `用户问题：${question}\n\n知识库片段：\n${context}`,
          },
        ],
      }),
    });

    if (!upstream.ok) {
      const detail = await upstream.text().catch(() => '');
      return NextResponse.json(
        {
          error: `DeepSeek API 请求失败（${upstream.status}）`,
          detail: detail.slice(0, 2000),
        },
        { status: 502 },
      );
    }

    const result = (await upstream.json()) as {
      choices?: Array<{ message?: { content?: unknown } }>;
    };
    const answer = result.choices?.[0]?.message?.content;

    if (typeof answer !== 'string' || !answer.trim()) {
      return NextResponse.json({
        answer: '知识库中暂无相关文档',
        sources: [],
      });
    }

    return NextResponse.json({
      answer,
      sources: [...new Set(hits.map((hit) => hit.source))],
    });
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}
