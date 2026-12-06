import {
  DEFAULT_CLOUDBASE_ENV_ID,
  DEFAULT_CLOUDBASE_PUBLISHABLE_KEY,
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

/**
 * CloudBase 环境变量解析：
 * - ENV_ID：优先 NEXT_PUBLIC_CLOUDBASE_ENV_ID，其次 NEXT_PUBLIC_TCB_ENV_ID
 * - KEY：优先 NEXT_PUBLIC_CLOUDBASE_PUBLISHABLE_KEY，其次 NEXT_PUBLIC_TCB_KEY
 *
 * 注意：NEXT_PUBLIC_* 必须用静态属性访问，Next.js 才能在构建时内联。
 */
export function getCloudBaseConfig(): CloudBaseConfig {
  if (cachedConfig) return cachedConfig;

  const cloudbaseEnvId = process.env.NEXT_PUBLIC_CLOUDBASE_ENV_ID;
  const tcbEnvId = process.env.NEXT_PUBLIC_TCB_ENV_ID;

  const cloudbaseKey = process.env.NEXT_PUBLIC_CLOUDBASE_PUBLISHABLE_KEY;
  const tcbKey = process.env.NEXT_PUBLIC_TCB_KEY;
  const tcbPublishableKey = process.env.NEXT_PUBLIC_TCB_PUBLISHABLE_KEY;

  const envId = cloudbaseEnvId || tcbEnvId || DEFAULT_CLOUDBASE_ENV_ID;
  const publishableKey =
    cloudbaseKey || tcbKey || tcbPublishableKey || DEFAULT_CLOUDBASE_PUBLISHABLE_KEY;

  const envSource = cloudbaseEnvId
    ? 'NEXT_PUBLIC_CLOUDBASE_ENV_ID'
    : tcbEnvId
      ? 'NEXT_PUBLIC_TCB_ENV_ID'
      : '(hardcoded default)';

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
    target: process.env.NEXT_PUBLIC_TARGET ?? '(unset)',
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
