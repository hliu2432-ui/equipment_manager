import { NextResponse } from 'next/server';

export class KbServiceError extends Error {
  status: number;
  detail?: string;

  constructor(message: string, status = 502, detail?: string) {
    super(message);
    this.name = 'KbServiceError';
    this.status = status;
    this.detail = detail;
  }
}

const DEFAULT_PATHS = {
  list: '/list',
  doc: '/doc',
  move: '/move',
  delete: '/delete',
  ingest: '/ingest',
  query: '/query',
} as const;

type KbEndpoint = keyof typeof DEFAULT_PATHS;

export function kbPath(endpoint: KbEndpoint): string {
  const configured = process.env[`KB_${endpoint.toUpperCase()}_PATH`]?.trim();
  return configured || DEFAULT_PATHS[endpoint];
}

function kbConfig() {
  const baseUrl = process.env.KB_SERVICE_URL?.trim();
  const apiKey = process.env.KB_API_KEY?.trim();
  if (!baseUrl || !apiKey) {
    throw new KbServiceError('KB_SERVICE_URL 或 KB_API_KEY 未配置', 500);
  }
  return { baseUrl: baseUrl.replace(/\/+$/, ''), apiKey };
}

export async function kbRequest(
  path: string,
  options: { method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'; body?: unknown } = {},
): Promise<{ status: number; data: unknown; text: string }> {
  const { baseUrl, apiKey } = kbConfig();
  const url = `${baseUrl}${path.startsWith('/') ? path : `/${path}`}`;

  let response: Response;
  try {
    response = await fetch(url, {
      method: options.method ?? 'GET',
      headers: {
        Accept: 'application/json',
        'X-API-Key': apiKey,
        ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      cache: 'no-store',
    });
  } catch (error) {
    console.error('[kb-service] request error', url, error);
    throw new KbServiceError(
      `ECS 知识库不可达：${error instanceof Error ? error.message : String(error)}`,
      502,
    );
  }

  const text = await response.text();
  let data: unknown;

  if (text) {
    try {
      data = JSON.parse(text) as unknown;
    } catch {
      data = undefined;
    }
  }

  if (!response.ok) {
    console.error('[kb-service] request failed', url, response.status, text);
    throw new KbServiceError(
      `ECS 知识库请求失败（${response.status}）${text ? `：${text.slice(0, 500)}` : ''}`,
      response.status,
      text,
    );
  }

  return { status: response.status, data, text };
}

export function kbErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  return 'ECS 知识库请求失败';
}

/**
 * 把 ECS 接口的 JSON 响应原样代理给调用方；ECS 失败时返回明确错误。
 */
export async function proxyKbJson(
  path: string,
  options: { method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'; body?: unknown } = {},
) {
  try {
    const result = await kbRequest(path, options);
    if (result.data !== undefined) {
      return NextResponse.json(result.data, { status: result.status });
    }
    return new NextResponse(result.text, {
      status: result.status,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  } catch (error) {
    const status = error instanceof KbServiceError ? error.status : 502;
    return NextResponse.json({ error: kbErrorMessage(error) }, { status });
  }
}
