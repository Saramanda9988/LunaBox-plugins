import { Box, CodeBlock, Column, Icon, Row, ScrollArea, Text, Tooltip } from 'lunabox';
import type { Approval, ChatStore } from '../chat';
import { DS } from '../style';
import { COMPOSER_WIDTH } from './hooks';

const sections = {
  category: { label: '收藏夹', icon: 'folder-outline' },
  library: { label: '游戏库', icon: 'database' },
  delete: { label: '删除游戏记录', icon: 'delete-outline' },
  command: { label: '终端', icon: 'console-line' },
};

export function ApprovalCard({ item, count, store, compact }: {
  item: Approval;
  count: number;
  store: ChatStore;
  compact: boolean;
}) {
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
      {item.cwd ? <Text text={'工作目录 · ' + item.cwd} size={12} color={DS.inkTertiary} selectable wrap /> : null}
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
          {count > 1 ? <Text text={`· ${count} 项待批准`} size={12} color={DS.inkTertiary} /> : null}
        </Row>
        {long ? <ScrollArea k={'details-' + item.id} height={compact ? 136 : 156}>{body}</ScrollArea> : body}
        <Row width="full" justify="between" align="center" gap={6}>
          <Tooltip content="停止回复并取消全部待处理申请">
            <Row k="stop" label="停止回复" height={30} radius="full" gap={3} paddingX={5}
              align="center" hoverBackground={DS.errorSoft} onPress={() => store.abort()}>
              <Icon name="stop" size={15} color={DS.inkTertiary} />
              {!compact ? <Text text="停止回复" size={12} color={DS.inkTertiary} /> : null}
            </Row>
          </Tooltip>
          <Row align="center" gap={8}>
            <Row k="deny" label="拒绝" align="center" height={32} paddingX={10} gap={7} radius="full"
              border borderColor={DS.borderMedium} hoverBackground={DS.hoverBg} onPress={deny}>
              <Text text="拒绝" size={13} color={DS.inkSecondary} />
              <Box background={DS.pillBg} paddingX={6} paddingY={1} radius={6}>
                <Text text="Esc" size={11} color={DS.inkSecondary} />
              </Box>
            </Row>
            <Row k="allow" label="允许一次" align="center" height={32} paddingX={11} gap={7} radius="full"
              background={danger ? DS.errorSoft : DS.accentSoft} hoverBackground={danger ? DS.errorSoft : DS.pillHoverBg}
              border={1.5} borderColor={danger ? DS.error : DS.accent} onPress={allow} {...allowKeys}>
              <Text text="允许一次" weight="medium" size={13} color={danger ? DS.error : DS.inkPrimary} />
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
