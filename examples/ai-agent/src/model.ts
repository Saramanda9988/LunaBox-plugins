// 聊天菜单只接收模型标识和供应商名称，密钥留在请求配置中。
import type { Context } from 'lunabox';
import { createModels, createProvider } from '@earendil-works/pi-ai/models';
import { openAICompletionsApi } from '@earendil-works/pi-ai/api/openai-completions.lazy';
import { anthropicMessagesApi } from '@earendil-works/pi-ai/api/anthropic-messages.lazy';

export type Protocol = 'openai' | 'anthropic';

export interface Provider {
  id: string;
  name: string;
  protocol: Protocol;
  baseUrl: string;
  apiKey: string;
  models: string[];
}

export interface ModelOption {
  key: string;
  providerId: string;
  model: string;
  provider: string;
  contextWindow: number;
}

export interface AgentSettings {
  protocol: Protocol;
  baseUrl: string;
  apiKey: string;
  selected?: ModelOption;
  defaultModel?: ModelOption;
  defaultFullAccess: boolean;
  options: ModelOption[];
  maxTokens: number;
  systemPrompt: string;
}

export const configSchema = (ctx: Context) => ({
  title: ctx.i18n.t('settings.title'),
  icon: 'tune-variant',
  fields: [
    { key: 'systemPrompt', type: 'string' as const, label: ctx.i18n.t('settings.prompt'), placeholder: ctx.i18n.t('settings.example'), default: '' },
  ],
});

export const DEFAULT_WINDOW = 128000;
export const WINDOWS_KEY = 'modelContextWindows';
// pi 的请求适配器会额外预留 4096 个 token。
export function validWindow(value: number): boolean {
  return Number.isSafeInteger(value) && value > 4096;
}

export const PROVIDERS_KEY = 'providers';
// 沿用旧版最后选择的模型作为初始默认值。
export const DEFAULT_MODEL_KEY = 'selectedModel';
export const DEFAULT_ACCESS_KEY = 'defaultFullAccess';
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

export function parseModels(value: string): string[] {
  return [...new Set(value.split(/[,，\n]/).map(str).filter(Boolean))];
}

export function hostProvider(ctx: Context): Provider {
  const host = ctx.ai.getCredentials();
  const name = host.provider === 'deepseek' ? 'DeepSeek' : host.provider === 'openai' ? 'OpenAI' : 'LunaBox';
  return {
    id: 'host', name, protocol: 'openai',
    baseUrl: str(host.baseUrl).replace(/\/+$/, '') || 'https://api.openai.com/v1',
    apiKey: str(host.apiKey),
    models: [str(host.model) || 'gpt-4o-mini'],
  };
}

// 旧版单供应商配置在首次编辑前仍从原字段读取。宿主密钥仅用于宿主地址。
export function pluginProviders(ctx: Context, host: Provider): Provider[] {
  const saved = ctx.storage.get<Provider[]>(PROVIDERS_KEY);
  if (Array.isArray(saved)) return saved;
  const cfg = ctx.config.get();
  const anthropic = cfg.protocol === 'anthropic';
  if (!anthropic && !str(cfg.baseUrl) && !str(cfg.apiKey) && !str(cfg.model)) return [];
  const baseUrl = (str(cfg.baseUrl) || (anthropic ? 'https://api.anthropic.com' : host.baseUrl)).replace(/\/+$/, '');
  return [{
    id: 'legacy', name: anthropic ? 'Anthropic' : '插件配置',
    protocol: anthropic ? 'anthropic' : 'openai', baseUrl,
    apiKey: str(cfg.apiKey),
    models: parseModels(str(cfg.model) || (anthropic ? 'claude-sonnet-4-5' : host.models[0])),
  }];
}

export function readSettings(ctx: Context, sessionModel?: string): AgentSettings {
  const cfg = ctx.config.get();
  const host = hostProvider(ctx);
  const custom = pluginProviders(ctx, host);
  if (custom.some(p => p.name.toLowerCase() === host.name.toLowerCase())) {
    host.name += ' · 宿主';
  }
  const providers = [...custom, host].map(p => {
    // 旧版只修改模型名时，保留跟随宿主密钥的行为。
    if (p.id === 'legacy' && !p.apiKey && p.baseUrl === host.baseUrl) return { ...p, apiKey: host.apiKey };
    return p;
  });
  const windows = ctx.storage.get<Record<string, number>>(WINDOWS_KEY) ?? {};
  const options = providers.filter(p => p.apiKey && p.baseUrl).flatMap(p =>
    p.models.map(model => {
      const key = JSON.stringify([p.id, model]);
      const contextWindow = validWindow(windows[key]) ? windows[key] : DEFAULT_WINDOW;
      return { key, providerId: p.id, provider: p.name, model, contextWindow };
    })
  );
  const key = ctx.storage.get<string>(DEFAULT_MODEL_KEY);
  const defaultModel = options.find(o => o.key === key) ?? options[0];
  const selected = options.find(o => o.key === sessionModel) ?? defaultModel;
  const provider = providers.find(p => p.id === selected?.providerId);
  const maxTokens = Number(cfg.maxTokens);
  return {
    options, selected, defaultModel,
    defaultFullAccess: ctx.storage.get(DEFAULT_ACCESS_KEY) === true,
    protocol: provider?.protocol ?? 'openai',
    baseUrl: provider?.baseUrl ?? '',
    apiKey: provider?.apiKey ?? '',
    maxTokens: Number.isFinite(maxTokens) && maxTokens > 0 ? maxTokens : 8192,
    systemPrompt: str(cfg.systemPrompt),
  };
}

const zeroCost = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };

/** 按当前设置创建 pi 的模型注册表与模型；没有 API Key 时返回 null */
export function buildModel(s: AgentSettings) {
  if (!s.apiKey || !s.selected) return null;
  const providerId = 'lunabox-' + s.selected.providerId;
  const api = s.protocol === 'anthropic' ? 'anthropic-messages' : 'openai-completions';
  const model = {
    id: s.selected.model,
    name: s.selected.model,
    api,
    provider: providerId,
    baseUrl: s.baseUrl,
    reasoning: false,
    input: ['text'],
    cost: zeroCost,
    contextWindow: s.selected.contextWindow,
    maxTokens: s.maxTokens,
    // 兼容各家 OpenAI 中转：不用 developer 角色与 reasoning_effort
    compat: api === 'openai-completions' ? { supportsDeveloperRole: false, supportsReasoningEffort: false } : undefined,
  };
  const apiKey = s.apiKey;
  const provider = createProvider({
    id: providerId,
    name: s.selected.provider,
    baseUrl: s.baseUrl,
    auth: { apiKey: { name: providerId, resolve: async () => ({ auth: { apiKey } }) } },
    models: [model as never],
    api: (s.protocol === 'anthropic' ? anthropicMessagesApi() : openAICompletionsApi()) as never,
  });
  const models = createModels();
  models.setProvider(provider);
  const resolved = models.getModel(providerId, s.selected.model);
  if (!resolved) return null;
  return { models, model: resolved };
}
