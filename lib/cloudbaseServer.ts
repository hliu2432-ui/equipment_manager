import cloudbase from '@cloudbase/node-sdk';
import {
  DEFAULT_CLOUDBASE_ENV_ID,
  INVALID_CLOUDBASE_ENV_ID,
} from './cloudbaseDefaults';

let serverApp: ReturnType<typeof cloudbase.init> | null = null;

export function getServerCloudBase() {
  const rawEnv = process.env.CLOUDBASE_ENV_ID?.trim();
  const accessKey =
    (process.env.CLOUDBASE_API_KEY ?? process.env.CLOUDBASE_APIKEY)?.trim();

  if (!rawEnv) {
    throw new Error('CLOUDBASE_ENV_ID 未配置');
  }
  if (!accessKey) {
    throw new Error('CLOUDBASE_API_KEY 未配置');
  }

  let env = rawEnv;
  if (env === INVALID_CLOUDBASE_ENV_ID) {
    console.warn(
      `[CloudBase][server] CLOUDBASE_ENV_ID 配置为 f1（${INVALID_CLOUDBASE_ENV_ID}），已强制纠正为 i1（${DEFAULT_CLOUDBASE_ENV_ID}）。请修正部署平台环境变量。`,
    );
    env = DEFAULT_CLOUDBASE_ENV_ID;
  }

  if (!serverApp) {
    serverApp = cloudbase.init({ env, accessKey });
  }

  return serverApp;
}

export function getKnowledgeDb() {
  return getServerCloudBase().rdb();
}

export function getServerRdb() {
  return getServerCloudBase().rdb();
}

export function getServerAi() {
  return getServerCloudBase().ai();
}
