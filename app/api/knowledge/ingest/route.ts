import { after, NextResponse } from 'next/server';
import {
  KbServiceError,
  kbErrorMessage,
  kbPath,
  kbRequest,
} from '@/lib/kbService';
import { backupKnowledgeToCloudBase } from '@/lib/knowledgeBackup';

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      source?: unknown;
      text?: unknown;
      category?: unknown;
    };

    const source = typeof body.source === 'string' ? body.source.trim() : '';
    const text = typeof body.text === 'string' ? body.text.trim() : '';
    const category =
      typeof body.category === 'string' && body.category.trim()
        ? body.category.trim()
        : '其他资料';

    if (!source) {
      return NextResponse.json({ error: 'source 不能为空' }, { status: 400 });
    }
    if (!text) {
      return NextResponse.json({ error: 'text 不能为空' }, { status: 400 });
    }

    const result = await kbRequest(kbPath('ingest'), {
      method: 'POST',
      body: { source, text, category },
    });

    // ECS 是唯一事实源；CloudBase 只做异步备份，失败不影响入库结果。
    after(async () => {
      try {
        await backupKnowledgeToCloudBase(source, text, category);
      } catch (error) {
        console.error('[kb-backup] CloudBase 备份失败', error);
      }
    });

    if (result.data !== undefined) {
      return NextResponse.json(result.data, { status: result.status });
    }

    return new NextResponse(result.text || JSON.stringify({ ok: true }), {
      status: result.status,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  } catch (error) {
    const status = error instanceof KbServiceError ? error.status : 502;
    return NextResponse.json({ error: kbErrorMessage(error) }, { status });
  }
}
