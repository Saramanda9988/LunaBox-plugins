import { Box, Column, Icon, IconButton, Row, ScrollArea, Text } from 'lunabox';
import type { Context } from 'lunabox';
import type { ChatSnapshot, ChatStore } from '../chat';
import { DS } from '../style';

export type Menu = 'mode' | 'model';

// ScrollArea 会构建所有子节点。为聊天记录和侧栏预留宿主的界面节点预算。
export const MODELS_PER_PAGE = 48;

export function ComposerMenu({ menu, ctx, snap, store, compact, close, modelPage, setModelPage }: {
  menu: Menu;
  ctx: Context;
  snap: ChatSnapshot;
  store: ChatStore;
  compact: boolean;
  close: () => void;
  modelPage: number;
  setModelPage: (page: number) => void;
}) {
  const { selected, options } = snap.settings;
  const pages = Math.ceil(options.length / MODELS_PER_PAGE);
  const page = Math.min(modelPage, Math.max(0, pages - 1));
  const visible = options.slice(page * MODELS_PER_PAGE, (page + 1) * MODELS_PER_PAGE);
  const mode = menu === 'mode';
  const offset = compact ? 0 : 36;
  return (
    <Column k={'menu-' + menu} position="absolute" bottom={38} zIndex={2}
      left={mode ? offset : undefined} right={mode ? undefined : offset}
      width="full" maxWidth={compact ? 260 : 300} padding={6} radius={16} shadow="md"
      background={DS.composerBg} border borderColor={DS.borderHairline}>
      <Row width="full" paddingX={10} paddingY={6} justify="between" align="center">
        <Text text={mode ? '访问权限' : '选择模型'} size={12} color={DS.inkTertiary} />
        {!mode && pages > 1 ? (
          <Row align="center" gap={4}>
            <IconButton icon="chevron-left" label="上一页模型" size="sm" disabled={page === 0}
              onPress={() => setModelPage(page - 1)} />
            <Text text={`第 ${page + 1} 页，共 ${pages} 页`} size={11} color={DS.inkTertiary} />
            <IconButton icon="chevron-right" label="下一页模型" size="sm" disabled={page + 1 >= pages}
              onPress={() => setModelPage(page + 1)} />
          </Row>
        ) : null}
      </Row>
      {mode ? [false, true].map(full => {
        const title = full ? '完全访问' : '请求批准';
        return (
          <Row k={full ? 'full' : 'ask'} label={title} width="full" gap={8} paddingX={10} paddingY={8}
            radius={10} align="center" hoverBackground={DS.hoverBg}
            onPress={() => { close(); void store.setFullAccess(full); }}>
            <Icon name={full ? 'shield-key-outline' : 'shield-check'} size={16} color={full ? DS.warning : DS.inkSecondary} />
            <Column grow={1} basis={0} minWidth={0} gap={3}>
              <Text text={title} size={13} color={DS.inkPrimary} />
              <Text text={full ? '自动修改游戏库和执行命令，仅限此会话' : '修改游戏库和执行命令前逐次确认'}
                size={11} color={DS.inkTertiary} wrap />
            </Column>
            {snap.fullAccess === full ? <Icon name="check" size={16} color={DS.inkSecondary} /> : null}
          </Row>
        );
      }) : (
        <Column width="full">
          {options.length ? (
            <ScrollArea k={'model-list-' + page} height={Math.min(visible.length, 8) * 34}>
              {visible.map(o => (
                <Row k={o.key} label={o.provider + ' · ' + o.model} height={34} shrink={0}
                  width="full" paddingX={10} radius={10} align="center" gap={8} hoverBackground={DS.hoverBg}
                  onPress={() => { close(); store.selectModel(o.key); }}>
                  <Box grow={1} basis={0} minWidth={0}>
                    <Text text={o.model} size={13} color={DS.inkPrimary} maxLines={1} />
                  </Box>
                  <Box maxWidth={88}>
                    <Text text={o.provider} size={11} color={DS.inkTertiary} maxLines={1} />
                  </Box>
                  <Box width={16} shrink={0}>
                    {o.key === selected?.key ? <Icon name="check" size={16} color={DS.inkSecondary} /> : null}
                  </Box>
                </Row>
              ))}
            </ScrollArea>
          ) : (
            <Box paddingX={10} paddingY={8}>
              <Text text="请先添加供应商和模型" size={13} color={DS.inkSecondary} />
            </Box>
          )}
          <Box height={1} width="full" background={DS.borderHairline} marginY={4} />
          <Row k="manage-models" label="管理供应商与模型" width="full" gap={8} paddingX={10} height={32}
            align="center" radius={10} hoverBackground={DS.hoverBg}
            onPress={() => {
              close();
              if (compact) ctx.ui.closeDrawer();
              ctx.ui.navigate('/plugins/example-ai-agent');
            }}>
            <Icon name="cog-outline" size={15} color={DS.inkTertiary} />
            <Text text="管理供应商与模型" color={DS.inkSecondary} size={12} />
          </Row>
        </Column>
      )}
    </Column>
  );
}
