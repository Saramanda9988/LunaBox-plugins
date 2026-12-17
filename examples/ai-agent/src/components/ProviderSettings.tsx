import { Box, Button, Column, Icon, IconButton, Input, Row, Select, Text, Textarea, Tooltip, useState } from 'lunabox';
import type { Context } from 'lunabox';
import type { ChatStore } from '../chat';
import {
  DEFAULT_WINDOW, hostProvider, parseModels, pluginProviders, PROVIDERS_KEY, readSettings,
  validWindow, WINDOWS_KEY, type ModelOption, type Provider,
} from '../model';

type Draft = Omit<Provider, 'models'> & { models: string };

function endpointLabel(ctx: Context, address: string) {
  try {
    const url = new URL(address);
    return url.origin + (url.pathname === '/' ? '' : url.pathname);
  } catch {
    return ctx.i18n.t('providers.invalidUrl');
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
      ctx.ui.toast(ctx.i18n.t('providers.invalidWindow'), 'error');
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
      title: ctx.i18n.t('providers.confirmRemove', { name: p.name }), message: ctx.i18n.t('providers.removeHint'),
      danger: true, confirmText: ctx.i18n.t('providers.remove'), cancelText: ctx.i18n.t('common.cancel'),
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
    if (!name) return error(ctx.i18n.t('providers.needName'));
    if (providers.some(p => p.id !== draft.id && p.name.toLowerCase() === name.toLowerCase())) {
      return error(ctx.i18n.t('providers.duplicate'));
    }
    try {
      const url = new URL(baseUrl);
      if (!/^https?:$/.test(url.protocol) || !url.hostname || url.username || url.password || url.search || url.hash) throw new Error();
    } catch {
      return error(ctx.i18n.t('providers.needUrl'));
    }
    const apiKey = (values?.[fields.apiKey] ?? draft.apiKey).trim() || (original?.baseUrl === baseUrl ? original.apiKey : '');
    if (!apiKey && !(draft.id === 'legacy' && baseUrl === host.baseUrl && host.apiKey)) {
      return error(ctx.i18n.t('providers.needKey'));
    }
    if (!models.length) return error(ctx.i18n.t('providers.needModels'));
    const provider = { id: draft.id || 'provider-' + Date.now().toString(36), name, protocol: draft.protocol, baseUrl, apiKey, models };
    commit(original ? providers.map(p => p.id === provider.id ? provider : p) : [...providers, provider]);
  }

  const { defaultModel, defaultFullAccess, options } = settings;
  const cards = host.apiKey ? [...providers, host] : providers;
  const close = () => setDraft(null);
  const modalProps = { modal: true, onClose: close, maxWidth: 560, label: ctx.i18n.t('providers.close') };
  const saveProps = { inputKeys: Object.values(fields), onPress: save };
  return (
    <Column width="full" gap={12}>
      <Row width="full" gap={12} align="center">
        <Box grow={1} basis={0}>
          <Text text={ctx.i18n.t('providers.summary', { providers: cards.length, models: options.length })} size="sm" tone="muted" />
        </Box>
        <Button k="add-provider" label={ctx.i18n.t('providers.add')} icon="plus" variant="primary" size="sm" onPress={() => edit()} />
      </Row>
      {cards.map(p => {
        const isHost = p.id === 'host';
        const active = defaultModel?.providerId === p.id;
        const first = options.find(o => o.providerId === p.id);
        const protocol = p.protocol === 'anthropic' ? ctx.i18n.t('providers.anthropic') : ctx.i18n.t('providers.compatible');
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
                  <Text text={isHost ? ctx.i18n.t('providers.host') : protocol} size={11} tone="muted" wrap={false} />
                </Box>
              </Row>
              <Text text={endpointLabel(ctx, p.baseUrl)} size={12} tone="muted" maxLines={1} />
            </Column>
            {first ? (
              <Tooltip content={ctx.i18n.t('providers.setWindow')}>
                <Row k={'windows-' + p.id} label={ctx.i18n.t('providers.windowFor', { name: p.name })} align="center" gap={6}
                  paddingX={8} paddingY={6} radius={8} hoverBackground="text@0.08"
                  onPress={() => editCapacity(active ? defaultModel : first)}>
                  <Text text={ctx.i18n.t('providers.models', { count: p.models.length })} size={12} tone="muted" wrap={false} />
                  <Icon name="tune-variant" size={15} color="textMuted" />
                </Row>
              </Tooltip>
            ) : <Text text={ctx.i18n.t('providers.noKey')} size={12} tone="warning" />}
            <Row gap={6} align="center" shrink={0}>
              <Box width={54} align="center" justify="center">
                {active ? (
                  <Row align="center" gap={5}>
                    <Box width={6} height={6} radius="full" background="primary" />
                    <Text text={ctx.i18n.t('providers.default')} color="accentText" size={12} weight="medium" />
                  </Row>
                ) : (
                  <Tooltip content={ctx.i18n.t('providers.setDefault')}>
                    <IconButton k={'default-' + p.id} icon="star-outline" label={ctx.i18n.t('providers.defaultFor', { name: p.name })}
                      disabled={!first} onPress={() => first && chooseDefault(first.key)} />
                  </Tooltip>
                )}
              </Box>
              {isHost ? (
                <Row width={60} justify="end">
                  <IconButton k="host-settings" icon="cog-outline" label={ctx.i18n.t('providers.openAI')} onPress={() => ctx.ui.navigate('/settings')} />
                </Row>
              ) : (
                <Row gap={4} align="center">
                  <IconButton k={'edit-' + p.id} icon="pencil-outline" label={ctx.i18n.t('providers.editName', { name: p.name })} onPress={() => edit(p)} />
                  <IconButton k={'remove-' + p.id} icon="delete-outline" label={ctx.i18n.t('providers.removeName', { name: p.name })} onPress={() => void remove(p)} />
                </Row>
              )}
            </Row>
          </Row>
        );
      })}
      {!host.apiKey ? (
        <Row width="full" justify="between" align="center" gap={8}>
          <Box grow={1} basis={0}>
            <Text text={ctx.i18n.t('providers.hint')} size="sm" tone="muted" />
          </Box>
          <Button label={ctx.i18n.t('providers.openAI')} size="sm" variant="ghost" onPress={() => ctx.ui.navigate('/settings')} />
        </Row>
      ) : null}
      <Box height={1} background="divider" width="full" marginY={6} />
      <Text text={ctx.i18n.t('providers.defaults')} size={15} weight="semibold" tone="strong" />
      <Row width="full" gap={16} align="start" wrap>
        <Column grow={2} basis={280} minWidth={0} gap={6}>
          <Text text={ctx.i18n.t('providers.model')} size="sm" weight="medium" />
          <Select k="default-model" disabled={!options.length} value={defaultModel?.key}
            options={options.map(o => ({ value: o.key, label: o.provider + ' · ' + o.model }))}
            placeholder={ctx.i18n.t('providers.empty')} onChange={chooseDefault} />
        </Column>
        <Column grow={1} basis={180} minWidth={0} gap={6}>
          <Text text={ctx.i18n.t('providers.access')} size="sm" weight="medium" />
          <Select k="default-access" value={defaultFullAccess ? 'full' : 'ask'}
            options={[{ value: 'ask', label: ctx.i18n.t('access.ask') }, { value: 'full', label: ctx.i18n.t('access.full') }]}
            onChange={mode => void chooseAccess(mode)} />
        </Column>
      </Row>
      <Text text={defaultFullAccess ? ctx.i18n.t('access.fullHint')
        : ctx.i18n.t('access.askHint')}
        size={12} tone={defaultFullAccess ? 'warning' : 'muted'} wrap />
      {capacity ? (
        <Box k="capacity-modal" {...{ ...modalProps, label: ctx.i18n.t('providers.closeWindow'), onClose: () => setCapacity(null) }}>
          <Column width="full" gap={10}>
            <Row width="full" align="center" justify="between" marginBottom={4}>
              <Text text={ctx.i18n.t('providers.window')} size={19} weight="semibold" tone="strong" />
              <IconButton icon="close" label={ctx.i18n.t('common.close')} onPress={() => setCapacity(null)} />
            </Row>
            <Text text={capacity.model.provider} size="sm" weight="medium" />
            <Select k="window-model" value={capacity.model.key}
              options={options.filter(o => o.providerId === capacity.model.providerId).map(o => ({ value: o.key, label: o.model }))}
              onChange={key => { const model = options.find(o => o.key === key); if (model) editCapacity(model); }} />
            <Text text={ctx.i18n.t('providers.capacity')} size="sm" weight="medium" />
            <Input k={capacityKey} value={capacity.value} placeholder={String(DEFAULT_WINDOW)}
              onChange={value => setCapacity({ ...capacity, value })} />
            <Text text={ctx.i18n.t('providers.capacityHint', { limit: DEFAULT_WINDOW })}
              size={12} tone="muted" wrap />
            <Row justify="end" gap={8} width="full" marginTop={6}>
              <Button label={ctx.i18n.t('common.cancel')} variant="ghost" onPress={() => setCapacity(null)} />
              <Button k="save-capacity" label={ctx.i18n.t('common.save')} variant="primary" {...{ inputKeys: [capacityKey], onPress: saveCapacity }} />
            </Row>
          </Column>
        </Box>
      ) : null}
      {draft ? (
        <Box k={'provider-form-' + editGen} {...modalProps}>
          <Column width="full" gap={10}>
            <Row width="full" align="center" justify="between" marginBottom={4}>
              <Text text={original ? ctx.i18n.t('providers.edit') : ctx.i18n.t('providers.add')} size={19} weight="semibold" tone="strong" />
              <IconButton k="close-provider" icon="close" label={ctx.i18n.t('common.close')} onPress={close} />
            </Row>
            <Row width="full" gap={14} wrap>
              <Column grow={1} basis={180} minWidth={0} gap={6}>
                <Text text={ctx.i18n.t('providers.name')} size="sm" weight="medium" />
                <Input k={fields.name} value={draft.name} placeholder={ctx.i18n.t('providers.example')} onChange={name => update({ name })} />
              </Column>
              <Column grow={1} basis={180} minWidth={0} gap={6}>
                <Text text={ctx.i18n.t('providers.protocol')} size="sm" weight="medium" />
                <Select k="provider-protocol" value={draft.protocol} options={[
                  { value: 'openai', label: ctx.i18n.t('providers.compatible') }, { value: 'anthropic', label: ctx.i18n.t('providers.anthropic') },
                ]} onChange={v => update({ protocol: v === 'anthropic' ? 'anthropic' : 'openai' })} />
              </Column>
            </Row>
            <Text text={ctx.i18n.t('providers.baseUrl')} size="sm" weight="medium" />
            <Input k={fields.baseUrl} value={draft.baseUrl}
              placeholder={draft.protocol === 'anthropic' ? ctx.i18n.t('providers.anthropicUrl') : ctx.i18n.t('providers.openaiUrl')}
              onChange={baseUrl => update({ baseUrl })} />
            <Text text={ctx.i18n.t('providers.key')} size="sm" weight="medium" />
            <Input k={fields.apiKey} password value=""
              placeholder={original?.baseUrl === draft.baseUrl && original.apiKey ? ctx.i18n.t('providers.keepKey')
                : draft.id === 'legacy' && draft.baseUrl === host.baseUrl && host.apiKey ? ctx.i18n.t('providers.hostKey') : ctx.i18n.t('providers.enterKey')}
              onChange={apiKey => update({ apiKey })} />
            <Text text={ctx.i18n.t('providers.ids')} size="sm" weight="medium" />
            <Textarea k={fields.models} rows={3} value={draft.models}
              placeholder={draft.protocol === 'anthropic' ? ctx.i18n.t('providers.claudeId') : ctx.i18n.t('providers.deepseekIds')}
              onChange={models => update({ models })} />
            <Row justify="end" gap={8} width="full" marginTop={6}>
              <Button label={ctx.i18n.t('common.cancel')} variant="ghost" onPress={close} />
              <Button k="save-provider" label={ctx.i18n.t('providers.save')} variant="primary" {...saveProps} />
            </Row>
          </Column>
        </Box>
      ) : null}
    </Column>
  );
}
