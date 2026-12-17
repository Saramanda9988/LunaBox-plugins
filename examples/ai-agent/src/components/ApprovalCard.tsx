import { Box, CodeBlock, Column, Icon, Row, ScrollArea, Text, Tooltip } from 'lunabox';
import type { Context } from 'lunabox';
import type { Approval, ChatStore } from '../chat';
import { DS } from '../style';
import { COMPOSER_WIDTH } from './hooks';

export function ApprovalCard({ ctx, item, count, store, compact }: {
  ctx: Context;
  item: Approval;
  count: number;
  store: ChatStore;
  compact: boolean;
}) {
  const sections = {
    category: { label: ctx.i18n.t('approval.category'), icon: 'folder-outline' },
    library: { label: ctx.i18n.t('approval.library'), icon: 'database' },
    delete: { label: ctx.i18n.t('approval.delete'), icon: 'delete-outline' },
    command: { label: ctx.i18n.t('approval.terminal'), icon: 'console-line' },
  };
  const section = sections[item.kind];
  const danger = item.kind === 'delete';
  const deny = () => store.answerApproval(item.id, false);
  const allow = () => store.answerApproval(item.id, true);
  const keyboard = { onEscape: deny };
  const allowKeys = { autoFocus: true, onEnter: allow };
  const body = (
    <Column width="full" gap={8}>
      <Text text={item.title} size={14} lineHeight={21} weight="medium" color={DS.inkPrimary} wrap />
      {item.reason ? <Text text={item.reason} size={13} color={DS.inkSecondary} wrap /> : null}
      {item.cwd ? <Text text={ctx.i18n.t('approval.cwd', { path: item.cwd })} size={12} color={DS.inkTertiary} selectable wrap /> : null}
      {item.kind === 'command' ? (
        <CodeBlock code={item.detail} />
      ) : (
        <Box width="full" background={DS.detailCardBg} radius={9} paddingX={12} paddingY={8}>
          <Text text={item.detail} size={13} lineHeight={20} color={DS.inkSecondary} selectable wrap />
        </Box>
      )}
    </Column>
  );
  const content = [item.title, item.reason, item.cwd, item.detail].filter(Boolean).join('\n');
  const long = content.length > (compact ? 75 : 150) || content.split('\n').length > 4;
  return (
    <Box width="full" shrink={0} paddingX={compact ? 0 : 24} paddingBottom={compact ? 0 : 16} paddingTop={6}>
      <Column k={item.id} width="full" maxWidth={compact ? undefined : COMPOSER_WIDTH} centerX={!compact}
        background={DS.composerBg} radius={18} border borderColor={DS.borderMedium}
        padding={compact ? 12 : 16} gap={12} {...keyboard}>
        <Row width="full" align="center" gap={7}>
          <Icon name={section.icon} size={16} color={danger ? DS.error : DS.inkTertiary} />
          <Text text={section.label} size={12} color={danger ? DS.error : DS.inkTertiary} />
          {count > 1 ? <Text text={ctx.i18n.t('approval.pending', { count })} size={12} color={DS.inkTertiary} /> : null}
        </Row>
        {long ? <ScrollArea k={'details-' + item.id} height={compact ? 136 : 156}>{body}</ScrollArea> : body}
        <Row width="full" justify="between" align="center" gap={6}>
          <Tooltip content={ctx.i18n.t('approval.stop')}>
            <Row k="stop" label={ctx.i18n.t('chat.stop')} height={30} radius="full" gap={3} paddingX={5}
              align="center" hoverBackground={DS.errorSoft} onPress={() => store.abort()}>
              <Icon name="stop" size={15} color={DS.inkTertiary} />
              {!compact ? <Text text={ctx.i18n.t('chat.stop')} size={12} color={DS.inkTertiary} /> : null}
            </Row>
          </Tooltip>
          <Row align="center" gap={8}>
            <Row k="deny" label={ctx.i18n.t('approval.reject')} align="center" height={32} paddingX={10} gap={7} radius="full"
              border borderColor={DS.borderMedium} hoverBackground={DS.hoverBg} onPress={deny}>
              <Text text={ctx.i18n.t('approval.reject')} size={13} color={DS.inkSecondary} />
              <Box background={DS.pillBg} paddingX={6} paddingY={1} radius={6}>
                <Text text={ctx.i18n.t('approval.escape')} size={11} color={DS.inkSecondary} />
              </Box>
            </Row>
            <Row k="allow" label={ctx.i18n.t('approval.once')} align="center" height={32} paddingX={11} gap={7} radius="full"
              background={danger ? DS.errorSoft : DS.accentSoft} hoverBackground={danger ? DS.errorSoft : DS.pillHoverBg}
              border={1.5} borderColor={danger ? DS.error : DS.accent} onPress={allow} {...allowKeys}>
              <Text text={ctx.i18n.t('approval.once')} weight="medium" size={13} color={danger ? DS.error : DS.inkPrimary} />
              <Box background={DS.hoverBg} paddingX={6} paddingY={1} radius={6}>
                <Text text="↵" size={12} color={DS.inkSecondary} />
              </Box>
            </Row>
          </Row>
        </Row>
      </Column>
    </Box>
  );
}
