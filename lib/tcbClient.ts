import {
  DEFAULT_CLOUDBASE_ENV_ID,
  DEFAULT_CLOUDBASE_PUBLISHABLE_KEY,
  INVALID_CLOUDBASE_ENV_ID,
} from './cloudbaseDefaults';

export type CloudBaseDbMode = 'postgres' | 'document';

export type CloudBaseConfig = {
  envId: string;
  publishableKey: string;
  region: string;
  dbMode: CloudBaseDbMode;
  envSource: string;
  keySource: string;
  isConfigured: boolean;
};

let cachedConfig: CloudBaseConfig | null = null;

type JwtPayload = {
  aud?: unknown;
  iss?: unknown;
};

function decodeJwtPayload(token: string): JwtPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length < 2 || !parts[1]) return null;

    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    const json = new TextDecoder().decode(bytes);
    const payload = JSON.parse(json) as unknown;

    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
    return payload as JwtPayload;
  } catch {
    return null;
  }
}

/**
 * 校验 Publishable Key 的 aud / iss 是否与当前环境 ID 匹配。
 * 不匹配时打印明确错误并抛出异常，避免运行时请求错环境域名。
 */
export function validateCloudBaseEnvKey(envId: string, publishableKey: string): void {
  const payload = decodeJwtPayload(publishableKey);
  const audValues = Array.isArray(payload?.aud)
    ? payload.aud.filter((value): value is string => typeof value === 'string')
    : typeof payload?.aud === 'string'
      ? [payload.aud]
      : [];
  const iss = typeof payload?.iss === 'string' ? payload.iss : '';
  const audMatches = audValues.some((value) => value.includes(envId));
  const issMatches = iss.includes(envId);

  if (!payload || !audMatches || !issMatches) {
    const audDisplay = audValues.length > 0 ? audValues.join(', ') : '(missing)';
    const issDisplay = iss || '(missing)';
    const message = `CloudBase 环境 ID 与 Publishable Key 不匹配：当前 envId=${envId}，key 的 aud=${audDisplay}，key 的 iss=${issDisplay}。请检查 NEXT_PUBLIC_CLOUDBASE_ENV_ID 与 NEXT_PUBLIC_CLOUDBASE_PUBLISHABLE_KEY 是否来自同一个环境。`;

    console.error('[CloudBase] 环境 ID 与 Publishable Key 不匹配', {
      envId,
      aud: audValues,
      iss,
    });
    throw new Error(message);
  }
}

/**
 * CloudBase 环境变量解析：
 * - ENV_ID：优先 NEXT_PUBLIC_CLOUDBASE_ENV_ID，其次 NEXT_PUBLIC_TCB_ENV_ID
 * - KEY：优先 NEXT_PUBLIC_CLOUDBASE_PUBLISHABLE_KEY，其次 NEXT_PUBLIC_TCB_KEY
 *
 * 注意：NEXT_PUBLIC_* 必须用静态属性访问，Next.js 才能在构建时内联。
 */
export function getCloudBaseConfig(): CloudBaseConfig {
  if (cachedConfig) return cachedConfig;

  const cloudbaseEnvId = process.env.NEXT_PUBLIC_CLOUDBASE_ENV_ID?.trim();
  const tcbEnvId = process.env.NEXT_PUBLIC_TCB_ENV_ID?.trim();

  const cloudbaseKey = process.env.NEXT_PUBLIC_CLOUDBASE_PUBLISHABLE_KEY?.trim();
  const tcbKey = process.env.NEXT_PUBLIC_TCB_KEY?.trim();
  const tcbPublishableKey = process.env.NEXT_PUBLIC_TCB_PUBLISHABLE_KEY?.trim();

  let envId = cloudbaseEnvId || tcbEnvId || DEFAULT_CLOUDBASE_ENV_ID;
  let envSource = cloudbaseEnvId
    ? 'NEXT_PUBLIC_CLOUDBASE_ENV_ID'
    : tcbEnvId
      ? 'NEXT_PUBLIC_TCB_ENV_ID'
      : '(hardcoded default)';

  if (envId === INVALID_CLOUDBASE_ENV_ID) {
    console.warn(
      `[CloudBase] NEXT_PUBLIC_CLOUDBASE_ENV_ID 配置为 f1（${INVALID_CLOUDBASE_ENV_ID}），` +
        `与 Publishable Key 不匹配，已强制纠正为 i1（${DEFAULT_CLOUDBASE_ENV_ID}）。` +
        '请尽快修正部署平台的环境变量。',
    );
    envId = DEFAULT_CLOUDBASE_ENV_ID;
    envSource = `${envSource} (f1 corrected to i1)`;
  }

  const publishableKey = (
    cloudbaseKey || tcbKey || tcbPublishableKey || DEFAULT_CLOUDBASE_PUBLISHABLE_KEY
  ).trim();

  const keySource = cloudbaseKey
    ? 'NEXT_PUBLIC_CLOUDBASE_PUBLISHABLE_KEY'
    : tcbKey
      ? 'NEXT_PUBLIC_TCB_KEY'
      : tcbPublishableKey
        ? 'NEXT_PUBLIC_TCB_PUBLISHABLE_KEY'
        : '(hardcoded default)';

  const dbMode: CloudBaseDbMode =
    (process.env.NEXT_PUBLIC_CLOUDBASE_DB ?? process.env.NEXT_PUBLIC_TCB_DB ?? 'postgres')
      .trim()
      .toLowerCase() === 'document'
      ? 'document'
      : 'postgres';

  const region = (
    process.env.NEXT_PUBLIC_CLOUDBASE_REGION ??
    process.env.NEXT_PUBLIC_TCB_REGION ??
    'ap-shanghai'
  ).trim();

  // 环境 ID 与 Key 必须匹配，避免请求落到错误环境域名导致证书错误。
  validateCloudBaseEnvKey(envId, publishableKey);

  cachedConfig = {
    envId,
    publishableKey,
    region,
    dbMode,
    envSource,
    keySource,
    isConfigured: Boolean(envId && publishableKey),
  };

  console.log('[CloudBase] 环境变量读取结果', {
    envId: cachedConfig.envId || '(missing)',
    envSource: cachedConfig.envSource,
    key: cachedConfig.publishableKey
      ? `${cachedConfig.publishableKey.slice(0, 12)}...${cachedConfig.publishableKey.slice(-6)} (len=${cachedConfig.publishableKey.length})`
      : '(missing)',
    keySource: cachedConfig.keySource,
    region: cachedConfig.region,
    dbMode: cachedConfig.dbMode,
    isConfigured: cachedConfig.isConfigured,
  });

  return cachedConfig;
}
