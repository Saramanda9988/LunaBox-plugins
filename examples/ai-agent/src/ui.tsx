// DeepSeek Harness 风格对话工作台：侧边栏整页（左侧会话栏 + 居中对话视图 + 悬浮输入卡片 + 底部指标栏）
// 与右侧抽屉（紧凑版对话视图）共用 ChatView。
import {
  Box,
  Button,
  Column,
  DropdownMenu,
  Empty,
  Icon,
  IconButton,
  Input,
  Markdown,
  Progress,
  Row,
  ScrollArea,
  Select,
  Text,
  Textarea,
  useEffect,
  useState,
} from 'lunabox';
import type { Context } from 'lunabox';
import type { ChatSnapshot, ChatStore, UIMessage } from './chat';
import { modelLabel } from './model';
import { ProcessGroupSection, TurnProcessHeader, segmentBlocks, type DisclosureCtrl } from './process-rows';
import { DS, formatRelativeTime, formatTokens } from './style';
import { clip } from './tools';

/** 一次最多渲染多少条消息 */
const PAGE = 24;
/** 描述树最多 2000 个节点：按估算节点数给消息列表留出预算 */
const NODE_BUDGET = 1400;
/** Markdown 单个字符串上限 64 KiB，留余量 */
const MAX_TEXT = 60000;
/** 居中对话列宽（与 DeepSeek Harness --dsh-chat-content-width 748px 一致） */
const CHAT_COL_WIDTH = 748;
/** 悬浮输入卡片宽（比对话列宽多 16px，与 DeepSeek Harness 一致） */
const COMPOSER_WIDTH = 764;

const SUGGESTIONS = [
  '列出我正在玩和最近玩过的游戏',
  '帮我把「想玩」的游戏按题材整理到收藏夹，先给我看方案',
  '帮我给没有标签的游戏补上标签',
  '根据官网把一个新游戏加入游戏库：',
];

function useChat(store: ChatStore): ChatSnapshot {
  const [, setTick] = useState(0);
  useEffect(() => store.subscribe(() => setTick((n) => n + 1)), []);
  return store.snapshot();
}

function estimateMessageCost(msg: UIMessage, isLatest: boolean, ctrl: DisclosureCtrl): number {
  if (msg.role === 'user') return 4;
  const segments = segmentBlocks(msg);
  const hasProcess = segments.some((s) => s.kind === 'process');
  const turnKey = `${msg.id}-turn`;
  const turnDefaultOpen = !!msg.streaming || isLatest;
  const turnOpen = !hasProcess || ctrl.isOpen(turnKey, turnDefaultOpen);

  let cost = hasProcess ? 8 : 3;
  for (const seg of segments) {
    if (seg.kind === 'text') {
      cost += 2;
      continue;
    }
    if (!turnOpen) continue;
    const groupOpen = ctrl.isOpen(seg.id, turnDefaultOpen);
    cost += 5;
    if (!groupOpen) continue;
    const count = Math.min(seg.items.length, 40);
    for (let i = 0; i < count; i++) {
      const item = seg.items[i];
      const rowKey = `${seg.id}-r${item.index}`;
      const rowOpen = ctrl.isOpen(rowKey, false);
      cost += rowOpen ? 22 : 8;
    }
  }
  return cost;
}

function AssistantMessage({
  store,
  msg,
  isLast,
  running,
  now,
  ctrl,
}: {
  store: ChatStore;
  msg: UIMessage;
  isLast: boolean;
  running: boolean;
  now: number;
  ctrl: DisclosureCtrl;
}) {
  const segments = segmentBlocks(msg);
  const hasProcess = segments.some((s) => s.kind === 'process');
  const turnKey = `${msg.id}-turn`;
  const defaultOpen = !!msg.streaming || isLast;
  const turnOpen = ctrl.isOpen(turnKey, defaultOpen);
  const lastSegIdx = segments.length - 1;
  const empty = segments.length === 0;

  return (
    <Column k={msg.id} width="full" gap={10}>
      {hasProcess ? (
        <TurnProcessHeader
          msg={msg}
          now={now}
          open={turnOpen}
          onToggle={() => ctrl.toggle(turnKey, defaultOpen)}
        />
      ) : null}

      {segments.map((seg, segIdx) => {
        if (seg.kind === 'process') {
          if (!turnOpen) return null;
          return (
            <ProcessGroupSection
              groupId={seg.id}
              items={seg.items}
              streaming={!!msg.streaming}
              isLastBlockInMsg={segIdx === lastSegIdx}
              defaultOpen={defaultOpen}
              ctrl={ctrl}
            />
          );
        }
        const streaming = !!msg.streaming && segIdx === lastSegIdx;
        return (
          <Box k={`${msg.id}-t${seg.index}`} width="full" paddingTop={hasProcess ? 2 : 0}>
            <Markdown k={`${msg.id}-md-${seg.index}`} content={clip(seg.text, MAX_TEXT)} streaming={streaming} />
          </Box>
        );
      })}

      {msg.streaming && empty ? (
        <Row gap={8} align="center" paddingY={4}>
          <Progress k={`${msg.id}-init-spin`} indeterminate={true} />
          <Text text="正在思考…" size={13} color={DS.accentText} />
        </Row>
      ) : null}

      {msg.error ? (
        <Row
          k={`${msg.id}-err`}
          width="full"
          gap={8}
          align="center"
          wrap={true}
          paddingX={12}
          paddingY={8}
          radius={10}
          background={DS.errorSoft}
          border={true}
          borderColor={DS.borderSubtle}
        >
          <Icon name="alert-circle-outline" size={15} color={DS.error} />
          <Box grow={1} basis={0} minWidth={0}>
            <Text text={clip(msg.error, 2000)} size={13} color={DS.error} selectable={true} />
          </Box>
          {isLast && !running ? (
            <Button
              k={`${msg.id}-retry`}
              label="重试"
              icon="refresh"
              size="sm"
              variant="ghost"
              onPress={() => store.retry()}
            />
          ) : null}
        </Row>
      ) : null}
    </Column>
  );
}

function MessageView({
  store,
  msg,
  isLast,
  running,
  compact,
  now,
  ctrl,
}: {
  store: ChatStore;
  msg: UIMessage;
  isLast: boolean;
  running: boolean;
  compact: boolean;
  now: number;
  ctrl: DisclosureCtrl;
}) {
  if (msg.role === 'user') {
    const text = msg.blocks.map((b) => (b.kind === 'text' ? b.text : '')).join('');
    return (
      <Row k={msg.id} justify="end" width="full">
        <Box
          maxWidth={compact ? 320 : 525}
          background={DS.userBubbleBg}
          radius={18}
          paddingX={16}
          paddingY={10}
        >
          <Text text={clip(text, MAX_TEXT)} size={14} lineHeight={22} color={DS.inkPrimary} selectable={true} />
        </Box>
      </Row>
    );
  }
  return <AssistantMessage store={store} msg={msg} isLast={isLast} running={running} now={now} ctrl={ctrl} />;
}

function Welcome({ ctx, store, configured }: { ctx: Context; store: ChatStore; configured: boolean }) {
  if (!configured) {
    return (
      <Column gap="md" align="center" paddingY="xl" width="full">
        <Empty
          icon="robot-happy"
          title="还没有配置 AI 服务"
          description="在「设置 → AI」填写 API Key，或在本插件的设置里单独配置 OpenAI 兼容 / Anthropic 接口。"
        />
        <Row gap="sm">
          <Button
            k="go-settings"
            label="打开 AI 设置"
            icon="cog-outline"
            variant="primary"
            onPress={() => ctx.ui.navigate('/settings')}
          />
          <Button
            k="go-plugin"
            label="插件设置"
            icon="application-cog"
            onPress={() => ctx.ui.navigate('/plugins/example-ai-agent')}
          />
        </Row>
      </Column>
    );
  }
  return (
    <Column gap={20} align="center" paddingY={32} width="full">
      <Column gap={6} align="center">
        <Box
          width={44}
          height={44}
          radius={14}
          background={DS.accentSoft}
          align="center"
          justify="center"
          marginBottom={4}
        >
          <Icon name="robot-happy" size={24} color={DS.accentText} />
        </Box>
        <Text text="有什么可以帮你整理的？" size={20} weight="semibold" color={DS.inkPrimary} />
        <Text
          text="查询与整理本地游戏库、从元数据源或官网抓取信息入库，敏感操作执行前都会先征求确认。"
          size={13}
          color={DS.inkTertiary}
        />
      </Column>
      <Column gap={8} width="full" maxWidth={540}>
        {SUGGESTIONS.map((s, i) => (
          <Row
            k={`suggest-${i}`}
            width="full"
            background={DS.detailCardBg}
            hoverBackground={DS.hoverBg}
            border={true}
            borderColor={DS.borderSubtle}
            radius={12}
            paddingX={14}
            paddingY={10}
            gap={10}
            align="center"
            label={s}
            onPress={() => (s.endsWith('：') ? store.prefill(s) : void store.send(s))}
          >
            <Icon name="arrow-right" size={14} color={DS.inkCaption} />
            <Box grow={1} basis={0} minWidth={0}>
              <Text text={s} size={13} color={DS.inkSecondary} maxLines={1} />
            </Box>
          </Row>
        ))}
      </Column>
    </Column>
  );
}

/** 底部遥测指标栏（复刻 DeepSeek Harness：turns/steps · total tok · Cache hit % · context %） */
function StatusStrip({ snap, compact }: { snap: ChatSnapshot; compact: boolean }) {
  const { stats } = snap;
  const cacheHitPct = stats.totalInput > 0 && stats.cacheRead > 0 ? Math.round((stats.cacheRead / stats.totalInput) * 100) : 0;
  const ctxPct =
    stats.lastContextTokens > 0 && stats.contextWindow > 0
      ? Math.min(100, Math.max(1, Math.round((stats.lastContextTokens / stats.contextWindow) * 100)))
      : 0;

  if (stats.turns === 0) {
    return (
      <Row width="full" justify="center" align="center" gap={12} paddingY={2}>
        <Text text="Ctrl / ⌘ + Enter 发送" size={11} color={DS.inkCaption} />
      </Row>
    );
  }

  return (
    <Row width="full" justify="center" align="center" gap={compact ? 10 : 16} wrap={true} paddingY={2}>
      <Row gap={4} align="center">
        <Icon name="clock-outline" size={12} color={DS.inkCaption} />
        <Text text={`${stats.turns} 轮 ${stats.steps} 步`} size={11} color={DS.inkCaption} wrap={false} />
      </Row>
      {stats.totalTokens > 0 ? (
        <Row gap={4} align="center">
          <Icon name="layers-triple-outline" size={12} color={DS.inkCaption} />
          <Text
            text={
              cacheHitPct > 0
                ? `${formatTokens(stats.totalTokens)} tok · 缓存命中 ${cacheHitPct}%`
                : `${formatTokens(stats.totalTokens)} tok`
            }
            size={11}
            color={DS.inkCaption}
            wrap={false}
          />
        </Row>
      ) : null}
      {ctxPct > 0 ? (
        <Row gap={4} align="center">
          <Icon name="circle-outline" size={12} color={DS.inkCaption} />
          <Text text={`${ctxPct}%`} size={11} color={DS.inkCaption} wrap={false} />
        </Row>
      ) : null}
    </Row>
  );
}

/** 悬浮圆角输入卡片（复刻 DeepSeek Harness InputBar：无边框透明输入框融入整体卡片） */
function Composer({
  ctx,
  store,
  snap,
  compact,
}: {
  ctx: Context;
  store: ChatStore;
  snap: ChatSnapshot;
  compact: boolean;
}) {
  // 输入内容由宿主保存：value 只在预填或发送后变化，打字时不回写，避免覆盖正在输入的文字；
  // 发送或预填时用新的 k 重建输入框，清掉宿主侧的输入状态。
  const [text, setText] = useState(snap.draft);
  useEffect(() => setText(snap.draft), [snap.inputGen]);

  const send = (value?: string) => {
    const v = (value ?? text).trim();
    if (!v || snap.running) return;
    void store.send(v);
  };

  const canSend = !!text.trim() && !snap.running;
  const protoTag = snap.settings.protocol === 'anthropic' ? 'Anthropic' : 'OpenAI';
  const modeLabel = snap.settings.confirmWrites ? '确认模式' : '自动写入';

  return (
    <Box width="full" paddingX={compact ? 0 : 24} paddingBottom={compact ? 0 : 16}>
      <Column
        width="full"
        maxWidth={compact ? undefined : COMPOSER_WIDTH}
        centerX={!compact}
        paddingTop={4}
        gap={6}
      >
      <Column
        width="full"
        background={DS.composerBg}
        border={true}
        borderColor={DS.borderHairline}
        radius={18}
        paddingX={14}
        paddingTop={10}
        paddingBottom={8}
        gap={8}
      >
        <Box width="full">
          <Textarea
            k={`composer-${snap.inputGen}`}
            value={snap.draft}
            rows={2}
            autoResize={true}
            borderless={true}
            placeholder={snap.running ? 'AI 正在回复…' : '给 AI 发消息，Ctrl / ⌘ + Enter 发送'}
            onChange={setText}
            onSubmit={(v) => send(v)}
          />
        </Box>
        <Row width="full" justify="between" align="center" gap={8}>
          <Row gap={6} align="center" shrink={0}>
            <Box
              k="composer-new"
              width={28}
              height={28}
              radius="full"
              background={DS.pillBg}
              hoverBackground={DS.pillHoverBg}
              align="center"
              justify="center"
              disabled={snap.running}
              label="新对话"
              onPress={() => store.newSession()}
            >
              <Icon name="plus" size={16} color={DS.inkSecondary} />
            </Box>
            {!compact ? (
              <Row
                k="composer-mode"
                gap={5}
                align="center"
                paddingX={8}
                paddingY={4}
                radius={8}
                hoverBackground={DS.hoverBg}
                label="修改权限设置"
                onPress={() => ctx.ui.navigate('/plugins/example-ai-agent')}
              >
                <Icon
                  name={snap.settings.confirmWrites ? 'shield-check' : 'cog-outline'}
                  size={14}
                  color={DS.inkTertiary}
                />
                <Text text={modeLabel} size={12} color={DS.inkSecondary} wrap={false} />
                <Icon name="chevron-down" size={13} color={DS.inkCaption} />
              </Row>
            ) : null}
          </Row>

          <Row gap={8} align="center" minWidth={0}>
            <Row
              k="composer-model"
              gap={6}
              align="center"
              paddingX={8}
              paddingY={4}
              radius={8}
              hoverBackground={DS.hoverBg}
              minWidth={0}
              label="配置模型与接口"
              onPress={() => ctx.ui.navigate('/plugins/example-ai-agent')}
            >
              <Text text={modelLabel(snap.settings)} size={12} color={DS.inkSecondary} maxLines={1} />
              <Box background={DS.accentSoft} radius={6} paddingX={6} paddingY={1} shrink={0}>
                <Text text={protoTag} size={10} weight="medium" color={DS.accentText} wrap={false} />
              </Box>
              {!compact ? <Icon name="chevron-down" size={13} color={DS.inkCaption} /> : null}
            </Row>

            {snap.running ? (
              <Box
                k="stop"
                width={32}
                height={32}
                radius="full"
                background={DS.error}
                align="center"
                justify="center"
                shrink={0}
                label="停止回复"
                onPress={() => store.abort()}
              >
                <Icon name="stop" size={16} color="white" />
              </Box>
            ) : (
              <Box
                k="send"
                width={32}
                height={32}
                radius="full"
                background={canSend ? DS.accent : DS.pillBg}
                hoverBackground={canSend ? DS.accentHover : undefined}
                align="center"
                justify="center"
                shrink={0}
                disabled={!canSend}
                label="发送消息"
                onPress={() => send()}
              >
                <Icon name="arrow-up" size={17} color={canSend ? 'white' : DS.inkCaption} />
              </Box>
            )}
          </Row>
        </Row>
      </Column>
      <StatusStrip snap={snap} compact={compact} />
      </Column>
    </Box>
  );
}

/** 极简顶部标题栏 */
function ChatHeader({
  ctx,
  store,
  snap,
  compact,
  safeTop = 0,
}: {
  ctx: Context;
  store: ChatStore;
  snap: ChatSnapshot;
  compact: boolean;
  safeTop?: number;
}) {
  const activeTitle = snap.sessions.find((s) => s.id === snap.activeId)?.title || '新对话';

  if (compact) {
    return (
      <Row
        width="full"
        justify="between"
        align="center"
        gap={8}
        paddingBottom={8}
        borderBottom={true}
        borderColor={DS.borderHairline}
      >
        <Box grow={1} basis={0} minWidth={0}>
          <Select
            k="session-select"
            value={snap.activeId}
            disabled={snap.running}
            options={snap.sessions.map((s) => ({ value: s.id, label: s.title }))}
            onChange={(id) => store.switchSession(id)}
          />
        </Box>
        <Row gap={4} align="center" shrink={0}>
          <IconButton
            k="drawer-settings"
            icon="cog-outline"
            label="插件设置"
            size="sm"
            onPress={() => ctx.ui.navigate('/plugins/example-ai-agent')}
          />
          <IconButton
            k="new-chat"
            icon="plus"
            label="新对话"
            size="sm"
            disabled={snap.running}
            onPress={() => store.newSession()}
          />
        </Row>
      </Row>
    );
  }

  return (
    <Row
      width="full"
      align="center"
      gap={10}
      paddingX={24}
      paddingTop={safeTop + 14}
      paddingBottom={12}
      borderBottom={true}
      borderColor={DS.borderHairline}
    >
      <Box grow={1} basis={0} minWidth={0}>
        <Text text={activeTitle} size={15} weight="semibold" color={DS.inkPrimary} maxLines={1} />
      </Box>
      {snap.running ? (
        <Row
          gap={5}
          align="center"
          background={DS.accentSoft}
          radius="full"
          paddingX={8}
          paddingY={2}
          shrink={0}
        >
          <Box width={5} height={5} radius="full" background={DS.accent} />
          <Text text="运行中" size={11} color={DS.accentText} wrap={false} />
        </Row>
      ) : null}
    </Row>
  );
}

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
  const [visible, setVisible] = useState(PAGE);
  const [openMap, setOpenMap] = useState<Record<string, boolean>>({});
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    setVisible(PAGE);
    setOpenMap({});
  }, [snap.activeId]);

  useEffect(() => {
    if (!snap.running) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [snap.running]);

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

  const configured = !!snap.settings.apiKey;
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
                  text={`更早的 ${hidden} 条消息已折叠（对话较长，可开新对话继续）`}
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
                label="加载更早消息"
                onPress={() => setVisible(visible + PAGE)}
              >
                <Text
                  text={`加载更早的 ${Math.min(hidden, PAGE)} 条消息`}
                  size={12}
                  color={DS.inkSecondary}
                  wrap={false}
                />
              </Box>
            </Row>
          ) : null}

          {msgs.length === 0 ? <Welcome ctx={ctx} store={store} configured={configured} /> : null}

          {shown.map((m, i) => (
            <MessageView
              store={store}
              msg={m}
              isLast={i === shown.length - 1}
              running={snap.running}
              compact={compact}
              now={now}
              ctrl={ctrl}
            />
          ))}
          </Column>
        </Box>
      </ScrollArea>

      <Composer ctx={ctx} store={store} snap={snap} compact={compact} />
    </Column>
  );
}

/** 左侧窄会话栏（仿 DeepSeek Harness：紧凑 30px 会话行，默认显示标题+时间，hover 出现 ··· 更多下拉菜单） */
function SessionList({ store, safeTop = 0 }: { store: ChatStore; safeTop?: number }) {
  const snap = useChat(store);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');

  const startRename = (id: string, title: string) => {
    setRenamingId(id);
    setRenameText(title);
  };
  const commitRename = (val?: string) => {
    if (renamingId) {
      const next = (val ?? renameText).trim();
      if (next) store.renameSession(renamingId, next);
    }
    setRenamingId(null);
    setRenameText('');
  };

  return (
    <Column
      width={228}
      shrink={0}
      height="full"
      paddingTop={safeTop + 14}
      paddingBottom={14}
      paddingX={14}
      gap={10}
    >
      <Row
        k="new-session"
        width="full"
        height={32}
        radius={8}
        background={DS.sidebarActionBg}
        hoverBackground={DS.sidebarActionHover}
        border={true}
        borderColor={DS.borderSubtle}
        align="center"
        justify="center"
        gap={6}
        disabled={snap.running}
        label="新对话"
        onPress={() => store.newSession()}
      >
        <Icon name="plus-circle-outline" size={14} color={DS.inkPrimary} />
        <Text text="新对话" size={13} weight="medium" color={DS.inkPrimary} wrap={false} />
      </Row>

      <Row width="full" justify="between" align="center" paddingX={6} paddingTop={2}>
        <Text text="会话" size={11} weight="medium" color={DS.inkCaption} />
        <Text text={`${snap.sessions.length}`} size={11} color={DS.inkCaption} />
      </Row>

      <ScrollArea k="sessions" grow={1} gap={2}>
        {snap.sessions.map((s) => {
          const active = s.id === snap.activeId;
          const isRenaming = renamingId === s.id;
          if (isRenaming) {
            return (
              <Row k={`session-rename-${s.id}`} width="full" gap={4} align="center" paddingX={2} paddingY={2}>
                <Box grow={1} basis={0} minWidth={0}>
                  <Input
                    k={`rename-input-${s.id}`}
                    value={renameText}
                    placeholder="输入会话标题"
                    onChange={setRenameText}
                    onSubmit={(v) => commitRename(v)}
                  />
                </Box>
                <IconButton
                  k={`rename-ok-${s.id}`}
                  icon="check"
                  label="确认重命名"
                  size="sm"
                  onPress={() => commitRename()}
                />
              </Row>
            );
          }

          return (
            <Row
              k={`session-${s.id}`}
              gap={6}
              align="center"
              width="full"
              height={30}
              radius={8}
              paddingX={8}
              background={active ? DS.activeBg : undefined}
              hoverBackground={active ? undefined : DS.hoverBg}
              label={s.title}
              onPress={() => store.switchSession(s.id)}
            >
              {s.pinned ? <Icon name="star" size={11} color={DS.inkCaption} /> : null}
              <Box grow={1} basis={0} minWidth={0}>
                <Text
                  text={s.title}
                  size={13}
                  weight={active ? 'medium' : 'normal'}
                  color={active ? DS.inkPrimary : DS.inkSecondary}
                  maxLines={1}
                />
              </Box>
              <Box hideOnHover={true} shrink={0}>
                <Text text={formatRelativeTime(s.updatedAt)} size={11} color={DS.inkCaption} wrap={false} />
              </Box>
              <DropdownMenu
                k={`session-menu-${s.id}`}
                showOnHover={true}
                icon="dots-horizontal"
                label="会话操作"
                size="sm"
                align="start"
                minWidth={152}
                items={[
                  {
                    key: 'pin',
                    label: s.pinned ? '取消置顶' : '置顶对话',
                    icon: s.pinned ? 'star' : 'star-outline',
                  },
                  {
                    key: 'rename',
                    label: '重命名',
                    icon: 'pencil-outline',
                  },
                  {
                    key: 'duplicate',
                    label: '复制会话',
                    icon: 'content-copy',
                    disabled: snap.running,
                  },
                  {
                    key: 'delete',
                    label: '删除对话',
                    icon: 'delete-outline',
                    danger: true,
                    dividerBefore: true,
                    disabled: active && snap.running,
                  },
                ]}
                onSelect={(action) => {
                  if (action === 'pin') store.togglePinSession(s.id);
                  else if (action === 'rename') startRename(s.id, s.title);
                  else if (action === 'duplicate') store.duplicateSession(s.id);
                  else if (action === 'delete') store.deleteSession(s.id);
                }}
              />
            </Row>
          );
        })}
      </ScrollArea>
    </Column>
  );
}

export function createChatPage(ctx: Context, store: ChatStore) {
  return function ChatPage(props?: { safeTop?: number }) {
    const safeTop = typeof props?.safeTop === 'number' && props.safeTop > 0 ? props.safeTop : 0;
    return (
      <Row gap={0} height="full" width="full" align="stretch">
        <SessionList store={store} safeTop={safeTop} />
        <Box width={1} background={DS.borderHairline} />
        <Column grow={1} basis={0} minWidth={0} height="full">
          <ChatView ctx={ctx} store={store} safeTop={safeTop} />
        </Column>
      </Row>
    );
  };
}

export function createChatDrawer(ctx: Context, store: ChatStore) {
  return function ChatDrawer() {
    return <ChatView ctx={ctx} store={store} compact={true} />;
  };
}
