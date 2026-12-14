import { Box, Button, Column, Icon, IconButton, Input, Row, Select, Text, Textarea, Tooltip, useState } from 'lunabox';
import type { Context } from 'lunabox';
import type { ChatStore } from '../chat';
import {
  DEFAULT_WINDOW, hostProvider, parseModels, pluginProviders, PROVIDERS_KEY, readSettings,
  validWindow, WINDOWS_KEY, type ModelOption, type Provider,
} from '../model';

type Draft = Omit<Provider, 'models'> & { models: string };

function endpointLabel(address: string) {
  try {
    const url = new URL(address);
    return url.origin + (url.pathname === '/' ? '' : url.pathname);
  } catch {
    return '请检查接口地址';
  }
}

export function ProviderSettings({ ctx, store }: { ctx: Context; store: ChatStore }) {
  const [host] = useState(() => hostProvider(ctx));
  const [providers, setProviders] = useState(() => pluginProviders(ctx, host));
  const [settings, setSettings] = useState(() => readSettings(ctx));
  const [draft, setDraft] = useState<Draft | null>(null);
  const [editGen, setEditGen] = useState(0);
  const [capacity, setCapacity] = useState<{ model: ModelOption; value: string } | null>(null);
  const capacityKey = 'context-window-' + editGen;

  function editCapacity(model: ModelOption) {
    setEditGen(n => n + 1);
    setCapacity({ model, value: String(model.contextWindow) });
  }

  function saveCapacity(values?: Record<string, string>) {
    if (!capacity) return;
    const raw = (values?.[capacityKey] ?? capacity.value).trim();
    const value = raw ? Number(raw) : DEFAULT_WINDOW;
    if (!validWindow(value) || (raw && !/^\d+$/.test(raw))) {
      ctx.ui.toast('请填写大于 4096 的整数，或留空恢复默认值。', 'error');
      return;
    }
    const windows = ctx.storage.get<Record<string, number>>(WINDOWS_KEY) ?? {};
    if (value === DEFAULT_WINDOW) delete windows[capacity.model.key];
    else windows[capacity.model.key] = value;
    ctx.storage.set(WINDOWS_KEY, windows);
    setCapacity(null);
    setSettings(readSettings(ctx));
    store.reloadSettings();
  }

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
    const nextSettings = readSettings(ctx);
    if (settings.defaultModel && nextSettings.options.some(o => o.key === settings.defaultModel?.key)) {
      store.setDefaultModel(settings.defaultModel.key);
    } else {
      store.reloadSettings();
    }
    setSettings(readSettings(ctx));
  }

  async function remove(p: Provider) {
    if (await ctx.ui.confirm({
      title: `移除供应商「${p.name}」？`, message: '该供应商的模型将从选择菜单中移除。会话记录会保留。',
      danger: true, confirmText: '移除', cancelText: '取消',
    })) commit(providers.filter(item => item.id !== p.id));
  }

  function chooseDefault(key: string) {
    store.setDefaultModel(key);
    setSettings(readSettings(ctx));
  }

  async function chooseAccess(mode: string) {
    await store.setDefaultFullAccess(mode === 'full');
    setSettings(readSettings(ctx));
  }

  const original = providers.find(p => p.id === draft?.id);
  const fields = {
    name: 'name-' + editGen,
    baseUrl: 'url-' + editGen,
    apiKey: 'key-' + editGen,
    models: 'models-' + editGen,
  };
  function save(values?: Record<string, string>) {
    if (!draft) return;
    const name = (values?.[fields.name] ?? draft.name).trim();
    const baseUrl = (values?.[fields.baseUrl] ?? draft.baseUrl).trim().replace(/\/+$/, '');
    const models = parseModels(values?.[fields.models] ?? draft.models);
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
    const apiKey = (values?.[fields.apiKey] ?? draft.apiKey).trim() || (original?.baseUrl === baseUrl ? original.apiKey : '');
    if (!apiKey && !(draft.id === 'legacy' && baseUrl === host.baseUrl && host.apiKey)) {
      return error('请为此接口填写 API Key');
    }
    if (!models.length) return error('请至少填写一个模型 ID');
    const provider = { id: draft.id || 'provider-' + Date.now().toString(36), name, protocol: draft.protocol, baseUrl, apiKey, models };
    commit(original ? providers.map(p => p.id === provider.id ? provider : p) : [...providers, provider]);
  }

  const { defaultModel, defaultFullAccess, options } = settings;
  const cards = host.apiKey ? [...providers, host] : providers;
  const close = () => setDraft(null);
  const modalProps = { modal: true, onClose: close, maxWidth: 560, label: '关闭供应商设置' };
  const saveProps = { inputKeys: Object.values(fields), onPress: save };
  return (
    <Column width="full" gap={12}>
      <Row width="full" gap={12} align="center">
        <Box grow={1} basis={0}>
          <Text text={`${cards.length} 个供应商 · ${options.length} 个可用模型`} size="sm" tone="muted" />
        </Box>
        <Button k="add-provider" label="添加供应商" icon="plus" variant="primary" size="sm" onPress={() => edit()} />
      </Row>
      {cards.map(p => {
        const isHost = p.id === 'host';
        const active = defaultModel?.providerId === p.id;
        const first = options.find(o => o.providerId === p.id);
        const protocol = p.protocol === 'anthropic' ? 'Anthropic' : 'OpenAI 兼容';
        return (
          <Row k={p.id} width="full" gap={12} align="center" paddingX={14} paddingY={12} radius={14}
            border borderColor={active ? 'primary' : 'cardBorder'}
            background={active ? 'primary@0.09' : 'text@0.035'}>
            <Box width={40} height={40} shrink={0} align="center" justify="center" radius={10}
              border borderColor="cardBorder" background="panelBg">
              {isHost ? <Icon name="robot-happy" size={21} color="accentText" /> : (
                <Text text={Array.from(p.name)[0].toUpperCase()} weight="semibold" size={19}
                  color={p.protocol === 'anthropic' ? 'warning' : 'accentText'} />
              )}
            </Box>
            <Column grow={1} basis={0} minWidth={0} gap={5}>
              <Row gap={8} align="center" width="full">
                <Box minWidth={0} shrink={1}>
                  <Text text={p.name} size={15} weight="semibold" tone="strong" maxLines={1} />
                </Box>
                <Box radius="full" border borderColor="cardBorder" paddingX={7} paddingY={2} shrink={0}>
                  <Text text={isHost ? 'LunaBox 设置' : protocol} size={11} tone="muted" wrap={false} />
                </Box>
              </Row>
              <Text text={endpointLabel(p.baseUrl)} size={12} tone="muted" maxLines={1} />
            </Column>
            {first ? (
              <Tooltip content="设置模型上下文窗口">
                <Row k={'windows-' + p.id} label={'设置上下文窗口 · ' + p.name} align="center" gap={6}
                  paddingX={8} paddingY={6} radius={8} hoverBackground="text@0.08"
                  onPress={() => editCapacity(active ? defaultModel : first)}>
                  <Text text={`${p.models.length} 个模型`} size={12} tone="muted" wrap={false} />
                  <Icon name="tune-variant" size={15} color="textMuted" />
                </Row>
              </Tooltip>
            ) : <Text text="缺少密钥" size={12} tone="warning" />}
            <Row gap={6} align="center" shrink={0}>
              <Box width={54} align="center" justify="center">
                {active ? (
                  <Row align="center" gap={5}>
                    <Box width={6} height={6} radius="full" background="primary" />
                    <Text text="默认" color="accentText" size={12} weight="medium" />
                  </Row>
                ) : (
                  <Tooltip content="将首个模型设为默认">
                    <IconButton k={'default-' + p.id} icon="star-outline" label={'设为默认 · ' + p.name}
                      disabled={!first} onPress={() => first && chooseDefault(first.key)} />
                  </Tooltip>
                )}
              </Box>
              {isHost ? (
                <Row width={60} justify="end">
                  <IconButton k="host-settings" icon="cog-outline" label="打开 AI 设置" onPress={() => ctx.ui.navigate('/settings')} />
                </Row>
              ) : (
                <Row gap={4} align="center">
                  <IconButton k={'edit-' + p.id} icon="pencil-outline" label={'编辑 ' + p.name} onPress={() => edit(p)} />
                  <IconButton k={'remove-' + p.id} icon="delete-outline" label={'移除 ' + p.name} onPress={() => void remove(p)} />
                </Row>
              )}
            </Row>
          </Row>
        );
      })}
      {!host.apiKey ? (
        <Row width="full" justify="between" align="center" gap={8}>
          <Box grow={1} basis={0}>
            <Text text="也可使用 LunaBox 设置中的 AI 服务。" size="sm" tone="muted" />
          </Box>
          <Button label="打开 AI 设置" size="sm" variant="ghost" onPress={() => ctx.ui.navigate('/settings')} />
        </Row>
      ) : null}
      <Box height={1} background="divider" width="full" marginY={6} />
      <Text text="新对话默认设置" size={15} weight="semibold" tone="strong" />
      <Row width="full" gap={16} align="start" wrap>
        <Column grow={2} basis={280} minWidth={0} gap={6}>
          <Text text="默认模型" size="sm" weight="medium" />
          <Select k="default-model" disabled={!options.length} value={defaultModel?.key}
            options={options.map(o => ({ value: o.key, label: o.provider + ' · ' + o.model }))}
            placeholder="请先添加供应商" onChange={chooseDefault} />
        </Column>
        <Column grow={1} basis={180} minWidth={0} gap={6}>
          <Text text="默认权限" size="sm" weight="medium" />
          <Select k="default-access" value={defaultFullAccess ? 'full' : 'ask'}
            options={[{ value: 'ask', label: '请求批准' }, { value: 'full', label: '完全访问' }]}
            onChange={mode => void chooseAccess(mode)} />
        </Column>
      </Row>
      <Text text={defaultFullAccess ? '新对话可自动修改游戏库、删除游戏记录并执行本地命令。'
        : '修改游戏库和执行命令前会请求批准。对话中的临时选择仅在该对话生效。'}
        size={12} tone={defaultFullAccess ? 'warning' : 'muted'} wrap />
      {capacity ? (
        <Box k="capacity-modal" {...{ ...modalProps, label: '关闭上下文设置', onClose: () => setCapacity(null) }}>
          <Column width="full" gap={10}>
            <Row width="full" align="center" justify="between" marginBottom={4}>
              <Text text="模型上下文窗口" size={19} weight="semibold" tone="strong" />
              <IconButton icon="close" label="关闭" onPress={() => setCapacity(null)} />
            </Row>
            <Text text={capacity.model.provider} size="sm" weight="medium" />
            <Select k="window-model" value={capacity.model.key}
              options={options.filter(o => o.providerId === capacity.model.providerId).map(o => ({ value: o.key, label: o.model }))}
              onChange={key => { const model = options.find(o => o.key === key); if (model) editCapacity(model); }} />
            <Text text="上下文容量 · Token" size="sm" weight="medium" />
            <Input k={capacityKey} value={capacity.value} placeholder={String(DEFAULT_WINDOW)}
              onChange={value => setCapacity({ ...capacity, value })} />
            <Text text={`按供应商公布的模型容量填写，留空恢复默认值 ${DEFAULT_WINDOW}。接近上限时，助手会自动整理早期对话。输入 /compact 可手动压缩。`}
              size={12} tone="muted" wrap />
            <Row justify="end" gap={8} width="full" marginTop={6}>
              <Button label="取消" variant="ghost" onPress={() => setCapacity(null)} />
              <Button k="save-capacity" label="保存" variant="primary" {...{ inputKeys: [capacityKey], onPress: saveCapacity }} />
            </Row>
          </Column>
        </Box>
      ) : null}
      {draft ? (
        <Box k={'provider-form-' + editGen} {...modalProps}>
          <Column width="full" gap={10}>
            <Row width="full" align="center" justify="between" marginBottom={4}>
              <Text text={original ? '编辑供应商' : '添加供应商'} size={19} weight="semibold" tone="strong" />
              <IconButton k="close-provider" icon="close" label="关闭" onPress={close} />
            </Row>
            <Row width="full" gap={14} wrap>
              <Column grow={1} basis={180} minWidth={0} gap={6}>
                <Text text="供应商名称" size="sm" weight="medium" />
                <Input k={fields.name} value={draft.name} placeholder="例如 DeepSeek" onChange={name => update({ name })} />
              </Column>
              <Column grow={1} basis={180} minWidth={0} gap={6}>
                <Text text="接口协议" size="sm" weight="medium" />
                <Select k="provider-protocol" value={draft.protocol} options={[
                  { value: 'openai', label: 'OpenAI 兼容' }, { value: 'anthropic', label: 'Anthropic' },
                ]} onChange={v => update({ protocol: v === 'anthropic' ? 'anthropic' : 'openai' })} />
              </Column>
            </Row>
            <Text text="API Base URL" size="sm" weight="medium" />
            <Input k={fields.baseUrl} value={draft.baseUrl}
              placeholder={draft.protocol === 'anthropic' ? 'https://api.anthropic.com' : 'https://api.openai.com/v1'}
              onChange={baseUrl => update({ baseUrl })} />
            <Text text="API Key" size="sm" weight="medium" />
            <Input k={fields.apiKey} password value=""
              placeholder={original?.baseUrl === draft.baseUrl && original.apiKey ? '留空保留原密钥'
                : draft.id === 'legacy' && draft.baseUrl === host.baseUrl && host.apiKey ? '留空使用宿主密钥' : '填写此供应商的密钥'}
              onChange={apiKey => update({ apiKey })} />
            <Text text="模型 ID · 每行一个，也可用逗号分隔" size="sm" weight="medium" />
            <Textarea k={fields.models} rows={3} value={draft.models}
              placeholder={draft.protocol === 'anthropic' ? 'claude-sonnet-4-5' : 'deepseek-chat, deepseek-reasoner'}
              onChange={models => update({ models })} />
            <Row justify="end" gap={8} width="full" marginTop={6}>
              <Button label="取消" variant="ghost" onPress={close} />
              <Button k="save-provider" label="保存供应商" variant="primary" {...saveProps} />
            </Row>
          </Column>
        </Box>
      ) : null}
    </Column>
  );
}
