import { Box, Column, Divider, Icon, Image, Row, Skeleton, Text, useEffect, useState } from 'lunabox';
import type { Context, VNode } from 'lunabox';
import {
  companyRoleLabel,
  formatCount,
  formatDate,
  langOrder,
  linkLabel,
  nameOf,
  workPageUrl,
} from '../format';
import type { DetailStore } from '../store';
import type { NmTag, SlotRenderProps } from '../types';
import { Chip, TextLink } from './common';

/** 标签默认显示的个数 */
const TAG_PREVIEW = 24;

/** 核心标签在前，其余按收录作品数从多到少；隐藏层的元标签（如「Galgame」）不显示 */
function visibleTags(tags: NmTag[] | undefined, hideSexual: boolean): NmTag[] {
  const tierRank = (t: NmTag) => (t.tier === 'core' ? 0 : t.tier === 'longtail' ? 1 : 2);
  return (tags || [])
    .filter((t) => t.tier !== 'hidden' && !(hideSexual && t.is_sexual))
    .sort((a, b) => tierRank(a) - tierRank(b) || Number(b.work_count || 0) - Number(a.work_count || 0));
}

/** 信息栏的一个小节：浅色小标题 + 内容 */
function Block({ k, title, children }: { k: string; title: string; children: unknown }) {
  return (
    <Column k={k} gap={8} width="full">
      <Text text={title} size="xs" weight="semibold" tone="muted" />
      {children as VNode}
    </Column>
  );
}

/** 左侧标签、右侧值的一行 */
function KV({ k, label, value }: { k: string; label: string; value: string }) {
  if (!value) return null;
  return (
    <Row k={k} gap="md" align="start" width="full">
      <Box width={64} shrink={0}>
        <Text text={label} size="sm" tone="muted" />
      </Box>
      <Column grow={1} basis={0} minWidth={0}>
        <Text text={value} size="sm" tone="default" selectable={true} />
      </Column>
    </Row>
  );
}

export function createDetailAside(ctx: Context, store: DetailStore) {
  return function DetailAside({ game, blurNsfw }: SlotRenderProps) {
    const state = store.useGameDetail(game);
    const work = state.detail;
    const gameId = game?.id ? String(game.id) : '';
    const order = langOrder(ctx.i18n.getLanguage());

    const [tagsOpen, setTagsOpen] = useState(false);
    useEffect(() => {
      setTagsOpen(false);
    }, [gameId]);

    if (!work) {
      if (state.status === 'loading' || state.status === 'idle') {
        return (
          <Column k="aside-loading" gap="md" width="full">
            <Text text={ctx.i18n.t('sync.syncing')} size="xs" tone="muted" />
            <Skeleton lines={8} height={14} />
          </Column>
        );
      }
      return (
        <Column k="aside-empty" gap="sm" width="full">
          <Text text={ctx.i18n.t('common.site')} size="sm" weight="semibold" tone="strong" />
          <Text
            text={
              state.status === 'error'
                ? state.error
                : ctx.i18n.t('sync.addId')
            }
            size="xs"
            tone={state.status === 'error' ? 'danger' : 'muted'}
          />
        </Column>
      );
    }

    const tags = visibleTags(work.tags, Boolean(blurNsfw));
    const shownTags = tagsOpen ? tags : tags.slice(0, TAG_PREVIEW);
    const companies = work.companies || [];
    const engines = work.engines || [];
    const series = work.series || [];
    const links = (work.links || []).filter((l) => l?.url);
    const pageUrl = workPageUrl(work) || `https://www.kungal.com/galgame/${work.id}`;

    return (
      <Column k={`aside-${gameId}`} gap={18} width="full">
        {tags.length > 0 ? (
          <Block k="aside-tags" title={ctx.i18n.t('aside.tags', { count: tags.length })}>
            <Column gap={8} width="full">
              <Row gap={6} wrap={true} width="full">
                {shownTags.map((t, i) => (
                  <Chip
                    k={`tag-${i}`}
                    text={t.display_name}
                    count={Number(t.work_count) > 0 ? `+${formatCount(t.work_count)}` : undefined}
                    tone={t.tier === 'core' ? 'accent' : 'neutral'}
                  />
                ))}
              </Row>
              {tags.length > TAG_PREVIEW ? (
                <TextLink
                  k="aside-tags-toggle"
                  text={tagsOpen ? ctx.i18n.t('common.collapse') : ctx.i18n.t('aside.showTags', { count: tags.length })}
                  onPress={() => setTagsOpen(!tagsOpen)}
                />
              ) : null}
            </Column>
          </Block>
        ) : null}

        {companies.length > 0 ? (
          <Block k="aside-companies" title={ctx.i18n.t('aside.companies')}>
            <Column gap={10} width="full">
              {companies.map((c) => (
                <Row key={`co-${c.id}-${c.attribution_role}`} gap={10} align="center" width="full">
                  {c.logo?.url ? (
                    <Image src={c.logo.url} width={32} height={32} radius={8} fit="contain" transparent={true} />
                  ) : (
                    <Column width={32} height={32} radius={8} background="chipBg" align="center" justify="center">
                      <Icon name="palette" size={16} tone="muted" />
                    </Column>
                  )}
                  <Column grow={1} basis={0} minWidth={0} gap={1}>
                    <Text text={nameOf(c, order)} size="sm" weight="medium" tone="default" maxLines={1} selectable={true} />
                    <Text
                      text={[companyRoleLabel(c.attribution_role), c.work_count ? ctx.i18n.t('aside.works', { count: c.work_count }) : '']
                        .filter(Boolean)
                        .join(' · ')}
                      size="xs"
                      tone="muted"
                    />
                  </Column>
                </Row>
              ))}
            </Column>
          </Block>
        ) : null}

        <Column k="aside-kv" gap={10} width="full">
          <KV k="kv-series" label={ctx.i18n.t('aside.series')} value={series.map((s) => s.display_name).join('、')} />
          <KV k="kv-engine" label={ctx.i18n.t('aside.engine')} value={engines.map((e) => e.display_name).join('、')} />
          <KV k="kv-date" label={ctx.i18n.t('aside.release')} value={formatDate(work.release_date, work.release_date_precision)} />
          <KV k="kv-age" label={ctx.i18n.t('aside.rating')} value={work.content_rating === 'r18' ? ctx.i18n.t('header.adult') : work.content_rating === 'all_ages' ? ctx.i18n.t('common.everyone') : String(work.content_rating || '')} />
        </Column>

        {links.length > 0 ? (
          <>
            <Divider subtle={true} />
            <Block k="aside-links" title={ctx.i18n.t('aside.links')}>
              <Row gap={6} wrap={true} width="full">
                <Chip k="link-kungal" text={ctx.i18n.t('common.site')} tone="accent" onPress={() => ctx.shell.openURL(pageUrl)} />
                {links.map((l, i) => (
                  <Chip
                    k={`link-${i}`}
                    text={linkLabel(l.source, l.url)}
                    onPress={() => ctx.shell.openURL(l.url)}
                  />
                ))}
              </Row>
            </Block>
          </>
        ) : null}
      </Column>
    );
  };
}
