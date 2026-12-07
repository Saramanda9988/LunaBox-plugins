// 左侧窄会话栏（仿 DeepSeek Harness：紧凑 30px 会话行，默认显示标题+时间，hover 出现 ··· 更多下拉菜单）。
import { Box, Column, DropdownMenu, Icon, IconButton, Input, Row, ScrollArea, Text, useState } from 'lunabox';
import type { ChatStore } from '../chat';
import { DS, formatRelativeTime } from '../style';
import { useChat } from './hooks';

export function SessionList({ store, safeTop = 0 }: { store: ChatStore; safeTop?: number }) {
  const snap = useChat(store);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');

  const startRename = (id: string, title: string) => {
    setRenamingId(id);
    setRenameText(title);
  };
  const commitRename = (val?: string) => {
    if (renamingId) {
      const next = (val ?? renameText).trim();
      if (next) store.renameSession(renamingId, next);
    }
    setRenamingId(null);
    setRenameText('');
  };

  return (
    <Column
      width={228}
      shrink={0}
      height="full"
      paddingTop={safeTop + 14}
      paddingBottom={14}
      paddingX={14}
      gap={10}
    >
      <Row
        k="new-session"
        width="full"
        height={32}
        radius={8}
        background={DS.sidebarActionBg}
        hoverBackground={DS.sidebarActionHover}
        border={true}
        borderColor={DS.borderSubtle}
        align="center"
        justify="center"
        gap={6}
        disabled={snap.running}
        label="新对话"
        onPress={() => store.newSession()}
      >
        <Icon name="plus-circle-outline" size={14} color={DS.inkPrimary} />
        <Text text="新对话" size={13} weight="medium" color={DS.inkPrimary} wrap={false} />
      </Row>

      <Row width="full" justify="between" align="center" paddingX={6} paddingTop={2}>
        <Text text="会话" size={11} weight="medium" color={DS.inkCaption} />
        <Text text={`${snap.sessions.length}`} size={11} color={DS.inkCaption} />
      </Row>

      <ScrollArea k="sessions" grow={1} gap={2}>
        {snap.sessions.map((s) => {
          const active = s.id === snap.activeId;
          const isRenaming = renamingId === s.id;
          if (isRenaming) {
            return (
              <Row k={`session-rename-${s.id}`} width="full" gap={4} align="center" paddingX={2} paddingY={2}>
                <Box grow={1} basis={0} minWidth={0}>
                  <Input
                    k={`rename-input-${s.id}`}
                    value={renameText}
                    placeholder="输入会话标题"
                    onChange={setRenameText}
                    onSubmit={(v) => commitRename(v)}
                  />
                </Box>
                <IconButton
                  k={`rename-ok-${s.id}`}
                  icon="check"
                  label="确认重命名"
                  size="sm"
                  onPress={() => commitRename()}
                />
              </Row>
            );
          }

          return (
            <Row
              k={`session-${s.id}`}
              gap={6}
              align="center"
              width="full"
              height={30}
              radius={8}
              paddingX={8}
              background={active ? DS.activeBg : undefined}
              hoverBackground={active ? undefined : DS.hoverBg}
              label={s.title}
              onPress={() => store.switchSession(s.id)}
            >
              {s.pinned ? <Icon name="star" size={11} color={DS.inkCaption} /> : null}
              <Box grow={1} basis={0} minWidth={0}>
                <Text
                  text={s.title}
                  size={13}
                  weight={active ? 'medium' : 'normal'}
                  color={active ? DS.inkPrimary : DS.inkSecondary}
                  maxLines={1}
                />
              </Box>
              <Box hideOnHover={true} shrink={0}>
                <Text text={formatRelativeTime(s.updatedAt)} size={11} color={DS.inkCaption} wrap={false} />
              </Box>
              <DropdownMenu
                k={`session-menu-${s.id}`}
                showOnHover={true}
                icon="dots-horizontal"
                label="会话操作"
                size="sm"
                align="start"
                minWidth={152}
                items={[
                  {
                    key: 'pin',
                    label: s.pinned ? '取消置顶' : '置顶对话',
                    icon: s.pinned ? 'star' : 'star-outline',
                  },
                  {
                    key: 'rename',
                    label: '重命名',
                    icon: 'pencil-outline',
                  },
                  {
                    key: 'duplicate',
                    label: '复制会话',
                    icon: 'content-copy',
                    disabled: snap.running,
                  },
                  {
                    key: 'delete',
                    label: '删除对话',
                    icon: 'delete-outline',
                    danger: true,
                    dividerBefore: true,
                    disabled: active && snap.running,
                  },
                ]}
                onSelect={(action) => {
                  if (action === 'pin') store.togglePinSession(s.id);
                  else if (action === 'rename') startRename(s.id, s.title);
                  else if (action === 'duplicate') store.duplicateSession(s.id);
                  else if (action === 'delete') store.deleteSession(s.id);
                }}
              />
            </Row>
          );
        })}
      </ScrollArea>
    </Column>
  );
}
