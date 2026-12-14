import { Box, Button, Column, IconButton, Input, Row, Select, Text, Textarea, useState } from 'lunabox';
import type { Context } from 'lunabox';
import type { ChatStore } from '../chat';
import { hostProvider, parseModels, pluginProviders, PROVIDERS_KEY, type Provider } from '../model';
import { DS } from '../style';

type Draft = Omit<Provider, 'models'> & { models: string };

export function ProviderSettings({ ctx, store }: { ctx: Context; store: ChatStore }) {
  const host = hostProvider(ctx);
  const [providers, setProviders] = useState(() => pluginProviders(ctx, host));
  const [draft, setDraft] = useState<Draft | null>(null);
  const [editGen, setEditGen] = useState(0);
  const update = (patch: Partial<Draft>) => setDraft(current => current && { ...current, ...patch });

  function edit(p?: Provider) {
    setEditGen(n => n + 1);
    setDraft({
      id: p?.id ?? '', name: p?.name ?? '', protocol: p?.protocol ?? 'openai',
      baseUrl: p?.baseUrl ?? '', apiKey: '', models: p?.models.join('\n') ?? '',
    });
  }

  function commit(next: Provider[]) {
    ctx.storage.set(PROVIDERS_KEY, next);
    setProviders(next);
    setDraft(null);
    store.reloadSettings();
  }

  async function remove(p: Provider) {
    if (await ctx.ui.confirm({
      title: `移除供应商「${p.name}」？`, message: '该供应商的模型将从选择菜单中移除。会话记录会保留。',
      danger: true, confirmText: '移除', cancelText: '取消',
    })) commit(providers.filter(item => item.id !== p.id));
  }

  const original = providers.find(p => p.id === draft?.id);
  function save() {
    if (!draft) return;
    const name = draft.name.trim();
    const baseUrl = draft.baseUrl.trim().replace(/\/+$/, '');
    const models = parseModels(draft.models);
    const error = (msg: string) => ctx.ui.toast(msg, 'error');
    if (!name) return error('请填写供应商名称');
    if (providers.some(p => p.id !== draft.id && p.name.toLowerCase() === name.toLowerCase())) {
      return error('这个供应商名称正在使用，请换一个名称');
    }
    try {
      const url = new URL(baseUrl);
      if (!/^https?:$/.test(url.protocol) || !url.hostname || url.username || url.password || url.search || url.hash) throw new Error();
    } catch {
      return error('请填写有效的 HTTP 或 HTTPS 接口地址，密钥请填入 API Key');
    }
    const apiKey = draft.apiKey.trim() || (original?.baseUrl === baseUrl ? original.apiKey : '');
    if (!apiKey && !(draft.id === 'legacy' && baseUrl === host.baseUrl && host.apiKey)) {
      return error('请为此接口填写 API Key');
    }
    if (!models.length) return error('请至少填写一个模型 ID');
    const provider = { id: draft.id || 'provider-' + Date.now().toString(36), name, protocol: draft.protocol, baseUrl, apiKey, models };
    commit(original ? providers.map(p => p.id === provider.id ? provider : p) : [...providers, provider]);
  }

  return (
    <Column width="full" gap={12}>
      <Row width="full" gap={12} align="center">
        <Box grow={1} basis={0}>
          <Text text="每个供应商可配置多个模型。在对话输入框右下角切换模型。" size="sm" tone="muted" />
        </Box>
        <Button k="add-provider" label="添加供应商" icon="plus" size="sm" disabled={!!draft} onPress={() => edit()} />
      </Row>
      {providers.map(p => (
        <Row k={p.id} width="full" gap={8} align="center" paddingY={4}>
          <Column grow={1} basis={0} minWidth={0} gap={4}>
            <Row gap={8} align="center" wrap>
              <Text text={p.name} size="sm" weight="medium" />
              <Text text={p.protocol === 'anthropic' ? 'Anthropic' : 'OpenAI 兼容'} size="xs" tone="muted" />
            </Row>
            <Text text={p.models.join(' · ')} size="xs" tone="muted" wrap />
            {!p.apiKey && (p.baseUrl !== host.baseUrl || !host.apiKey)
              ? <Text text="请编辑供应商并填写 API Key" color={DS.warning} size="xs" /> : null}
          </Column>
          <IconButton k={'edit-' + p.id} icon="pencil-outline" label={'编辑 ' + p.name} disabled={!!draft} onPress={() => edit(p)} />
          <IconButton k={'remove-' + p.id} icon="delete-outline" label={'移除 ' + p.name} disabled={!!draft} onPress={() => void remove(p)} />
        </Row>
      ))}
      {draft ? (
        <Column k={'provider-form-' + editGen} gap={8} width="full" paddingY={8}>
          <Text text={original ? '编辑供应商' : '新供应商'} weight="semibold" />
          <Text text="供应商名称" size="sm" />
          <Input k={'name-' + editGen} value={draft.name} placeholder="例如 DeepSeek" onChange={name => update({ name })} />
          <Text text="接口协议" size="sm" />
          <Select k="provider-protocol" value={draft.protocol} options={[
            { value: 'openai', label: 'OpenAI 兼容' }, { value: 'anthropic', label: 'Anthropic' },
          ]} onChange={v => update({ protocol: v === 'anthropic' ? 'anthropic' : 'openai' })} />
          <Text text="API Base URL" size="sm" />
          <Input k={'url-' + editGen} value={draft.baseUrl}
            placeholder={draft.protocol === 'anthropic' ? 'https://api.anthropic.com' : 'https://api.openai.com/v1'}
            onChange={baseUrl => update({ baseUrl })} />
          <Text text="API Key" size="sm" />
          <Input k={'key-' + editGen} password value={draft.apiKey}
            placeholder={original?.baseUrl === draft.baseUrl && original.apiKey ? '留空保留原密钥'
              : draft.id === 'legacy' && draft.baseUrl === host.baseUrl && host.apiKey ? '留空使用宿主密钥' : '填写此供应商的密钥'}
            onChange={apiKey => update({ apiKey })} />
          <Text text="模型 ID · 每行一个，也可用逗号分隔" size="sm" />
          <Textarea k={'models-' + editGen} rows={3} value={draft.models}
            placeholder={draft.protocol === 'anthropic' ? 'claude-sonnet-4-5' : 'deepseek-chat, deepseek-reasoner'}
            onChange={models => update({ models })} />
          <Row justify="end" gap={8} width="full">
            <Button label="取消" variant="ghost" onPress={() => setDraft(null)} />
            <Button k="save-provider" label="保存供应商" variant="primary" onPress={save} />
          </Row>
        </Column>
      ) : null}
      <Row width="full" gap={8} align="center">
        <Box grow={1} basis={0} minWidth={0}>
          <Text text={host.apiKey ? `来自 LunaBox 设置 · ${host.name} · ${host.models[0]}` : '也可使用 LunaBox 的 AI 设置'}
            size="xs" tone="muted" maxLines={1} />
        </Box>
        <Button label="打开 AI 设置" variant="ghost" size="sm" onPress={() => ctx.ui.navigate('/settings')} />
      </Row>
    </Column>
  );
}
