// 空会话欢迎页：未配置 API Key 时引导前往设置，已配置时展示推荐快捷指令。
import { Box, Button, Column, Empty, Icon, Row, Text } from 'lunabox';
import type { Context } from 'lunabox';
import type { ChatStore } from '../chat';
import { DS } from '../style';

const SUGGESTIONS = [
  '列出我正在玩和最近玩过的游戏',
  '帮我把「想玩」的游戏按题材整理到收藏夹，先给我看方案',
  '帮我给没有标签的游戏补上标签',
  '根据官网把一个新游戏加入游戏库：',
];

export function Welcome({ ctx, store, configured, fullAccess }: { ctx: Context; store: ChatStore; configured: boolean; fullAccess: boolean }) {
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
          text={fullAccess
            ? '此会话允许助手自动修改游戏库、删除游戏记录和执行命令。'
            : '查询游戏库或从官网获取游戏信息。修改游戏库和执行命令前会请求批准。'}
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
