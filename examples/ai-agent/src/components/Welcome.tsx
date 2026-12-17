// 空会话欢迎页：未配置 API Key 时引导前往设置，已配置时展示推荐快捷指令。
import { Box, Button, Column, Empty, Icon, Row, Text } from 'lunabox';
import type { Context } from 'lunabox';
import type { ChatStore } from '../chat';
import { DS } from '../style';

export function Welcome({ ctx, store, configured, fullAccess }: { ctx: Context; store: ChatStore; configured: boolean; fullAccess: boolean }) {
  const SUGGESTIONS = [
    ctx.i18n.t('welcome.recent'),
    ctx.i18n.t('welcome.organize'),
    ctx.i18n.t('welcome.tag'),
    ctx.i18n.t('welcome.add'),
  ];
  if (!configured) {
    return (
      <Column gap="md" align="center" paddingY="xl" width="full">
        <Empty
          icon="robot-happy"
          title={ctx.i18n.t('welcome.unconfigured')}
          description={ctx.i18n.t('welcome.setup')}
        />
        <Row gap="sm">
          <Button
            k="go-settings"
            label={ctx.i18n.t('providers.openAI')}
            icon="cog-outline"
            variant="primary"
            onPress={() => ctx.ui.navigate('/settings')}
          />
          <Button
            k="go-plugin"
            label={ctx.i18n.t('chat.settings')}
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
        <Text text={ctx.i18n.t('welcome.title')} size={20} weight="semibold" color={DS.inkPrimary} />
        <Text
          text={fullAccess
            ? ctx.i18n.t('welcome.full')
            : ctx.i18n.t('welcome.ask')}
          size={13}
          color={fullAccess ? DS.warning : DS.inkTertiary}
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
