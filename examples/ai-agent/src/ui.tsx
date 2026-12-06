// DeepSeek Harness 风格对话工作台：侧边栏整页（左侧会话栏 + 居中对话/轨迹视图 + 悬浮输入卡片 + 底部指标栏）
// 与右侧抽屉（紧凑版对话视图）共用 ChatView。
import {
  Box,
  Button,
  Column,
  Divider,
  Empty,
  Icon,
  IconButton,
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
import {
  ProcessGroupSection,
  ThinkRow,
  ToolRow,
  TurnProcessHeader,
  segmentBlocks,
  type DisclosureCtrl,
} from './process-rows';
import { DS, formatDuration, formatRelativeTime, formatTokens } from './style';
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

/** 轨迹视图（对应 DeepSeek Harness 顶部的 Trajectory 标签，按轮次列出所有思考与工具调用） */
function TrajectoryView({ messages, ctrl, compact }: { messages: UIMessage[]; ctrl: DisclosureCtrl; compact: boolean }) {
  const turns: Array<{ turnNo: number; prompt: string; reply: UIMessage }> = [];
  let lastPrompt = '';
  for (const m of messages) {
    if (m.role === 'user') {
      lastPrompt = m.blocks.map((b) => (b.kind === 'text' ? b.text : '')).join('').trim();
    } else {
      turns.push({ turnNo: turns.length + 1, prompt: lastPrompt, reply: m });
    }
  }

  const processTurns = turns.filter((t) =>
    t.reply.blocks.some((b) => b.kind === 'tool' || (b.kind === 'thinking' && b.text.trim()))
  );

  if (!processTurns.length) {
    return (
      <Column width="full" maxWidth={compact ? undefined : CHAT_COL_WIDTH} centerX={!compact} paddingY="xl">
        <Empty
          icon="history"
          title="暂无调用轨迹"
          description="当助手执行思考、搜索游戏库、抓取网页或运行命令时，所有步骤会按时间线记录在这里。"
        />
      </Column>
    );
  }

  return (
    <Column width="full" maxWidth={compact ? undefined : CHAT_COL_WIDTH} centerX={!compact} gap={16} paddingY="sm">
      {processTurns.map((t) => {
        const elapsed =
          t.reply.completedAt && t.reply.at ? formatDuration(Math.max(0, t.reply.completedAt - t.reply.at)) : '';
        const processBlocks = t.reply.blocks
          .map((block, index) => ({ block, index }))
          .filter((x) => x.block.kind === 'tool' || (x.block.kind === 'thinking' && x.block.text.trim()));
        const toolCount = processBlocks.filter((x) => x.block.kind === 'tool').length;

        return (
          <Column
            k={`traj-${t.reply.id}`}
            width="full"
            background={DS.detailCardBg}
            border={true}
            borderColor={DS.borderSubtle}
            radius={12}
            padding={12}
            gap={8}
          >
            <Row width="full" justify="between" align="center" gap={8} paddingBottom={6} borderBottom={true} borderColor={DS.borderHairline}>
              <Row gap={8} align="center" grow={1} basis={0} minWidth={0}>
                <Box background={DS.pillBg} radius={6} paddingX={6} paddingY={2} shrink={0}>
                  <Text text={`#${t.turnNo}`} size={11} weight="medium" color={DS.inkSecondary} />
                </Box>
                <Box grow={1} basis={0} minWidth={0}>
                  <Text text={clip(t.prompt || '对话轮次', 80)} size={13} weight="medium" color={DS.inkPrimary} maxLines={1} />
                </Box>
              </Row>
              <Text
                text={[toolCount > 0 ? `${toolCount} 次调用` : '', elapsed].filter(Boolean).join(' · ')}
                size={11}
                color={DS.inkCaption}
                wrap={false}
              />
            </Row>
            <Column width="full" gap={4}>
              {processBlocks.map(({ block, index }) => {
                const rowKey = `traj-${t.reply.id}-${index}`;
                if (block.kind === 'thinking') {
                  return <ThinkRow k={rowKey} text={block.text} streaming={false} ctrl={ctrl} />;
                }
                if (block.kind === 'tool') {
                  return <ToolRow k={rowKey} call={block.call} ctrl={ctrl} />;
                }
                return null;
              })}
            </Column>
          </Column>
        );
      })}
    </Column>
  );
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

/** 悬浮圆角输入卡片（复刻 DeepSeek Harness InputBar） */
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
    <Column
      width="full"
      maxWidth={compact ? undefined : COMPOSER_WIDTH}
      centerX={!compact}
      paddingX={compact ? 0 : 16}
      paddingBottom={compact ? 2 : 6}
      gap={6}
    >
      <Column
        width="full"
        background={DS.composerBg}
        border={true}
        borderColor={DS.borderHairline}
        radius={20}
        shadow="sm"
        paddingX={12}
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
  );
}

/** 顶部栏 + Chat / Trajectory 切换栏（复刻 DeepSeek Harness ConversationRoot header） */
function ChatHeader({
  ctx,
  store,
  snap,
  compact,
  tab,
  onTabChange,
}: {
  ctx: Context;
  store: ChatStore;
  snap: ChatSnapshot;
  compact: boolean;
  tab: 'chat' | 'trajectory';
  onTabChange: (t: 'chat' | 'trajectory') => void;
}) {
  const configured = !!snap.settings.apiKey;
  const activeTitle = snap.sessions.find((s) => s.id === snap.activeId)?.title || '新对话';
  const modeText = snap.settings.confirmWrites ? '确认模式' : '自动写入';
  const totalTools = snap.messages.reduce(
    (sum, m) => sum + m.blocks.filter((b) => b.kind === 'tool').length,
    0
  );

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
    <Column width="full" borderBottom={true} borderColor={DS.borderHairline} paddingX={20} paddingTop={10} gap={8}>
      <Row width="full" justify="between" align="center" gap={12}>
        <Row gap={10} align="center" grow={1} basis={0} minWidth={0}>
          <Text text={activeTitle} size={15} weight="semibold" color={DS.inkPrimary} maxLines={1} />
          <Row gap={4} align="center" shrink={0}>
            <Icon
              name={snap.settings.confirmWrites ? 'shield-check' : 'cog-outline'}
              size={13}
              color={DS.inkTertiary}
            />
            <Text text={modeText} size={12} color={DS.inkTertiary} wrap={false} />
          </Row>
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

        <Row gap={6} align="center" shrink={0}>
          <Row
            k="hdr-model-pill"
            gap={6}
            align="center"
            background={DS.pillBg}
            hoverBackground={DS.pillHoverBg}
            radius={8}
            paddingX={8}
            paddingY={4}
            label="AI 服务配置"
            onPress={() => ctx.ui.navigate('/plugins/example-ai-agent')}
          >
            <Box width={6} height={6} radius="full" background={configured ? DS.success : DS.warning} />
            <Text text={modelLabel(snap.settings)} size={12} color={DS.inkSecondary} maxLines={1} />
          </Row>
          <IconButton
            k="hdr-settings"
            icon="cog-outline"
            label="插件设置"
            size="sm"
            onPress={() => ctx.ui.navigate('/plugins/example-ai-agent')}
          />
        </Row>
      </Row>

      <Row gap={20} align="center">
        {(
          [
            { key: 'chat' as const, label: '对话' },
            { key: 'trajectory' as const, label: totalTools > 0 ? `调用轨迹 (${totalTools})` : '调用轨迹' },
          ] as const
        ).map((item) => {
          const active = tab === item.key;
          return (
            <Column
              k={`tab-${item.key}`}
              gap={6}
              align="center"
              label={item.label}
              onPress={() => onTabChange(item.key)}
            >
              <Text
                text={item.label}
                size={13}
                weight={active ? 'medium' : 'normal'}
                color={active ? DS.inkPrimary : DS.inkTertiary}
                wrap={false}
              />
              <Box
                width="full"
                height={2}
                radius="full"
                background={active ? DS.accent : 'transparent'}
              />
            </Column>
          );
        })}
      </Row>
    </Column>
  );
}

export function ChatView({ ctx, store, compact = false }: { ctx: Context; store: ChatStore; compact?: boolean }) {
  const snap = useChat(store);
  const [visible, setVisible] = useState(PAGE);
  const [tab, setTab] = useState<'chat' | 'trajectory'>('chat');
  const [openMap, setOpenMap] = useState<Record<string, boolean>>({});
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    setVisible(PAGE);
    setOpenMap({});
    setTab('chat');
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
      <ChatHeader ctx={ctx} store={store} snap={snap} compact={compact} tab={tab} onTabChange={setTab} />

      <ScrollArea
        k={`chat-${snap.activeId}-${tab}`}
        grow={1}
        autoScrollBottom={tab === 'chat'}
        gap={0}
        padding={compact ? 'sm' : 'md'}
      >
        {tab === 'trajectory' && !compact ? (
          <TrajectoryView messages={msgs} ctrl={ctrl} compact={compact} />
        ) : (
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
        )}
      </ScrollArea>

      <Composer ctx={ctx} store={store} snap={snap} compact={compact} />
    </Column>
  );
}

/** 左侧会话栏（参考 DeepSeek Harness Sidebar：顶部品牌标 + 圆角 New Session 按钮 + 紧凑时间会话列表） */
function SessionList({ ctx, store }: { ctx: Context; store: ChatStore }) {
  const snap = useChat(store);
  const configured = !!snap.settings.apiKey;

  return (
    <Column width={236} shrink={0} height="full" padding={12} gap={10}>
      <Row width="full" align="center" gap={8} paddingX={4} paddingY={2}>
        <Icon name="robot-happy" size={18} color={DS.accentText} />
        <Text text="AI 助手" size={14} weight="semibold" color={DS.inkPrimary} wrap={false} />
        <Box background={DS.pillBg} radius={4} paddingX={5} paddingY={1}>
          <Text text="AGENT" size={10} weight="medium" color={DS.inkSecondary} wrap={false} />
        </Box>
      </Row>

      <Row
        k="new-session"
        width="full"
        height={36}
        radius={10}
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
        <Icon name="plus-circle-outline" size={15} color={DS.inkPrimary} />
        <Text text="新对话" size={13} weight="medium" color={DS.inkPrimary} wrap={false} />
      </Row>

      <Row width="full" justify="between" align="center" paddingX={6} paddingTop={4}>
        <Text text="会话列表" size={11} weight="medium" color={DS.inkCaption} />
        <Text text={`${snap.sessions.length}`} size={11} color={DS.inkCaption} />
      </Row>

      <ScrollArea k="sessions" grow={1} gap={2}>
        {snap.sessions.map((s) => {
          const active = s.id === snap.activeId;
          return (
            <Row
              k={`session-${s.id}`}
              gap={6}
              align="center"
              width="full"
              radius={8}
              paddingX={10}
              paddingY={7}
              background={active ? DS.activeBg : undefined}
              hoverBackground={active ? undefined : DS.hoverBg}
              label={s.title}
              onPress={() => store.switchSession(s.id)}
            >
              <Box grow={1} basis={0} minWidth={0}>
                <Text
                  text={s.title}
                  size={13}
                  weight={active ? 'medium' : 'normal'}
                  color={active ? DS.inkPrimary : DS.inkSecondary}
                  maxLines={1}
                />
              </Box>
              <Text text={formatRelativeTime(s.updatedAt)} size={11} color={DS.inkCaption} wrap={false} />
              {active && snap.running ? null : (
                <IconButton
                  k={`del-${s.id}`}
                  icon="delete-outline"
                  label="删除对话"
                  size="sm"
                  onPress={() => store.deleteSession(s.id)}
                />
              )}
            </Row>
          );
        })}
      </ScrollArea>

      <Divider subtle={true} />

      <Row
        k="sidebar-settings"
        width="full"
        align="center"
        justify="between"
        paddingX={8}
        paddingY={6}
        radius={8}
        hoverBackground={DS.hoverBg}
        label="打开插件与 AI 设置"
        onPress={() => ctx.ui.navigate('/plugins/example-ai-agent')}
      >
        <Row gap={8} align="center" grow={1} basis={0} minWidth={0}>
          <Box width={7} height={7} radius="full" background={configured ? DS.success : DS.warning} shrink={0} />
          <Box grow={1} basis={0} minWidth={0}>
            <Text
              text={configured ? modelLabel(snap.settings) : '配置 AI 服务'}
              size={12}
              color={DS.inkSecondary}
              maxLines={1}
            />
          </Box>
        </Row>
        <Icon name="cog-outline" size={14} color={DS.inkTertiary} />
      </Row>
    </Column>
  );
}

export function createChatPage(ctx: Context, store: ChatStore) {
  return function ChatPage() {
    return (
      <Row gap={0} height="full" width="full" align="stretch">
        <SessionList ctx={ctx} store={store} />
        <Box width={1} background={DS.borderHairline} />
        <Column grow={1} basis={0} minWidth={0} height="full">
          <ChatView ctx={ctx} store={store} />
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
