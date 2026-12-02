import { Badge, Box, Column, Icon, IconButton, NativeSlot, Row, Skeleton, Text, Button } from 'lunabox';
import type { Context, VNode } from 'lunabox';
import {
  SOURCE_LABEL,
  formatCount,
  formatMinutes,
  formatScore,
  langOrder,
  languageLabel,
  platformLabel,
  ratingScale,
  releaseFacets,
  sortBySource,
  workPageUrl,
  workTitles,
} from '../format';
import type { DetailStore } from '../store';
import type { NmRating, SlotRenderProps } from '../types';
import { Chip } from './common';

const COVER_W = 200;
const CARD_PAD = 20;
const CARD_GAP = 24;
const PAGE_PAD_X = 32;
/** 别名最多显示的个数，剩下的折成「+N」 */
const ALIAS_LIMIT = 8;

/** 评分格：来源 / 分数 + 刻度 / 人数；鲲 Galgame 自己的评分用 flat 主色突出 */
function RatingTile({ k, rating }: { k: string; rating: NmRating }) {
  const scale = ratingScale(rating.source);
  const own = rating.source === 'nextmoe';
  return (
    <Column
      k={k}
      gap={2}
      paddingX={12}
      paddingY={8}
      radius={12}
      minWidth={88}
      background={own ? 'accentSoft' : 'chipBg'}
    >
      <Text text={SOURCE_LABEL[rating.source] || rating.source} size="xs" tone="muted" wrap={false} />
      <Row gap={3} align="end">
        <Text
          text={formatScore(Number(rating.score), scale)}
          size="xl"
          weight="bold"
          color={own ? 'accentSoftText' : 'textStrong'}
          wrap={false}
        />
        <Text text={`/${scale}`} size="xs" tone="faint" wrap={false} />
      </Row>
      <Text text={`${formatCount(rating.vote_count)} 人`} size="xs" tone="faint" wrap={false} />
    </Column>
  );
}

/** 带图标的一行小字统计 */
/**
 * 仿鲲 Galgame 详情页顶部的信息卡片：左侧封面，右侧标题、别名、平台 / 语言、多源评分与时长，
 * 宿主的返回按钮、封面（含 NSFW 模糊与大图查看）和启动栏通过 NativeSlot 原样嵌入。
 */
export function createHeaderCard(ctx: Context, store: DetailStore) {
  return function HeaderCard({ game, contentMaxWidth, safeTop }: SlotRenderProps) {
    const state = store.useGameDetail(game);
    const work = state.detail;
    const order = langOrder(ctx.i18n.getLanguage());
    const { title, subtitle, aliases } = workTitles(work, game, order);
    const { platforms, languages } = releaseFacets(work);
    const maxW = Number(contentMaxWidth) > 0 ? Number(contentMaxWidth) : 1200;
    const toolbarMaxW = Math.max(320, maxW - COVER_W - CARD_GAP - CARD_PAD * 2);

    const ratings = sortBySource(work?.ratings).filter((r) => Number(r.score) > 0);
    const playtimes = sortBySource(work?.playtimes).filter((p) => Number(p.minutes) > 0);
    const pageUrl = workPageUrl(work) || (state.workId ? `https://www.kungal.com/galgame/${state.workId}` : '');

    const extraAliases = aliases.length - ALIAS_LIMIT;

    let dataRows: VNode;
    if (work) {
      dataRows = (
        <Column k="kg-hero-data" gap={12} width="full">
          {aliases.length > 0 ? (
            <Row k="kg-hero-aliases" gap={6} wrap={true} width="full">
              {aliases.slice(0, ALIAS_LIMIT).map((a, i) => (
                <Chip k={`alias-${i}`} text={a} />
              ))}
              {extraAliases > 0 ? <Chip k="alias-more" text={`+${extraAliases}`} /> : null}
            </Row>
          ) : null}

          {platforms.length > 0 || languages.length > 0 ? (
            <Row k="kg-hero-facets" gap={6} wrap={true} width="full">
              {platforms.map((p) => (
                <Chip k={`pf-${p}`} text={platformLabel(p)} tone="accent" />
              ))}
              {languages.map((l) => (
                <Chip k={`lang-${l}`} text={languageLabel(l)} />
              ))}
            </Row>
          ) : null}

          {ratings.length > 0 ? (
            <Row k="kg-hero-ratings" gap={8} wrap={true} width="full">
              {ratings.map((r) => (
                <RatingTile k={`rt-${r.source}`} rating={r} />
              ))}
            </Row>
          ) : null}

          {playtimes.length > 0 ? (
            <Row k="kg-hero-playtime" gap={6} wrap={true} align="center" width="full">
              <Icon name="timer-outline" size={15} tone="muted" />
              <Text text="游玩时长" size="xs" tone="muted" wrap={false} />
              {playtimes.map((p) => (
                <Chip
                  k={`pt-${p.source}`}
                  text={`${SOURCE_LABEL[p.source] || p.source} ${formatMinutes(p.minutes)}`}
                  count={Number(p.vote_count) > 0 ? `${formatCount(p.vote_count)} 人` : undefined}
                />
              ))}
            </Row>
          ) : null}

        </Column>
      );
    } else if (state.status === 'loading' || state.status === 'idle') {
      dataRows = (
        <Column k="kg-hero-loading" gap="sm" width="full" maxWidth={520}>
          <Skeleton lines={3} height={14} />
        </Column>
      );
    } else {
      dataRows = (
        <Row k="kg-hero-unmatched" gap="sm" align="center" wrap={true}>
          <Icon name={state.status === 'error' ? 'cloud-alert-outline' : 'link-variant-off'} size={16} tone="warning" />
          <Text
            text={state.status === 'error' ? state.error : '没有匹配到鲲 Galgame 条目'}
            size="sm"
            tone="muted"
          />
          <Button
            k="kg-hero-bind"
            label="手动关联"
            icon="link-variant"
            variant="ghost"
            size="sm"
            onPress={() => store.bindInteractively(game)}
          />
        </Row>
      );
    }

    return (
      <Column
        k={`kg-hero-${game?.id || ''}`}
        width="full"
        paddingTop={16 + (Number(safeTop) || 0)}
        paddingX={PAGE_PAD_X}
        paddingBottom={8}
      >
        <Column width="full" maxWidth={maxW} centerX={true} gap={12}>
          <NativeSlot name="back" />
          <Row
            k="kg-hero-card"
            width="full"
            gap={CARD_GAP}
            align="start"
            padding={CARD_PAD}
            radius={16}
            background="cardBg"
            border={1}
            borderColor="cardBorder"
            shadow="sm"
          >
            <Box k="kg-hero-cover" shrink={0} radius={12} clip={true}>
              <NativeSlot name="cover" width={COVER_W} />
            </Box>

            <Column k="kg-hero-main" grow={1} basis={0} minWidth={0} gap={12}>
              <Row k="kg-hero-title" width="full" justify="between" align="start" gap="md">
                <Column grow={1} basis={0} minWidth={0} gap={4}>
                  <Row gap="sm" align="center" wrap={true}>
                    <Text text={title} size="2xl" weight="bold" tone="strong" selectable={true} />
                    {work?.content_rating === 'r18' ? <Badge label="R18" tone="danger" /> : null}
                    {work && work.release_status && work.release_status !== 'released' ? (
                      <Badge label="未发售" tone="warning" />
                    ) : null}
                    {state.manualBound ? <Badge label="手动关联" tone="brand" icon="link-variant" /> : null}
                  </Row>
                  {subtitle ? <Text text={subtitle} size="sm" tone="muted" selectable={true} /> : null}
                </Column>
                <Row gap={4} align="center" shrink={0}>
                  {pageUrl ? (
                    <IconButton
                      k="kg-hero-open"
                      icon="open-in-new"
                      size="sm"
                      label="在鲲 Galgame 打开"
                      onPress={() => ctx.shell.openURL(pageUrl)}
                    />
                  ) : null}
                  <IconButton
                    k="kg-hero-bind-btn"
                    icon="link-variant"
                    size="sm"
                    label="更换关联的鲲 Galgame 条目"
                    onPress={() => store.bindInteractively(game)}
                  />
                  <IconButton
                    k="kg-hero-refresh"
                    icon="refresh"
                    size="sm"
                    label={state.refreshing ? '同步中…' : '从鲲 Galgame 刷新'}
                    disabled={state.refreshing}
                    onPress={() => store.loadGame(game, { force: true })}
                  />
                </Row>
              </Row>

              {dataRows}

              <Box k="kg-hero-toolbar" width="full" marginTop={4}>
                <NativeSlot name="toolbar" maxWidth={toolbarMaxW} />
              </Box>
            </Column>
          </Row>
        </Column>
      </Column>
    );
  };
}
