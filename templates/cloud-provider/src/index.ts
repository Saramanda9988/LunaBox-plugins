import type { Context } from 'lunabox';

interface PluginConfig {
  endpoint: string;
  token: string;
  prefix: string;
}

function readConfig(ctx: Context): PluginConfig {
  const raw = ctx.config.get<Partial<PluginConfig>>();
  return {
    endpoint: String(raw.endpoint ?? '').trim().replace(/\/+$/, ''),
    token: String(raw.token ?? '').trim(),
    prefix: String(raw.prefix ?? '').trim().replace(/^\/+|\/+$/g, ''),
  };
}

function encodeObjectKey(key: string): string {
  return key
    .replace(/^\/+/, '')
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

export function apply(ctx: Context) {
  ctx.config.define({
    title: ctx.i18n.t('config.title'),
    description: ctx.i18n.t('config.description'),
    icon: 'cloud-upload-outline',
    fields: [
      {
        key: 'endpoint',
        type: 'string',
        label: ctx.i18n.t('config.endpoint.label'),
        description: ctx.i18n.t('config.endpoint.description'),
        placeholder: ctx.i18n.t('config.endpoint.placeholder'),
        default: '',
      },
      {
        key: 'token',
        type: 'secret',
        label: ctx.i18n.t('config.token.label'),
        description: ctx.i18n.t('config.token.description'),
        default: '',
      },
      {
        key: 'prefix',
        type: 'string',
        label: ctx.i18n.t('config.prefix.label'),
        description: ctx.i18n.t('config.prefix.description'),
        placeholder: ctx.i18n.t('config.prefix.placeholder'),
        default: 'lunabox',
      },
    ],
  });

  const requireConfig = (): PluginConfig => {
    const cfg = readConfig(ctx);
    if (!cfg.endpoint || !cfg.token) {
      throw new Error(ctx.i18n.t('error.notConfigured'));
    }
    return cfg;
  };

  const authHeaders = (cfg: PluginConfig): Record<string, string> => ({
    Authorization: `Bearer ${cfg.token}`,
  });

  const objectUrl = (cfg: PluginConfig, cloudPath: string): string => {
    const key = cfg.prefix ? `${cfg.prefix}/${cloudPath.replace(/^\/+/, '')}` : cloudPath;
    return `${cfg.endpoint}/objects/${encodeObjectKey(key)}`;
  };

  ctx.cloud.registerProvider({
    id: 'custom',
    name: {
      'zh-CN': '自定义云存储',
      'en-US': 'Custom Cloud Storage',
    },
    description: {
      'zh-CN': '通过插件注册的云同步后端，支持存档同步、数据库与媒体备份。',
      'en-US': 'Plugin-registered cloud sync backend for saves, database, and media backups.',
    },
    // 设为 true 时由宿主管理“备份密码（BackupUserID）”；若服务本身自带账号隔离（如 OAuth 登录），可设为 false。
    requiresBackupPassword: true,
    concurrency: 3,
    isConfigured: () => {
      const cfg = readConfig(ctx);
      return Boolean(cfg.endpoint && cfg.token);
    },

    async testConnection() {
      const cfg = requireConfig();
      const res = await fetch(`${cfg.endpoint}/health`, {
        method: 'GET',
        headers: authHeaders(cfg),
      });
      if (!res.ok) {
        throw new Error(ctx.i18n.t('error.requestFailed', { status: res.status }));
      }
    },

    async uploadFile(cloudPath, localPath) {
      const cfg = requireConfig();
      // 使用 ctx.http.uploadFile 流式上传本地文件，避免把大存档读入 JS 内存。
      // 如需分片上传，可结合 ctx.fs.stat / ctx.fs.hashFile 与 offset / length 参数。
      const res = await ctx.http.uploadFile(objectUrl(cfg, cloudPath), {
        filePath: localPath,
        method: 'PUT',
        headers: authHeaders(cfg),
        contentType: 'application/octet-stream',
      });
      if (!res.ok) {
        throw new Error(res.body || ctx.i18n.t('error.requestFailed', { status: res.status }));
      }
    },

    async downloadFile(cloudPath, localPath) {
      const cfg = requireConfig();
      const res = await ctx.http.downloadFile(objectUrl(cfg, cloudPath), {
        filePath: localPath,
        method: 'GET',
        headers: authHeaders(cfg),
      });
      if (res.status === 404) {
        // 约定：远端对象不存在时抛出包含 "not found" 或 "404" 的错误，宿主会按空同步处理。
        throw new Error(`object not found (404): ${cloudPath}`);
      }
      if (!res.ok) {
        throw new Error(res.body || ctx.i18n.t('error.requestFailed', { status: res.status }));
      }
    },

    async listObjects(prefix) {
      const cfg = requireConfig();
      const fullPrefix = cfg.prefix ? `${cfg.prefix}/${prefix.replace(/^\/+/, '')}` : prefix;
      const url = `${cfg.endpoint}/objects?prefix=${encodeURIComponent(fullPrefix)}`;
      const res = await fetch(url, {
        method: 'GET',
        headers: authHeaders(cfg),
      });
      if (res.status === 404) return [];
      if (!res.ok) {
        throw new Error(ctx.i18n.t('error.requestFailed', { status: res.status }));
      }
      const data = (await res.json()) as { objects?: string[] } | string[];
      const rawList = Array.isArray(data) ? data : (data.objects ?? []);
      const strip = cfg.prefix ? `${cfg.prefix}/` : '';
      return rawList.map((item) => (strip && item.startsWith(strip) ? item.slice(strip.length) : item));
    },

    async deleteObject(key) {
      const cfg = requireConfig();
      const res = await fetch(objectUrl(cfg, key), {
        method: 'DELETE',
        headers: authHeaders(cfg),
      });
      if (res.status === 404) return;
      if (!res.ok) {
        throw new Error(ctx.i18n.t('error.requestFailed', { status: res.status }));
      }
    },
  });

  // 如果你的云存储需要 OAuth 登录、扫码或额外操作按钮，可取消注释以下插槽：
  // ctx.ui.slot('settings.cloud.provider', {
  //   id: 'custom',
  //   render: ({ providerId }) => ...
  // });
}
