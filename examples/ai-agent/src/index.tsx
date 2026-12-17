// AI 游戏库助手：类 Claude / Codex 桌面端的对话工作台。
// 模型适配与 agent 循环由打包进来的 pi（@earendil-works/pi-ai + pi-agent-core）负责，宿主只提供 fetch、ctx.* 等基础能力。
import type { Context } from 'lunabox';
import { ChatStore, type ChatSnapshot } from './chat';
import { ProviderSettings } from './components/ProviderSettings';
import { configSchema } from './model';
import { createChatDrawer, createChatPage } from './ui';

const DRAWER_ID = 'ai-agent-drawer';

let current: ChatStore | null = null;

export function apply(ctx: Context) {
  const store = new ChatStore(ctx);
  current = store;
  ctx.ui.slot('settings.section', {
    id: 'ai-providers',
    title: ctx.i18n.t('providers.title'),
    icon: 'cloud-outline',
    render: () => <ProviderSettings ctx={ctx} store={store} />,
  });
  ctx.config.define(configSchema(ctx));
  ctx.config.onChange(() => store.reloadSettings());
  ctx.effect(() => () => {
    store.abort();
    if (current === store) current = null;
  });

  ctx.ui.slot('sidebar.page', {
    id: 'ai-agent',
    title: ctx.i18n.t('chat.title'),
    icon: 'robot-happy',
    render: createChatPage(ctx, store),
  });

  ctx.ui.slot('workspace.drawer', {
    id: DRAWER_ID,
    title: ctx.i18n.t('chat.title'),
    icon: 'robot-happy',
    defaultWidth: 440,
    render: createChatDrawer(ctx, store),
  });

  ctx.ui.slot('library.toolbar', {
    id: 'ai-agent-organize',
    title: ctx.i18n.t('chat.organize'),
    icon: 'robot-happy',
    mode: 'batch',
    onPress: (payload?: { selectedGameIds?: string[] }) => {
      const ids = payload?.selectedGameIds || [];
      if (!ids.length) return;
      ctx.ui.openDrawer(DRAWER_ID);
      store.prefill(ctx.i18n.t('chat.selection', { count: ids.length, ids: ids.join(', ') }));
    },
  });
}

/**
 * 发送一条消息并等待这一轮结束，返回对话快照。供自动化测试与调试使用（插件运行时里调用）。
 */
export async function sendForTest(text: string): Promise<ChatSnapshot | null> {
  if (!current) return null;
  await current.send(text);
  return current.snapshot();
}
