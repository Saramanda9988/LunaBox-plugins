// 单条消息视图（用户气泡 + 助手回复与过程时间线）以及描述树节点预算估算。
import { Box, Button, Column, Icon, Markdown, Progress, Row, Text } from 'lunabox';
import type { Context } from 'lunabox';
import type { ChatStore, UIMessage } from '../chat';
import { DS } from '../style';
import { clip } from '../tools';
import { MAX_TEXT } from './hooks';
import { ProcessGroupSection, TurnProcessHeader, segmentBlocks, type DisclosureCtrl } from './ProcessTimeline';

/** 估算一条消息当前展开状态占用的描述树节点数，用于控制单屏节点上限 */
export function estimateMessageCost(msg: UIMessage, isLatest: boolean, ctrl: DisclosureCtrl): number {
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
  ctx,
  store,
  msg,
  isLast,
  running,
  now,
  ctrl,
}: {
  ctx: Context;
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
          ctx={ctx}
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
              ctx={ctx}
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
          <Text text={ctx.i18n.t('chat.thinking')} size={13} color={DS.accentText} />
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
              label={ctx.i18n.t('chat.retry')}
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

export function MessageView({
  ctx,
  store,
  msg,
  isLast,
  running,
  compact,
  now,
  ctrl,
}: {
  ctx: Context;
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
  return <AssistantMessage ctx={ctx} store={store} msg={msg} isLast={isLast} running={running} now={now} ctrl={ctrl} />;
}
