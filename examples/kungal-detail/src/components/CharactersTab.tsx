import { Column, Grid, Image, Row, Text, useEffect, useState } from 'lunabox';
import type { Context } from 'lunabox';
import { isSensitive, langOrder, nameOf, rosterLabel, rosterRank, voicesOf } from '../format';
import type { DetailStore } from '../store';
import type { NmCharacter, SlotRenderProps } from '../types';
import { SectionTitle, Segmented, StatusView } from './common';

const SPOILER_RANK: Record<string, number> = { none: 0, minor: 1, major: 2 };

/**
 * 宿主 Grid 的 minColWidth 是按整个主区宽度估算列数的，而标签页只占详情页左栏（约 580–860px），
 * 用它会排出十来列窄卡片，所以这里直接定列数。
 */
const CHAR_COLS = 5;
const AVATAR_H = 220;
const FIGURE_H = 280;

export function createCharactersTab(ctx: Context, store: DetailStore) {
  return function CharactersTab({ game, blurNsfw }: SlotRenderProps) {
    const state = store.useGameDetail(game);
    const work = state.detail;
    const gameId = game?.id ? String(game.id) : '';
    const order = langOrder(ctx.i18n.getLanguage());
    const cfg = store.getConfig();

    const [view, setView] = useState<'avatar' | 'figure'>('avatar');
    const [revealed, setRevealed] = useState<Record<string, boolean>>({});
    useEffect(() => {
      setRevealed({});
    }, [gameId]);

    if (!work) {
      return <StatusView ctx={ctx} k="chars" state={state} store={store} game={game} what={ctx.i18n.t('tabs.characters')} />;
    }

    // 角色的剧透等级与标签共用「剧透」设置
    const ceiling = SPOILER_RANK[cfg.spoiler || 'none'] ?? 0;
    const all = (work.characters || [])
      .filter((c) => (SPOILER_RANK[c.spoiler || 'none'] ?? 0) <= ceiling)
      .sort((a, b) => rosterRank(a.roster_role) - rosterRank(b.roster_role));
    const hasFigures = all.some((c) => c.figure?.url);
    const useFigure = view === 'figure' && hasFigures;

    const renderCard = (c: NmCharacter) => {
      const img = (useFigure ? c.figure || c.image : c.image || c.figure) || null;
      const blurred = Boolean(blurNsfw) && isSensitive(img, Boolean(cfg.blurSuggestive)) && !revealed[c.id];
      const name = nameOf(c, order);
      const cv = voicesOf(c, order);
      return (
        <Column
          key={`char-${c.id}`}
          gap={6}
          width="full"
          height="full"
          padding={8}
          radius={14}
          background="cardBg"
          border={1}
          borderColor="cardBorder"
        >
          {img?.url ? (
            <Image
              k={`char-img-${c.id}`}
              src={img.url}
              width="full"
              height={useFigure ? FIGURE_H : AVATAR_H}
              radius={10}
              fit={useFigure ? 'contain' : 'cover'}
              transparent={useFigure}
              blur={blurred}
              previewable={!blurred}
              onPress={blurred ? () => setRevealed((prev) => ({ ...prev, [c.id]: true })) : undefined}
            />
          ) : (
            <Column
              k={`char-ph-${c.id}`}
              width="full"
              height={useFigure ? FIGURE_H : AVATAR_H}
              radius={10}
              background="chipBg"
              align="center"
              justify="center"
            >
              <Text text={ctx.i18n.t('characters.noImage')} size="xs" tone="faint" />
            </Column>
          )}
          <Row gap={6} align="center" width="full">
            <Text text={rosterLabel(c.roster_role)} size="xs" weight="medium" color="accentSoftText" wrap={false} />
            <Column grow={1} basis={0} minWidth={0}>
              <Text text={name} size="sm" weight="semibold" tone="strong" maxLines={1} selectable={true} />
            </Column>
          </Row>
          {name !== c.display_name ? <Text text={c.display_name} size="xs" tone="muted" maxLines={1} /> : null}
          {cv ? <Text text={ctx.i18n.t('characters.voice', { actor: cv })} size="xs" tone="muted" maxLines={1} /> : null}
        </Column>
      );
    };

    return (
      <Column k={`chars-${gameId}`} gap="lg" width="full">
        <SectionTitle
          k="chars-title"
          title={ctx.i18n.t('tabs.cast')}
          extra={
            hasFigures ? (
              <Segmented
                k="chars-view"
                value={view}
                items={[
                  { key: 'avatar', label: ctx.i18n.t('characters.avatar') },
                  { key: 'figure', label: ctx.i18n.t('characters.figure') },
                ]}
                onChange={setView}
              />
            ) : null
          }
        />
        {all.length === 0 ? (
          <Text text={ctx.i18n.t('characters.empty')} size="sm" tone="muted" />
        ) : (
          <Grid k="chars-grid" cols={CHAR_COLS} gap="md">
            {all.map(renderCard)}
          </Grid>
        )}
      </Column>
    );
  };
}
