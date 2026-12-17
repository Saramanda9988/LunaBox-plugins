// 对话顶部标题栏：抽屉紧凑模式显示会话选择器与快捷按钮，整页模式显示当前标题与运行状态。
import { Box, IconButton, Row, Select, Text } from 'lunabox';
import type { Context } from 'lunabox';
import type { ChatSnapshot, ChatStore } from '../chat';
import { DS } from '../style';

export function ChatHeader({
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
  const activeTitle = snap.sessions.find((s) => s.id === snap.activeId)?.title || ctx.i18n.t('chat.new');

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
            label={ctx.i18n.t('chat.settings')}
            size="sm"
            onPress={() => ctx.ui.navigate('/plugins/example-ai-agent')}
          />
          <IconButton
            k="new-chat"
            icon="plus"
            label={ctx.i18n.t('chat.new')}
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
          <Text text={snap.compacting ? ctx.i18n.t('chat.compacting') : snap.approval ? ctx.i18n.t('chat.waiting') : ctx.i18n.t('chat.running')} size={11} color={DS.accentText} wrap={false} />
        </Row>
      ) : null}
    </Row>
  );
}
