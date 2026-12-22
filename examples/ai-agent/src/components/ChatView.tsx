// 对话主视图：组合顶部标题栏、可滚动消息流（含折叠加载与欢迎页）和底部悬浮输入卡片。
import { Box, Column, Row, ScrollArea, Text, useEffect, useRef, useState } from 'lunabox';
import type { Context } from 'lunabox';
import type { ChatStore, UndoMutation } from '../chat';
import { DS } from '../style';
import { ChatHeader } from './ChatHeader';
import { Composer } from './Composer';
import type { Menu } from './ComposerMenu';
import { ConfirmUndoModal } from './ConfirmUndoModal';
import { CHAT_COL_WIDTH, NODE_BUDGET, PAGE, useChat } from './hooks';
import { MessageView, estimateMessageCost } from './MessageView';
import type { DisclosureCtrl } from './ProcessTimeline';
import { Welcome } from './Welcome';

export function ChatView({
  ctx,
  store,
  compact = false,
  safeTop = 0,
}: {
  ctx: Context;
  store: ChatStore;
  compact?: boolean;
  safeTop?: number;
}) {
  const snap = useChat(store);
  useEffect(() => store.reloadSettings(), [store]);
  const [menu, setMenu] = useState<Menu | null>(null);
  useEffect(() => setMenu(null), [snap.activeId, snap.inputGen, snap.running]);
  const [visible, setVisible] = useState(PAGE);
  const [openMap, setOpenMap] = useState<Record<string, boolean>>({});
  const [now, setNow] = useState(() => Date.now());
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [undoPrompt, setUndoPrompt] = useState<{ messageId: string; mutations: UndoMutation[] } | null>(null);
  const [undoing, setUndoing] = useState(false);

  useEffect(() => {
    setVisible(PAGE);
    setOpenMap({});
    setCopiedId(null);
    setUndoPrompt(null);
  }, [snap.activeId]);

  useEffect(() => () => {
    if (copyTimer.current) clearTimeout(copyTimer.current);
  }, []);

  const handleRequestUndo = (messageId: string) => {
    if (snap.running || undoing) return;
    const mutations = store.collectMutationsFrom(messageId);
    if (!mutations.length) {
      void store.undoTo(messageId, { revertMutations: false });
      return;
    }
    setUndoPrompt({ messageId, mutations });
  };

  const handleRequestUndoFromAssistant = (assistantId: string) => {
    const userId = store.findTurnUserId(assistantId);
    if (userId) handleRequestUndo(userId);
  };

  const handleConfirmUndo = async (revert: boolean) => {
    if (!undoPrompt || undoing) return;
    setUndoing(true);
    try {
      await store.undoTo(undoPrompt.messageId, { revertMutations: revert });
    } finally {
      setUndoing(false);
      setUndoPrompt(null);
    }
  };

  const handleCopy = (id: string) => {
    void store.copyMessage(id).then((ok) => {
      if (!ok) return;
      if (copyTimer.current) clearTimeout(copyTimer.current);
      setCopiedId(id);
      copyTimer.current = setTimeout(() => {
        copyTimer.current = null;
        setCopiedId(null);
      }, 1500);
    });
  };

  useEffect(() => {
    if (!snap.running || snap.approval) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [snap.running, snap.approval]);

  const ctrl: DisclosureCtrl = {
    isOpen(key, defaultOpen) {
      return key in openMap ? openMap[key] : defaultOpen;
    },
    toggle(key, defaultOpen) {
      setOpenMap((prev) => ({
        ...prev,
        [key]: !(key in prev ? prev[key] : defaultOpen),
      }));
    },
  };

  const configured = !!snap.settings.selected;
  const msgs = snap.messages;

  // 从最新的消息往前取，直到条数或节点预算用完
  let start = msgs.length;
  let cost = 0;
  while (start > 0 && msgs.length - start < visible) {
    const idx = start - 1;
    const isLatest = idx === msgs.length - 1;
    const next = cost + estimateMessageCost(msgs[idx], isLatest, ctrl);
    if (next > NODE_BUDGET && start < msgs.length) break;
    cost = next;
    start--;
  }
  const shown = msgs.slice(start);
  const hidden = start;
  const budgetFull = hidden > 0 && msgs.length - start < visible;

  return (
    <Column gap={0} height="full" width="full" padding={compact ? 'sm' : 'none'}>
      <ChatHeader ctx={ctx} store={store} snap={snap} compact={compact} safeTop={safeTop} />

      <ScrollArea
        k={`chat-${snap.activeId}`}
        grow={1}
        autoScrollBottom={true}
        gap={0}
        padding={compact ? 'sm' : 'none'}
      >
        <Box width="full" paddingX={compact ? 0 : 24} paddingY={compact ? 0 : 12}>
          <Column
            width="full"
            maxWidth={compact ? undefined : CHAT_COL_WIDTH}
            centerX={!compact}
            gap={20}
            paddingY={compact ? 'xs' : 'sm'}
          >
            {hidden > 0 && budgetFull ? (
              <Row justify="center" width="full">
                <Box background={DS.loadEarlierBg} radius={8} paddingX={12} paddingY={4}>
                  <Text
                    text={ctx.i18n.t('chat.folded', { count: hidden })}
                    size={12}
                    color={DS.inkTertiary}
                  />
                </Box>
              </Row>
            ) : hidden > 0 ? (
              <Row justify="center" width="full">
                <Box
                  k="load-earlier"
                  background={DS.loadEarlierBg}
                  hoverBackground={DS.pillHoverBg}
                  radius={8}
                  paddingX={12}
                  paddingY={5}
                  label={ctx.i18n.t('chat.older')}
                  onPress={() => setVisible(visible + PAGE)}
                >
                  <Text
                    text={ctx.i18n.t('chat.load', { count: Math.min(hidden, PAGE) })}
                    size={12}
                    color={DS.inkSecondary}
                    wrap={false}
                  />
                </Box>
              </Row>
            ) : null}

            {msgs.length === 0 ? <Welcome ctx={ctx} store={store} configured={configured} fullAccess={snap.fullAccess} /> : null}

            {shown.map((m, i) => (
              <MessageView
                ctx={ctx}
                store={store}
                msg={m}
                isLast={i === shown.length - 1}
                running={snap.running}
                compact={compact}
                now={now}
                ctrl={ctrl}
                copied={copiedId === m.id}
                onCopy={() => handleCopy(m.id)}
                onRequestUndo={handleRequestUndo}
                onRequestUndoFromAssistant={handleRequestUndoFromAssistant}
              />
            ))}
          </Column>
        </Box>
      </ScrollArea>

      {menu ? <Box k="dismiss-menu" position="absolute" inset={0} label={ctx.i18n.t('chat.closeMenu')} onPress={() => setMenu(null)} /> : null}
      {undoPrompt ? (
        <ConfirmUndoModal
          ctx={ctx}
          messageId={undoPrompt.messageId}
          mutations={undoPrompt.mutations}
          busy={undoing}
          onCancel={() => setUndoPrompt(null)}
          onConfirm={(revert) => void handleConfirmUndo(revert)}
        />
      ) : null}
      <Composer ctx={ctx} store={store} snap={snap} compact={compact} menu={menu} setMenu={setMenu} />
    </Column>
  );
}
