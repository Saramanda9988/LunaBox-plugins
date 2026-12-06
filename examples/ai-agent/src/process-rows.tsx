// DeepSeek Harness 风格的过程时间线组件：
// - TurnProcessHeader（"耗时 1m 20s ^" + 底部分隔细线）
// - ProcessGroupSection（"^ 执行了命令、查询了游戏库、访问了网页"）
// - ThinkRow（单行 24px 思考摘要，点击展开思考正文）
// - ToolRow（单行 24px 工具调用 + 2px 圆点分隔 + 错误/退出码胶囊 + 展开详情卡片）
import { Box, CodeBlock, Column, Icon, Progress, Row, Text } from 'lunabox';
import type { VNode } from 'lunabox';
import type { UIBlock, UIMessage, UIToolCall } from './chat';
import { clip } from './tools';
import {
  DS,
  formatDuration,
  processGroupTitle,
  safeParseJson,
  thinkingSummary,
  toolErrorBadge,
  toolMeta,
  toolSummary,
} from './style';

const MAX_TEXT = 60000;
const MAX_VISIBLE_ROWS_PER_GROUP = 40;

export interface DisclosureCtrl {
  isOpen(key: string, defaultOpen: boolean): boolean;
  toggle(key: string, defaultOpen: boolean): void;
}

/** 2px/3px 分隔小圆点，对应 DeepSeek Harness ToolRow.module.css 的 .sep */
function SepDot() {
  return <Box width={3} height={3} radius="full" background={DS.inkCaption} marginX={6} shrink={0} />;
}

/** 退出码 / 错误状态胶囊，复刻 DeepSeek Harness ExitCodeBadge（如 [• exit code 1]） */
export function StatusCapsule({ label, tone = 'error' }: { label: string; tone?: 'error' | 'success' | 'info' }) {
  const dotColor = tone === 'success' ? DS.success : tone === 'info' ? DS.accent : DS.error;
  return (
    <Row
      background={DS.pillBg}
      radius="full"
      paddingX={8}
      paddingY={2}
      gap={5}
      align="center"
      shrink={0}
      marginLeft={8}
    >
      <Box width={5} height={5} radius="full" background={dotColor} shrink={0} />
      <Text text={label} size={11} color={DS.inkSecondary} wrap={false} />
    </Row>
  );
}

/** 思考单行 + 展开正文，复刻 DeepSeek Harness ReasoningRow */
export function ThinkRow({
  k,
  text,
  streaming,
  ctrl,
}: {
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
        label={`思考：${preview}`}
        onPress={() => ctrl.toggle(k, false)}
      >
        <Box width={16} height={16} align="center" justify="center" marginRight={6} shrink={0}>
          {streaming ? (
            <Progress k={`${k}-spin`} indeterminate={true} />
          ) : (
            <Icon name={open ? 'chevron-down' : 'layers-triple-outline'} size={14} color={ink} />
          )}
        </Box>
        <Text text="思考" size={13} lineHeight={20} weight={open ? 'medium' : 'normal'} color={ink} wrap={false} />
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

/** 终端类工具展开卡片（复刻 DeepSeek Harness TerminalBlock） */
function TerminalDetailCard({ k, call }: { k: string; call: UIToolCall }) {
  const args = safeParseJson(call.args);
  const res = safeParseJson(call.result);
  const command = typeof args?.command === 'string' ? args.command : call.args || '';
  const cwd = typeof args?.cwd === 'string' ? args.cwd : '';
  const running = call.status === 'running' || call.status === 'streaming';
  const failed = call.status === 'error' || (typeof call.exitCode === 'number' && call.exitCode !== 0);
  const dotColor = running ? DS.accent : failed ? DS.error : DS.success;

  const stdout = typeof res?.stdout === 'string' ? res.stdout : '';
  const stderr = typeof res?.stderr === 'string' ? res.stderr : '';
  const hasStructured = res !== null && ('stdout' in res || 'stderr' in res || 'code' in res);
  const fallbackResult = !hasStructured && call.result ? call.result : '';

  return (
    <Column
      k={`${k}-card`}
      width="full"
      background={DS.detailCardBg}
      border={true}
      borderColor={DS.borderSubtle}
      radius={12}
      clip={true}
    >
      <Row
        width="full"
        paddingX={12}
        paddingY={8}
        gap={8}
        align="center"
        background={DS.detailHeaderBg}
        borderBottom={true}
        borderColor={DS.borderHairline}
      >
        <Box width={6} height={6} radius="full" background={dotColor} shrink={0} />
        <Box grow={1} basis={0} minWidth={0}>
          <Text text={`$ ${command || '…'}`} size={12} lineHeight={18} color={DS.inkPrimary} selectable={true} />
        </Box>
        {typeof call.exitCode === 'number' ? (
          <StatusCapsule label={`exit ${call.exitCode}`} tone={call.exitCode === 0 ? 'success' : 'error'} />
        ) : null}
        {call.durationMs ? <Text text={formatDuration(call.durationMs)} size={11} color={DS.inkCaption} wrap={false} /> : null}
      </Row>
      {cwd ? (
        <Row width="full" paddingX={12} paddingTop={6} gap={6} align="center">
          <Icon name="folder-outline" size={12} color={DS.inkCaption} />
          <Text text={cwd} size={11} color={DS.inkCaption} maxLines={1} />
        </Row>
      ) : null}
      <Column width="full" padding={10} gap={8}>
        {running ? (
          <Row gap={6} align="center">
            <Progress k={`${k}-run`} indeterminate={true} />
            <Text text={call.status === 'streaming' ? '正在生成命令…' : '命令执行中…'} size={12} color={DS.inkTertiary} />
          </Row>
        ) : hasStructured ? (
          <>
            {stdout ? <CodeBlock k={`${k}-out`} code={stdout} copyable={true} /> : null}
            {stderr ? (
              <Column width="full" gap={4}>
                <Text text="stderr" size={11} weight="medium" color={DS.error} />
                <CodeBlock k={`${k}-err`} code={stderr} copyable={true} />
              </Column>
            ) : null}
            {!stdout && !stderr ? <Text text="（无终端输出）" size={12} color={DS.inkCaption} /> : null}
          </>
        ) : fallbackResult ? (
          <CodeBlock k={`${k}-raw`} code={fallbackResult} copyable={true} />
        ) : (
          <Text text="（无输出）" size={12} color={DS.inkCaption} />
        )}
      </Column>
    </Column>
  );
}

/** 网页抓取工具展开卡片（复刻 DeepSeek Harness WebBlock） */
function WebDetailCard({ k, call }: { k: string; call: UIToolCall }) {
  const args = safeParseJson(call.args);
  const res = safeParseJson(call.result);
  const url = (typeof res?.url === 'string' && res.url) || (typeof args?.url === 'string' ? args.url : '');
  const status = typeof res?.status === 'number' ? res.status : undefined;
  const title = typeof res?.title === 'string' ? res.title : '';
  const body = typeof res?.text === 'string' ? res.text : call.result;
  const running = call.status === 'running' || call.status === 'streaming';

  return (
    <Column
      k={`${k}-card`}
      width="full"
      background={DS.detailCardBg}
      border={true}
      borderColor={DS.borderSubtle}
      radius={12}
      clip={true}
    >
      <Row
        width="full"
        paddingX={12}
        paddingY={8}
        gap={8}
        align="center"
        background={DS.detailHeaderBg}
        borderBottom={true}
        borderColor={DS.borderHairline}
      >
        <Icon name="web" size={14} color={DS.inkTertiary} />
        <Box grow={1} basis={0} minWidth={0}>
          <Text text={url || '读取网页'} size={12} color={DS.inkPrimary} maxLines={1} selectable={true} />
        </Box>
        {status !== undefined ? (
          <StatusCapsule label={`HTTP ${status}`} tone={status >= 200 && status < 400 ? 'success' : 'error'} />
        ) : null}
        {call.durationMs ? <Text text={formatDuration(call.durationMs)} size={11} color={DS.inkCaption} wrap={false} /> : null}
      </Row>
      <Column width="full" padding={10} gap={8}>
        {title ? <Text text={title} size={13} weight="medium" color={DS.inkPrimary} selectable={true} /> : null}
        {running ? (
          <Row gap={6} align="center">
            <Progress k={`${k}-run`} indeterminate={true} />
            <Text text="正在抓取网页内容…" size={12} color={DS.inkTertiary} />
          </Row>
        ) : body ? (
          <CodeBlock k={`${k}-web`} code={clip(body, 3000)} copyable={true} />
        ) : (
          <Text text="（无正文内容）" size={12} color={DS.inkCaption} />
        )}
      </Column>
    </Column>
  );
}

/** 通用工具 IN / OUT 展开卡片（复刻 DeepSeek Harness ToolDetails） */
function GenericToolDetailCard({ k, call }: { k: string; call: UIToolCall }) {
  const running = call.status === 'running' || call.status === 'streaming';
  const isError = call.status === 'error';

  return (
    <Column
      k={`${k}-card`}
      width="full"
      background={DS.detailCardBg}
      border={true}
      borderColor={DS.borderSubtle}
      radius={12}
      clip={true}
    >
      <Column
        width="full"
        paddingX={12}
        paddingY={8}
        gap={6}
        borderBottom={true}
        borderColor={DS.borderHairline}
      >
        <Row width="full" justify="between" align="center" gap={8}>
          <Row gap={6} align="center">
            <Text text="输入" size={11} weight="medium" color={DS.inkCaption} />
            <Text text={call.name || 'tool'} size={11} color={DS.inkTertiary} />
          </Row>
          {call.durationMs ? <Text text={formatDuration(call.durationMs)} size={11} color={DS.inkCaption} /> : null}
        </Row>
        <CodeBlock k={`${k}-args`} code={call.args || (call.status === 'streaming' ? '…' : '{}')} language="json" />
      </Column>
      <Column width="full" paddingX={12} paddingY={8} gap={6}>
        <Text text={isError ? '错误' : '输出'} size={11} weight="medium" color={isError ? DS.error : DS.inkCaption} />
        {call.result !== undefined ? (
          <CodeBlock k={`${k}-res`} code={call.result} copyable={true} />
        ) : running ? (
          <Row gap={6} align="center">
            <Progress k={`${k}-run`} indeterminate={true} />
            <Text text={call.status === 'streaming' ? '正在生成参数…' : '执行中…'} size={12} color={DS.inkTertiary} />
          </Row>
        ) : (
          <Text text="（无输出）" size={12} color={DS.inkCaption} />
        )}
      </Column>
    </Column>
  );
}

/** 工具调用单行 + 展开详情，1:1 复刻 DeepSeek Harness ToolRow */
export function ToolRow({
  k,
  call,
  ctrl,
  defaultOpen = false,
}: {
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
        {errBadge ? <StatusCapsule label={errBadge} tone="error" /> : null}
        {open && call.durationMs ? (
          <Text text={formatDuration(call.durationMs)} size={11} color={DS.inkCaption} marginLeft={8} wrap={false} />
        ) : null}
      </Row>
      {open ? (
        <Box paddingLeft={22} paddingTop={4} paddingBottom={6} width="full">
          {call.name === 'run_command' ? (
            <TerminalDetailCard k={k} call={call} />
          ) : call.name === 'web_fetch' ? (
            <WebDetailCard k={k} call={call} />
          ) : (
            <GenericToolDetailCard k={k} call={call} />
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
  msg,
  now,
  open,
  onToggle,
}: {
  msg: UIMessage;
  now: number;
  open: boolean;
  onToggle: () => void;
}) {
  const running = !!msg.streaming;
  const elapsedMs = running
    ? Math.max(0, now - msg.at)
    : msg.completedAt
      ? Math.max(0, msg.completedAt - msg.at)
      : undefined;

  let label: string;
  if (running) {
    label = elapsedMs !== undefined && elapsedMs >= 1000 ? `深度思考中 · ${formatDuration(elapsedMs)}` : '深度思考中…';
  } else if (msg.stopped) {
    label = '已停止';
  } else if (msg.error) {
    label = '执行出错';
  } else if (elapsedMs !== undefined) {
    label = `耗时 ${formatDuration(elapsedMs)}`;
  } else {
    label = '处理完成';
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
  groupId,
  items,
  streaming,
  isLastBlockInMsg,
  defaultOpen,
  ctrl,
}: {
  groupId: string;
  items: Array<{ index: number; block: UIBlock }>;
  streaming: boolean;
  isLastBlockInMsg: boolean;
  defaultOpen: boolean;
  ctrl: DisclosureCtrl;
}) {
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
              <Text text={`已折叠更早的 ${hiddenCount} 个步骤`} size={12} color={DS.inkCaption} />
            </Row>
          ) : null}
          {visibleItems.map(({ index, block }, idx): VNode | null => {
            const rowKey = `${groupId}-r${index}`;
            if (block.kind === 'thinking') {
              const isStreamingTail = streaming && isLastBlockInMsg && idx === visibleItems.length - 1;
              return <ThinkRow k={rowKey} text={block.text} streaming={isStreamingTail} ctrl={ctrl} />;
            }
            if (block.kind === 'tool') {
              return <ToolRow k={rowKey} call={block.call} ctrl={ctrl} />;
            }
            return null;
          })}
        </Column>
      ) : null}
    </Column>
  );
}
