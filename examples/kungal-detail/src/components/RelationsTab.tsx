import { Column, Grid, Image, Spacer, Text } from 'lunabox';
import type { Context } from 'lunabox';
import { formatDate, isSensitive, langOrder, nameOf, workPageUrl } from '../format';
import type { DetailStore } from '../store';
import type { NmWorkBasic, SlotRenderProps } from '../types';
import { SectionTitle, StatusView } from './common';

/** 宿主 Grid 按整个主区宽度估列数，标签页只占左栏，所以固定列数（见 CharactersTab） */
const WORK_COLS = 4;
const WORK_COVER_H = 260;

export function createRelationsTab(ctx: Context, store: DetailStore) {
  return function RelationsTab({ game, blurNsfw }: SlotRenderProps) {
    const mediumLabels: Record<string, string> = {
      galgame: 'Galgame',
      anime: ctx.i18n.t('relations.anime'),
      manga: ctx.i18n.t('relations.manga'),
      novel: ctx.i18n.t('relations.novel'),
      music: ctx.i18n.t('relations.music'),
    };
    const state = store.useGameDetail(game);
    const work = state.detail;
    const gameId = game?.id ? String(game.id) : '';
    const order = langOrder(ctx.i18n.getLanguage());
    const blurSuggestive = Boolean(store.getConfig().blurSuggestive);

    // hooks 不能放在条件分支后面：没有系列时传空串，store 不会发请求
    const firstSeries = work?.series?.[0];
    const seriesState = store.useSeries(firstSeries?.id || '');

    if (!work) {
      return <StatusView ctx={ctx} k="rel" state={state} store={store} game={game} what={ctx.i18n.t('tabs.related')} />;
    }

    /** 作品卡：封面 + 关系 / 类型 + 名称 + 日期；被鲲 Galgame 认领的作品可点开网页 */
    const card = (w: NmWorkBasic, key: string, badge: string, current: boolean) => {
      const url = workPageUrl(w);
      const cover = w.cover || null;
      const blurred = Boolean(blurNsfw) && (isSensitive(cover, blurSuggestive) || (w.content_rating === 'r18' && !cover));
      return (
        <Column
          key={key}
          gap={6}
          width="full"
          height="full"
          padding={8}
          radius={14}
          background={current ? 'accentSoft' : 'cardBg'}
          border={1}
          borderColor={current ? 'accent' : 'cardBorder'}
          hoverBackground={url && !current ? 'chipBg' : undefined}
          label={nameOf(w, order)}
          onPress={url && !current ? () => ctx.shell.openURL(url) : undefined}
        >
          {cover?.url ? (
            <Image k={`${key}-cover`} src={cover.url} width="full" height={WORK_COVER_H} radius={10} fit="cover" blur={blurred} />
          ) : (
            <Column k={`${key}-nocover`} width="full" height={WORK_COVER_H} radius={10} background="chipBg" align="center" justify="center">
              <Text text={mediumLabels[w.medium || ''] || ctx.i18n.t('relations.noCover')} size="xs" tone="faint" />
            </Column>
          )}
          <Text text={badge} size="xs" weight="medium" color="accentSoftText" maxLines={1} />
          <Text text={nameOf(w, order)} size="sm" weight="semibold" tone="strong" />
          {/* 标题换行数不同时，把日期压到卡片底部，同一行的卡片底边对齐 */}
          <Spacer />
          <Text
            text={[formatDate(w.release_date, w.release_date_precision), w.content_rating === 'r18' ? ctx.i18n.t('header.adult') : '']
              .filter(Boolean)
              .join(' · ') || ' '}
            size="xs"
            tone="muted"
            maxLines={1}
          />
        </Column>
      );
    };

    const members = seriesState.works
      .slice()
      .sort((a, b) => String(a.release_date || '9999').localeCompare(String(b.release_date || '9999')));
    const relations = work.relations || [];
    const otherSeries = (work.series || []).slice(1);

    return (
      <Column k={`rel-${gameId}`} gap={28} width="full">
        {firstSeries ? (
          <Column k="series-sec" gap="md" width="full">
            <SectionTitle k="series-title" title={ctx.i18n.t('relations.series', { name: firstSeries.display_name })} />
            {seriesState.loading && members.length === 0 ? (
              <Text text={ctx.i18n.t('relations.loading')} size="sm" tone="muted" />
            ) : seriesState.error && members.length === 0 ? (
              <Text text={seriesState.error} size="sm" tone="danger" />
            ) : (
              <Grid k="series-grid" cols={WORK_COLS} gap="md">
                {members.map((w) =>
                  card(w, `series-${w.id}`, mediumLabels[w.medium || ''] || 'Galgame', w.id === work.id),
                )}
              </Grid>
            )}
            {otherSeries.length > 0 ? (
              <Text
                text={ctx.i18n.t('relations.also', { series: otherSeries.map((s) => s.display_name).join('、') })}
                size="xs"
                tone="muted"
              />
            ) : null}
          </Column>
        ) : null}

        {relations.length > 0 ? (
          <Column k="relations-sec" gap="md" width="full">
            <SectionTitle k="relations-title" title={ctx.i18n.t('tabs.related')} />
            <Grid k="relations-grid" cols={WORK_COLS} gap="md">
              {relations.map((r, i) =>
                card(
                  r.work,
                  `relation-${r.work.id}-${i}`,
                  [r.phrase || r.relation_type, mediumLabels[r.work.medium || ''] || ''].filter(Boolean).join(' · '),
                  false,
                ),
              )}
            </Grid>
          </Column>
        ) : null}

        {!firstSeries && relations.length === 0 ? (
          <Text text={ctx.i18n.t('relations.empty')} size="sm" tone="muted" />
        ) : null}
      </Column>
    );
  };
}
