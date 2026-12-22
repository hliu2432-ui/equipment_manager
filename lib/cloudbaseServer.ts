import cloudbase from '@cloudbase/node-sdk';

let serverApp: ReturnType<typeof cloudbase.init> | null = null;

export function getServerCloudBase() {
  const env = process.env.CLOUDBASE_ENV_ID?.trim();
  const accessKey =
    (process.env.CLOUDBASE_API_KEY ?? process.env.CLOUDBASE_APIKEY)?.trim();

  if (!env) {
    throw new Error('CLOUDBASE_ENV_ID 未配置');
  }
  if (!accessKey) {
    throw new Error('CLOUDBASE_API_KEY 未配置');
  }

  if (!serverApp) {
    serverApp = cloudbase.init({ env, accessKey });
  }

  return serverApp;
}

export function getKnowledgeDb() {
  return getServerCloudBase().rdb();
}

export function getServerAi() {
  return getServerCloudBase().ai();
}
