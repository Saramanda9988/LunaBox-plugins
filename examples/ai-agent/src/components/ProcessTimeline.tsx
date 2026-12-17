// DeepSeek Harness 风格的过程时间线组件：
// - TurnProcessHeader（"耗时 1m 20s ^" + 底部分隔细线）
// - ProcessGroupSection（"^ 执行了命令、查询了游戏库、访问了网页"）
// - ThinkRow（单行 24px 思考摘要，点击展开思考正文）
// - ToolRow（单行 24px 工具调用 + 圆点分隔 + 错误/退出码胶囊 + 展开详情卡片）
import { Box, Column, Icon, Progress, Row, Text } from 'lunabox';
import type { Context, VNode } from 'lunabox';
import type { UIBlock, UIMessage, UIToolCall } from '../chat';
import {
  DS,
  formatDuration,
  processGroupTitle,
  thinkingSummary,
  toolErrorBadge,
  toolMeta,
  toolSummary,
} from '../style';
import { clip } from '../tools';
import { MAX_TEXT } from './hooks';
import { GenericToolDetailCard, StatusCapsule, TerminalDetailCard, WebDetailCard } from './ToolDetailCards';

const MAX_VISIBLE_ROWS_PER_GROUP = 40;

export interface DisclosureCtrl {
  isOpen(key: string, defaultOpen: boolean): boolean;
  toggle(key: string, defaultOpen: boolean): void;
}

/** 3px 分隔小圆点，对应 DeepSeek Harness ToolRow.module.css 的 .sep */
function SepDot() {
  return <Box width={3} height={3} radius="full" background={DS.inkCaption} marginX={6} shrink={0} />;
}

/** 思考单行 + 展开正文，复刻 DeepSeek Harness ReasoningRow */
export function ThinkRow({
  ctx,
  k,
  text,
  streaming,
  ctrl,
}: {
  ctx: Context;
  k: string;
  text: string;
  streaming: boolean;
  ctrl: DisclosureCtrl;
}) {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const open = ctrl.isOpen(k, false);
  const preview = thinkingSummary(trimmed, streaming);
  const ink = open ? DS.inkSecondary : DS.inkTertiary;

  return (
    <Column k={k} width="full" gap={0}>
      <Row
        k={`${k}-hdr`}
        width="full"
        minHeight={24}
        align="center"
        paddingX={4}
        paddingY={2}
        radius={6}
        hoverBackground={DS.rowHoverBg}
        label={ctx.i18n.t('process.preview', { preview })}
        onPress={() => ctrl.toggle(k, false)}
      >
        <Box width={16} height={16} align="center" justify="center" marginRight={6} shrink={0}>
          {streaming ? (
            <Progress k={`${k}-spin`} indeterminate={true} />
          ) : (
            <Icon name={open ? 'chevron-down' : 'layers-triple-outline'} size={14} color={ink} />
          )}
        </Box>
        <Text text={ctx.i18n.t('process.thought')} size={13} lineHeight={20} weight={open ? 'medium' : 'normal'} color={ink} wrap={false} />
        {!open && preview ? (
          <>
            <SepDot />
            <Box grow={1} basis={0} minWidth={0}>
              <Text text={preview} size={13} lineHeight={20} color={ink} maxLines={1} />
            </Box>
          </>
        ) : null}
      </Row>
      {open ? (
        <Box paddingLeft={24} paddingTop={4} paddingBottom={8} width="full">
          <Box borderLeft={true} borderColor={DS.borderHairline} paddingLeft={12} paddingY={2} width="full">
            <Text text={clip(trimmed, MAX_TEXT)} size={13} lineHeight={20} color={DS.inkSecondary} selectable={true} />
          </Box>
        </Box>
      ) : null}
    </Column>
  );
}

/** 工具调用单行 + 展开详情，1:1 复刻 DeepSeek Harness ToolRow */
export function ToolRow({
  ctx,
  k,
  call,
  ctrl,
  defaultOpen = false,
}: {
  ctx: Context;
  k: string;
  call: UIToolCall;
  ctrl: DisclosureCtrl;
  defaultOpen?: boolean;
}) {
  const open = ctrl.isOpen(k, defaultOpen);
  const meta = toolMeta(call);
  const summary = toolSummary(call);
  const errBadge = toolErrorBadge(call);
  const running = call.status === 'running' || call.status === 'streaming';
  const isUrl = call.name === 'web_fetch' && /^https?:\/\//i.test(summary);
  const ink = open || running ? DS.inkSecondary : DS.inkTertiary;

  return (
    <Column k={k} width="full" gap={0}>
      <Row
        k={`${k}-hdr`}
        width="full"
        minHeight={24}
        align="center"
        paddingX={4}
        paddingY={2}
        radius={6}
        hoverBackground={DS.rowHoverBg}
        label={`${meta.title}${summary ? `：${summary}` : ''}`}
        onPress={() => ctrl.toggle(k, defaultOpen)}
      >
        <Box width={16} height={16} align="center" justify="center" marginRight={6} shrink={0}>
          {running ? (
            <Progress k={`${k}-spin`} indeterminate={true} />
          ) : (
            <Icon name={open ? 'chevron-down' : meta.icon} size={14} color={ink} />
          )}
        </Box>
        <Text text={meta.title} size={13} lineHeight={20} weight={open ? 'medium' : 'normal'} color={ink} wrap={false} />
        {summary ? (
          <>
            <SepDot />
            <Box grow={1} basis={0} minWidth={0}>
              {isUrl ? (
                <Box alignSelf="start" maxWidth={560} borderBottom={true} borderColor={DS.borderMedium}>
                  <Text text={summary} size={13} lineHeight={20} color={ink} maxLines={1} />
                </Box>
              ) : (
                <Text text={summary} size={13} lineHeight={20} color={ink} maxLines={1} />
              )}
            </Box>
          </>
        ) : (
          <Box grow={1} basis={0} minWidth={0} />
        )}
        {call.status === 'waiting' ? <StatusCapsule label={ctx.i18n.t('chat.waiting')} tone="info" /> : null}
        {errBadge ? <StatusCapsule label={errBadge} tone="error" /> : null}
        {open && call.durationMs ? (
          <Text text={formatDuration(call.durationMs)} size={11} color={DS.inkCaption} marginLeft={8} wrap={false} />
        ) : null}
      </Row>
      {open ? (
        <Box paddingLeft={22} paddingTop={4} paddingBottom={6} width="full">
          {call.name === 'run_command' ? (
            <TerminalDetailCard ctx={ctx} k={k} call={call} />
          ) : call.name === 'web_fetch' ? (
            <WebDetailCard ctx={ctx} k={k} call={call} />
          ) : (
            <GenericToolDetailCard ctx={ctx} k={k} call={call} />
          )}
        </Box>
      ) : null}
    </Column>
  );
}

/** 将一条消息中连续的 thinking / tool 块聚合成过程分组，文本块独立成段 */
export type MessageSegment =
  | { kind: 'text'; index: number; text: string }
  | { kind: 'process'; id: string; items: Array<{ index: number; block: UIBlock }> };

export function segmentBlocks(msg: UIMessage): MessageSegment[] {
  const segments: MessageSegment[] = [];
  let cur: Array<{ index: number; block: UIBlock }> = [];
  const flush = () => {
    if (!cur.length) return;
    segments.push({ kind: 'process', id: `${msg.id}-g${cur[0].index}`, items: cur });
    cur = [];
  };
  msg.blocks.forEach((block, index) => {
    if (block.kind === 'text') {
      if (!block.text) return;
      flush();
      segments.push({ kind: 'text', index, text: block.text });
    } else if (block.kind === 'thinking') {
      if (!block.text.trim()) return;
      cur.push({ index, block });
    } else {
      cur.push({ index, block });
    }
  });
  flush();
  return segments;
}

/** 单轮顶部过程栏（复刻 DeepSeek Harness TurnProcessNodeView："Completed in 1m 20s ^" + 底部细线） */
export function TurnProcessHeader({
  ctx,
  msg,
  now,
  open,
  onToggle,
}: {
  ctx: Context;
  msg: UIMessage;
  now: number;
  open: boolean;
  onToggle: () => void;
}) {
  const waiting = msg.blocks.some(b => b.kind === 'tool' && b.call.status === 'waiting');
  if (waiting && open) return null;
  const running = !!msg.streaming && !waiting;
  const elapsedMs = running
    ? Math.max(0, now - msg.at)
    : msg.completedAt
      ? Math.max(0, msg.completedAt - msg.at)
      : undefined;

  let label: string;
  if (waiting) {
    label = ctx.i18n.t('chat.waiting');
  } else if (running) {
    label = elapsedMs !== undefined && elapsedMs >= 1000 ? ctx.i18n.t('process.thinkingTime', { time: formatDuration(elapsedMs) }) : ctx.i18n.t('process.thinking');
  } else if (msg.stopped) {
    label = ctx.i18n.t('process.stopped');
  } else if (msg.error) {
    label = ctx.i18n.t('process.error');
  } else if (elapsedMs !== undefined) {
    label = ctx.i18n.t('process.elapsed', { time: formatDuration(elapsedMs) });
  } else {
    label = ctx.i18n.t('process.done');
  }

  return (
    <Row
      k={`${msg.id}-turn-hdr`}
      width="full"
      paddingBottom={8}
      marginBottom={2}
      borderBottom={true}
      borderColor={DS.borderHairline}
      align="center"
      gap={6}
      label={label}
      onPress={onToggle}
    >
      {running ? <Progress k={`${msg.id}-turn-spin`} indeterminate={true} /> : null}
      <Text text={label} size={13} lineHeight={20} color={running ? DS.accentText : DS.inkTertiary} wrap={false} />
      <Icon name={open ? 'chevron-up' : 'chevron-down'} size={14} color={running ? DS.accentText : DS.inkTertiary} />
    </Row>
  );
}

/** 连续思考/工具步骤分组（复刻 DeepSeek Harness ChatGroupSeat："^ Ran commands, read files, visited web pages"） */
export function ProcessGroupSection({
  ctx,
  groupId,
  items,
  streaming,
  isLastBlockInMsg,
  defaultOpen,
  ctrl,
}: {
  ctx: Context;
  groupId: string;
  items: Array<{ index: number; block: UIBlock }>;
  streaming: boolean;
  isLastBlockInMsg: boolean;
  defaultOpen: boolean;
  ctrl: DisclosureCtrl;
}) {
  const only = items.length === 1 ? items[0] : undefined;
  if (only?.block.kind === 'tool' && only.block.call.status === 'waiting') {
    return <ToolRow ctx={ctx} k={`${groupId}-r${only.index}`} call={only.block.call} ctrl={ctrl} />;
  }
  const open = ctrl.isOpen(groupId, defaultOpen);
  const title = processGroupTitle(
    items.map((x) => x.block),
    streaming && isLastBlockInMsg
  );
  const visibleItems =
    items.length > MAX_VISIBLE_ROWS_PER_GROUP ? items.slice(items.length - MAX_VISIBLE_ROWS_PER_GROUP) : items;
  const hiddenCount = items.length - visibleItems.length;

  return (
    <Column k={groupId} width="full" gap={4}>
      <Row
        k={`${groupId}-hdr`}
        width="full"
        minHeight={24}
        align="center"
        gap={6}
        paddingX={4}
        paddingY={2}
        radius={6}
        hoverBackground={DS.rowHoverBg}
        label={title}
        onPress={() => ctrl.toggle(groupId, defaultOpen)}
      >
        <Box width={16} height={16} align="center" justify="center" shrink={0}>
          <Icon name={open ? 'chevron-up' : 'chevron-down'} size={14} color={DS.inkTertiary} />
        </Box>
        <Box grow={1} basis={0} minWidth={0}>
          <Text text={title} size={13} lineHeight={20} color={open ? DS.inkSecondary : DS.inkTertiary} maxLines={1} />
        </Box>
      </Row>
      {open ? (
        <Column width="full" gap={4}>
          {hiddenCount > 0 ? (
            <Row k={`${groupId}-folded`} paddingX={4} paddingY={2} gap={6} align="center">
              <Box width={16} height={16} align="center" justify="center" shrink={0}>
                <Icon name="dots-horizontal" size={14} color={DS.inkCaption} />
              </Box>
              <Text text={ctx.i18n.t('process.hidden', { count: hiddenCount })} size={12} color={DS.inkCaption} />
            </Row>
          ) : null}
          {visibleItems.map(({ index, block }, idx): VNode | null => {
            const rowKey = `${groupId}-r${index}`;
            if (block.kind === 'thinking') {
              const isStreamingTail = streaming && isLastBlockInMsg && idx === visibleItems.length - 1;
              return <ThinkRow ctx={ctx} k={rowKey} text={block.text} streaming={isStreamingTail} ctrl={ctrl} />;
            }
            if (block.kind === 'tool') {
              return <ToolRow ctx={ctx} k={rowKey} call={block.call} ctrl={ctrl} />;
            }
            return null;
          })}
        </Column>
      ) : null}
    </Column>
  );
}
