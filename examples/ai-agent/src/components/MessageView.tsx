// 单条消息视图（用户气泡 + 助手回复与过程时间线 + 消息控制栏）以及描述树节点预算估算。
import { Box, Button, Column, Icon, Markdown, Progress, Row, Text, Tooltip } from 'lunabox';
import type { ColorValue, Context } from 'lunabox';
import { messageCopyText, type ChatStore, type UIMessage } from '../chat';
import { DS, formatRelativeTime } from '../style';
import { clip } from '../tools';
import { MAX_TEXT } from './hooks';
import { ProcessGroupSection, TurnProcessHeader, segmentBlocks, type DisclosureCtrl } from './ProcessTimeline';

/** 估算一条消息当前展开状态占用的描述树节点数，用于控制单屏节点上限 */
export function estimateMessageCost(msg: UIMessage, isLatest: boolean, ctrl: DisclosureCtrl): number {
  if (msg.role === 'user') return msg.steered ? 15 : 12;
  const segments = segmentBlocks(msg);
  const hasProcess = segments.some((s) => s.kind === 'process');
  const turnKey = `${msg.id}-turn`;
  const turnDefaultOpen = !!msg.streaming || isLatest;
  const turnOpen = !hasProcess || ctrl.isOpen(turnKey, turnDefaultOpen);

  let cost = (hasProcess ? 8 : 3) + (msg.streaming ? 0 : 11);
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

function ActionIconButton({
  k,
  icon,
  label,
  color = DS.inkCaption,
  disabled = false,
  onPress,
}: {
  k: string;
  icon: string;
  label: string;
  color?: ColorValue;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Tooltip content={label}>
      <Box
        k={k}
        width={24}
        height={24}
        radius={6}
        align="center"
        justify="center"
        hoverBackground={disabled ? undefined : DS.hoverBg}
        disabled={disabled}
        label={label}
        onPress={onPress}
      >
        <Icon name={icon} size={14} color={disabled ? DS.inkDimmed : color} />
      </Box>
    </Tooltip>
  );
}

function AssistantMessage({
  ctx,
  store,
  msg,
  isLast,
  running,
  now,
  ctrl,
  copied,
  onCopy,
  onRequestUndoFromAssistant,
}: {
  ctx: Context;
  store: ChatStore;
  msg: UIMessage;
  isLast: boolean;
  running: boolean;
  now: number;
  ctrl: DisclosureCtrl;
  copied: boolean;
  onCopy: () => void;
  onRequestUndoFromAssistant: (assistantId: string) => void;
}) {
  const segments = segmentBlocks(msg);
  const hasProcess = segments.some((s) => s.kind === 'process');
  const turnKey = `${msg.id}-turn`;
  const defaultOpen = !!msg.streaming || isLast;
  const turnOpen = ctrl.isOpen(turnKey, defaultOpen);
  const lastSegIdx = segments.length - 1;
  const empty = segments.length === 0;
  const canCopy = !!messageCopyText(msg);
  const mutationCount = msg.mutations?.length ?? 0;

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
            <Text
              text={
                mutationCount > 0
                  ? ctx.i18n.t('undo.stoppedWithChanges', { error: clip(msg.error, 2000), count: mutationCount })
                  : clip(msg.error, 2000)
              }
              size={13}
              color={DS.error}
              selectable={true}
            />
          </Box>
          {!running && mutationCount > 0 ? (
            <Button
              k={`${msg.id}-revert`}
              label={ctx.i18n.t('undo.revertTurnButton', { count: mutationCount })}
              icon="backup-restore"
              size="sm"
              variant="ghost"
              onPress={() => onRequestUndoFromAssistant(msg.id)}
            />
          ) : null}
          {isLast && !running ? (
            <Button
              k={`${msg.id}-retry`}
              label={ctx.i18n.t('chat.retry')}
              icon="refresh"
              size="sm"
              variant="ghost"
              onPress={() => store.retry(msg.id)}
            />
          ) : null}
        </Row>
      ) : null}

      {!msg.streaming ? (
        <Row align="center" gap={4}>
          {canCopy ? (
            <ActionIconButton
              k={`${msg.id}-copy`}
              icon={copied ? 'check' : 'content-copy'}
              color={copied ? DS.success : DS.inkCaption}
              label={copied ? ctx.i18n.t('chat.copied') : ctx.i18n.t('chat.copy')}
              onPress={onCopy}
            />
          ) : null}
          <ActionIconButton
            k={`${msg.id}-fork`}
            icon="file-tree-outline"
            label={ctx.i18n.t('chat.fork')}
            disabled={running}
            onPress={() => store.forkFrom(msg.id)}
          />
          <ActionIconButton
            k={`${msg.id}-regen`}
            icon="refresh"
            label={ctx.i18n.t('chat.regenerate')}
            disabled={running}
            onPress={() => store.retry(msg.id)}
          />
          {!msg.error && mutationCount > 0 ? (
            <ActionIconButton
              k={`${msg.id}-undo-turn`}
              icon="backup-restore"
              label={ctx.i18n.t('undo.revertTurnHint', { count: mutationCount })}
              disabled={running}
              onPress={() => onRequestUndoFromAssistant(msg.id)}
            />
          ) : null}
          <Text
            text={formatRelativeTime(msg.completedAt || msg.at, ctx.i18n.t('chat.justNow'))}
            size={11}
            color={DS.inkCaption}
            marginLeft={4}
            wrap={false}
          />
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
  copied,
  onCopy,
  onRequestUndo,
  onRequestUndoFromAssistant,
}: {
  ctx: Context;
  store: ChatStore;
  msg: UIMessage;
  isLast: boolean;
  running: boolean;
  compact: boolean;
  now: number;
  ctrl: DisclosureCtrl;
  copied: boolean;
  onCopy: () => void;
  onRequestUndo: (userMsgId: string) => void;
  onRequestUndoFromAssistant: (assistantId: string) => void;
}) {
  if (msg.role === 'user') {
    const text = msg.blocks.map((b) => (b.kind === 'text' ? b.text : '')).join('');
    const canCopy = !!text.trim();
    return (
      <Column k={msg.id} width="full" align="end" gap={4}>
        <Box
          maxWidth={compact ? 320 : 525}
          background={DS.userBubbleBg}
          radius={18}
          paddingX={16}
          paddingY={10}
        >
          <Text text={clip(text, MAX_TEXT)} size={14} lineHeight={22} color={DS.inkPrimary} selectable={true} />
        </Box>
        <Row align="center" justify="end" gap={4} paddingRight={4}>
          {msg.steered ? (
            <Row gap={3} align="center" background={DS.accentSoft} radius="full" paddingX={6} paddingY={1} marginRight={2}>
              <Icon name="skip-next-circle" size={11} color={DS.accentText} />
              <Text text={ctx.i18n.t('chat.steered')} size={10} weight="medium" color={DS.accentText} wrap={false} />
            </Row>
          ) : null}
          <Text
            text={formatRelativeTime(msg.at, ctx.i18n.t('chat.justNow'))}
            size={11}
            color={DS.inkCaption}
            marginRight={2}
            wrap={false}
          />
          {canCopy ? (
            <ActionIconButton
              k={`${msg.id}-copy`}
              icon={copied ? 'check' : 'content-copy'}
              color={copied ? DS.success : DS.inkCaption}
              label={copied ? ctx.i18n.t('chat.copied') : ctx.i18n.t('chat.copy')}
              onPress={onCopy}
            />
          ) : null}
          <ActionIconButton
            k={`${msg.id}-undo`}
            icon="backup-restore"
            label={ctx.i18n.t('chat.undoToPoint')}
            disabled={running}
            onPress={() => onRequestUndo(msg.id)}
          />
        </Row>
      </Column>
    );
  }
  return (
    <AssistantMessage
      ctx={ctx}
      store={store}
      msg={msg}
      isLast={isLast}
      running={running}
      now={now}
      ctrl={ctrl}
      copied={copied}
      onCopy={onCopy}
      onRequestUndoFromAssistant={onRequestUndoFromAssistant}
    />
  );
}
