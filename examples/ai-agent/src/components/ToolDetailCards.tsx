// 工具调用展开后的详情卡片（终端命令 / 网页抓取 / 通用 IN-OUT）与状态胶囊。
import { Box, CodeBlock, Column, Icon, Progress, Row, Text } from 'lunabox';
import type { Context } from 'lunabox';
import type { UIToolCall } from '../chat';
import { DS, formatDuration, safeParseJson } from '../style';
import { clip } from '../tools';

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

/** 终端类工具展开卡片（复刻 DeepSeek Harness TerminalBlock） */
export function TerminalDetailCard({ ctx, k, call }: { ctx: Context; k: string; call: UIToolCall }) {
  const args = safeParseJson(call.args);
  const res = safeParseJson(call.result);
  const command = typeof args?.command === 'string' ? args.command : call.args || '';
  const cwd = typeof args?.cwd === 'string' ? args.cwd : '';
  const running = call.status === 'running' || call.status === 'streaming';
  const failed = call.status === 'error' || (typeof call.exitCode === 'number' && call.exitCode !== 0);
  const dotColor = call.status === 'waiting' ? DS.warning : running ? DS.accent : failed ? DS.error : DS.success;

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
        {call.status === 'waiting' ? (
          <Text text={ctx.i18n.t('chat.waiting')} size={12} color={DS.inkTertiary} />
        ) : running ? (
          <Row gap={6} align="center">
            <Progress k={`${k}-run`} indeterminate={true} />
            <Text text={call.status === 'streaming' ? ctx.i18n.t('tools.generatingCommand') : ctx.i18n.t('tools.runningCommand')} size={12} color={DS.inkTertiary} />
          </Row>
        ) : hasStructured ? (
          <>
            {stdout ? <CodeBlock k={`${k}-out`} code={stdout} copyable={true} /> : null}
            {stderr ? (
              <Column width="full" gap={4}>
                <Text text={ctx.i18n.t('tools.stderr')} size={11} weight="medium" color={DS.error} />
                <CodeBlock k={`${k}-err`} code={stderr} copyable={true} />
              </Column>
            ) : null}
            {!stdout && !stderr ? <Text text={ctx.i18n.t('tools.noTerminalOutput')} size={12} color={DS.inkCaption} /> : null}
          </>
        ) : fallbackResult ? (
          <CodeBlock k={`${k}-raw`} code={fallbackResult} copyable={true} />
        ) : (
          <Text text={ctx.i18n.t('tools.noOutput')} size={12} color={DS.inkCaption} />
        )}
      </Column>
    </Column>
  );
}

/** 网页抓取工具展开卡片（复刻 DeepSeek Harness WebBlock） */
export function WebDetailCard({ ctx, k, call }: { ctx: Context; k: string; call: UIToolCall }) {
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
          <Text text={url || ctx.i18n.t('tools.readPage')} size={12} color={DS.inkPrimary} maxLines={1} selectable={true} />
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
            <Text text={ctx.i18n.t('tools.fetching')} size={12} color={DS.inkTertiary} />
          </Row>
        ) : body ? (
          <CodeBlock k={`${k}-web`} code={clip(body, 3000)} copyable={true} />
        ) : (
          <Text text={ctx.i18n.t('tools.noBody')} size={12} color={DS.inkCaption} />
        )}
      </Column>
    </Column>
  );
}

/** 通用工具 IN / OUT 展开卡片（复刻 DeepSeek Harness ToolDetails） */
export function GenericToolDetailCard({ ctx, k, call }: { ctx: Context; k: string; call: UIToolCall }) {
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
            <Text text={ctx.i18n.t('tools.input')} size={11} weight="medium" color={DS.inkCaption} />
            <Text text={call.name || 'tool'} size={11} color={DS.inkTertiary} />
          </Row>
          {call.durationMs ? <Text text={formatDuration(call.durationMs)} size={11} color={DS.inkCaption} /> : null}
        </Row>
        <CodeBlock k={`${k}-args`} code={call.args || (call.status === 'streaming' ? '…' : '{}')} language="json" />
      </Column>
      <Column width="full" paddingX={12} paddingY={8} gap={6}>
        <Text text={isError ? ctx.i18n.t('tools.error') : ctx.i18n.t('tools.output')} size={11} weight="medium" color={isError ? DS.error : DS.inkCaption} />
        {call.result !== undefined ? (
          <CodeBlock k={`${k}-res`} code={call.result} copyable={true} />
        ) : call.status === 'waiting' ? (
          <Text text={ctx.i18n.t('chat.waiting')} size={12} color={DS.inkTertiary} />
        ) : running ? (
          <Row gap={6} align="center">
            <Progress k={`${k}-run`} indeterminate={true} />
            <Text text={call.status === 'streaming' ? ctx.i18n.t('tools.generatingArguments') : ctx.i18n.t('tools.running')} size={12} color={DS.inkTertiary} />
          </Row>
        ) : (
          <Text text={ctx.i18n.t('tools.noOutput')} size={12} color={DS.inkCaption} />
        )}
      </Column>
    </Column>
  );
}
