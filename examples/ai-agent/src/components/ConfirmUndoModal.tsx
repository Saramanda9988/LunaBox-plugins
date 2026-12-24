// 撤回确认弹窗：展示将受影响的已执行变更清单，支持默认勾选倒序回退游戏库变更。
import { Box, Button, Checkbox, Column, Icon, IconButton, Row, ScrollArea, Text, useEffect, useState } from 'lunabox';
import type { Context } from 'lunabox';
import type { UndoMutation } from '../chat';
import { DS } from '../style';

function mutationIcon(m: UndoMutation): string {
  switch (m.kind) {
    case 'update_game':
      return 'pencil-outline';
    case 'update_game_metadata':
      return 'database-sync-outline';
    case 'create_game':
      return 'plus-circle-outline';
    case 'delete_games':
      return 'delete-outline';
    case 'set_game_tags':
      return 'tag-edit-outline';
    case 'create_category':
    case 'category_membership':
      return 'folder-plus-outline';
    case 'run_command':
      return 'console-line';
  }
}

function mutationLabel(ctx: Context, m: UndoMutation): string {
  switch (m.kind) {
    case 'update_game': {
      const fields = Object.keys(m.after || {}).join(', ');
      return ctx.i18n.t('undo.itemUpdateGame', { name: m.gameName, fields });
    }
    case 'update_game_metadata':
      return ctx.i18n.t('undo.itemUpdateGameMetadata', { name: m.gameName, detail: m.detail });
    case 'create_game':
      return ctx.i18n.t('undo.itemCreateGame', { name: m.gameName });
    case 'delete_games': {
      const names = m.games.slice(0, 2).map((g) => g.input.name).join(', ');
      return m.games.length > 2
        ? ctx.i18n.t('undo.itemDeleteGamesMore', { count: m.games.length, names })
        : ctx.i18n.t('undo.itemDeleteGames', { count: m.games.length, names });
    }
    case 'set_game_tags':
      return ctx.i18n.t('undo.itemSetTags', { name: m.gameName });
    case 'create_category':
      return ctx.i18n.t('undo.itemCreateCategory', { name: m.categoryName });
    case 'category_membership':
      return m.action === 'add'
        ? ctx.i18n.t('undo.itemAddToCategory', { count: m.gameIds.length, name: m.categoryName })
        : ctx.i18n.t('undo.itemRemoveFromCategory', { count: m.gameIds.length, name: m.categoryName });
    case 'run_command':
      return ctx.i18n.t('undo.itemRunCommand', { command: m.summary || m.command });
  }
}

export function ConfirmUndoModal({
  ctx,
  messageId,
  mutations,
  busy,
  onCancel,
  onConfirm,
}: {
  ctx: Context;
  messageId: string;
  mutations: UndoMutation[];
  busy: boolean;
  onCancel: () => void;
  onConfirm: (revertMutations: boolean) => void;
}) {
  const reversibleCount = mutations.filter((m) => m.reversible).length;
  const [revert, setRevert] = useState(reversibleCount > 0);

  useEffect(() => {
    setRevert(reversibleCount > 0);
  }, [messageId, reversibleCount]);

  const subtitle =
    reversibleCount === 0
      ? ctx.i18n.t('undo.descIrreversibleOnly')
      : revert
        ? ctx.i18n.t('undo.descWithRevert', { count: reversibleCount })
        : ctx.i18n.t('undo.descConversationOnly');

  const listBody = (
    <Column width="full" gap={6}>
      {mutations.map((m) => (
        <Row
          k={m.id}
          width="full"
          align="center"
          gap={8}
          paddingX={10}
          paddingY={7}
          radius={8}
          background={DS.detailCardBg}
          border={true}
          borderColor={DS.borderSubtle}
        >
          <Icon
            name={mutationIcon(m)}
            size={14}
            color={m.reversible ? DS.inkSecondary : DS.warning}
          />
          <Box grow={1} basis={0} minWidth={0}>
            <Text
              text={mutationLabel(ctx, m)}
              size={12}
              color={m.reversible ? DS.inkPrimary : DS.inkSecondary}
              maxLines={2}
            />
          </Box>
          {!m.reversible ? (
            <Box background={DS.errorSoft} radius="full" paddingX={7} paddingY={2} shrink={0}>
              <Text text={ctx.i18n.t('undo.cannotRevert')} size={10} weight="medium" color={DS.warning} wrap={false} />
            </Box>
          ) : null}
        </Row>
      ))}
    </Column>
  );

  return (
    <Box
      k={`confirm-undo-${messageId}`}
      modal={true}
      onClose={() => {
        if (!busy) onCancel();
      }}
      maxWidth={480}
      label={ctx.i18n.t('common.close')}
    >
      <Column width="full" gap={12}>
        <Row width="full" align="center" justify="between">
          <Text text={ctx.i18n.t('undo.title')} size={18} weight="semibold" color={DS.inkPrimary} />
          <IconButton
            k="undo-close"
            icon="close"
            label={ctx.i18n.t('common.close')}
            disabled={busy}
            onPress={onCancel}
          />
        </Row>

        <Text text={subtitle} size={13} lineHeight={20} color={DS.inkSecondary} wrap={true} />

        {reversibleCount > 0 ? (
          <Box paddingY={2}>
            <Checkbox
              k="undo-revert-check"
              checked={revert}
              disabled={busy}
              label={ctx.i18n.t('undo.revertCheckbox', { count: reversibleCount })}
              onChange={setRevert}
            />
          </Box>
        ) : null}

        {mutations.length > 5 ? (
          <ScrollArea k={`undo-list-${messageId}`} height={210}>
            {listBody}
          </ScrollArea>
        ) : (
          listBody
        )}

        <Row width="full" justify="end" gap={8} marginTop={4}>
          <Button
            k="undo-cancel"
            label={ctx.i18n.t('common.cancel')}
            variant="ghost"
            disabled={busy}
            onPress={onCancel}
          />
          <Button
            k="undo-confirm"
            label={busy ? ctx.i18n.t('undo.reverting') : ctx.i18n.t('undo.confirm')}
            variant="primary"
            disabled={busy}
            onPress={() => onConfirm(revert && reversibleCount > 0)}
          />
        </Row>
      </Column>
    </Box>
  );
}
