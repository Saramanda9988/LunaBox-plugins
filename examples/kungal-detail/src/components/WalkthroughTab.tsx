import { Badge, Box, Button, Collapsible, Column, Empty, Icon, IconButton, Image, Row, Skeleton, Switch, Text, useEffect, useState } from 'lunabox';
import type { Context } from 'lunabox';
import {
  isSensitive,
  langOrder,
  languageLabel,
  walkthroughSourceLabel,
} from '../format';
import type { DetailStore } from '../store';
import type {
  NmCharacter,
  NmWalkthroughSegment,
  NmWalkthroughStep,
  NmWalkthroughSummary,
  SlotRenderProps,
} from '../types';
import { Chip, SectionTitle, Segmented, StatusView, TextLink } from './common';
import { WalkthroughFlowchart } from './WalkthroughFlowchart';
import {
  ALL_SECTIONS_KEY,
  buildChartIndex,
  endingTagText,
  endingTone,
  formatInlineBilingual,
  formatNodeLabel,
  hasAnyLocalized,
  resolveText,
} from './walkthroughModel';
import type { LangMode, RouteBucket, ViewMode } from './walkthroughModel';

/** 单个分段默认展示的步骤上限，防止超长攻略触发宿主 2000 节点限制 */
const STEP_PAGE_SIZE = 60;
const FLOW_CHAR_CARD_W = 108;
const FLOW_CHAR_AVATAR_H = 96;

function walkthroughOptionLabel(ctx: Context, item: NmWalkthroughSummary, idx: number): string {
  const parts: string[] = [];
  if (item.release?.display_name) parts.push(item.release.display_name);
  else parts.push(walkthroughSourceLabel(item.source, item.source_url));
  if (item.lang) parts.push(languageLabel(item.lang));
  if (Number(item.ending_count) > 0) parts.push(ctx.i18n.t('guide.endingCount', { count: item.ending_count }));
  return parts.length > 0 ? parts.join(' · ') : ctx.i18n.t('guide.guideNumber', { number: idx + 1 });
}

function segmentCountLabel(ctx: Context, steps: NmWalkthroughStep[]): string {
  const choiceCount = steps.filter((s) => s.step_type === 'choice').length;
  const actionCount = steps.filter((s) => s.step_type === 'action').length;
  if (choiceCount > 0) return ctx.i18n.t('guide.choices', { count: choiceCount });
  if (actionCount > 0) return ctx.i18n.t('guide.actions', { count: actionCount });
  return ctx.i18n.t('guide.steps', { count: steps.length });
}

export function createWalkthroughTab(ctx: Context, store: DetailStore) {
  return function WalkthroughTab({ game, blurNsfw }: SlotRenderProps) {
    const state = store.useGameDetail(game);
    const work = state.detail;
    const gameId = game?.id ? String(game.id) : '';
    const workId = work?.id || state.workId || '';
    const order = langOrder(ctx.i18n.getLanguage());
    const cfg = store.getConfig();

    const listState = store.useWalkthroughList(workId);
    const [selectedWtId, setSelectedWtId] = useState('');
    const activeWtSummary =
      listState.items.find((it) => it.id === selectedWtId) || listState.items[0] || null;
    const activeWtId = activeWtSummary?.id || '';
    const wtState = store.useWalkthrough(activeWtId);

    const [viewMode, setViewMode] = useState<ViewMode>('character');
    const [langMode, setLangMode] = useState<LangMode>('bilingual');
    const [selectedRoute, setSelectedRoute] = useState('');
    const [selectedSegKey, setSelectedSegKey] = useState('');
    const [selectedSection, setSelectedSection] = useState(ALL_SECTIONS_KEY);
    const [showAllRoutes, setShowAllRoutes] = useState(false);
    const [choicesOnly, setChoicesOnly] = useState(false);
    const [focusedOrderSeg, setFocusedOrderSeg] = useState('');
    const [stepLimits, setStepLimits] = useState<Record<string, number>>({});
    const [revealedChars, setRevealedChars] = useState<Record<string, boolean>>({});

    useEffect(() => {
      setSelectedWtId('');
      setSelectedRoute('');
      setSelectedSegKey('');
      setSelectedSection(ALL_SECTIONS_KEY);
      setShowAllRoutes(false);
      setFocusedOrderSeg('');
      setStepLimits({});
      setRevealedChars({});
    }, [gameId, workId]);

    useEffect(() => {
      setSelectedRoute('');
      setSelectedSegKey('');
      setSelectedSection(ALL_SECTIONS_KEY);
      setShowAllRoutes(false);
      setFocusedOrderSeg('');
      setStepLimits({});
    }, [activeWtId]);

    if (!work) {
      return <StatusView ctx={ctx} k="wt" state={state} store={store} game={game} what={ctx.i18n.t('tabs.guide')} />;
    }

    const handleRefresh = () => {
      if (!workId) return;
      void store.loadWalkthroughList(workId, { force: true });
      if (activeWtId) void store.loadWalkthrough(activeWtId, { force: true });
    };

    if (listState.status === 'loading' || listState.status === 'idle') {
      return (
        <Column k={`wt-loading-${workId}`} gap="md" width="full">
          <SectionTitle k="wt-title-loading" title={ctx.i18n.t('tabs.guideTitle')} />
          <Text text={ctx.i18n.t('guide.loading')} size="sm" tone="muted" />
          <Skeleton lines={6} height={16} />
        </Column>
      );
    }

    if (listState.status === 'error' && listState.items.length === 0) {
      return (
        <Column k={`wt-err-${workId}`} gap="md" width="full" align="center">
          <Empty
            icon="cloud-alert-outline"
            title={ctx.i18n.t('guide.error')}
            description={listState.error}
          />
          <Button
            k="wt-list-retry"
            label={ctx.i18n.t('common.retry')}
            icon="refresh"
            variant="secondary"
            size="sm"
            onPress={handleRefresh}
          />
        </Column>
      );
    }

    if (listState.items.length === 0) {
      return (
        <Column k={`wt-empty-${workId}`} gap="md" width="full">
          <SectionTitle
            k="wt-title-empty"
            title={ctx.i18n.t('tabs.guideTitle')}
            extra={
              <IconButton
                k="wt-empty-refresh"
                icon="refresh"
                size="sm"
                label={ctx.i18n.t('guide.recheck')}
                disabled={listState.refreshing}
                onPress={handleRefresh}
              />
            }
          />
          <Empty
            icon="text-box-search-outline"
            title={ctx.i18n.t('guide.empty')}
            description={ctx.i18n.t('guide.emptyHint')}
          />
        </Column>
      );
    }

    const wt = wtState.detail;
    if (!wt) {
      if (wtState.status === 'error') {
        return (
          <Column k={`wt-detail-err-${activeWtId}`} gap="md" width="full" align="center">
            <Empty
              icon="cloud-alert-outline"
              title={ctx.i18n.t('guide.detailError')}
              description={wtState.error}
            />
            <Button
              k="wt-detail-retry"
              label={ctx.i18n.t('common.retry')}
              icon="refresh"
              variant="secondary"
              size="sm"
              onPress={() => store.loadWalkthrough(activeWtId, { force: true })}
            />
          </Column>
        );
      }
      return (
        <Column k={`wt-detail-loading-${activeWtId}`} gap="md" width="full">
          <SectionTitle k="wt-title-detail-loading" title={ctx.i18n.t('tabs.guideTitle')} />
          <Text text={ctx.i18n.t('guide.routesLoading')} size="sm" tone="muted" />
          <Skeleton lines={8} height={16} />
        </Column>
      );
    }

    const chart = wt.chart || {};
    const index = buildChartIndex(wt, order);
    const hasChars = (wt.characters || []).length > 0;
    const effectiveView: ViewMode =
      !hasChars && viewMode === 'character' ? 'order' : viewMode;
    const hasTranslations = hasAnyLocalized(chart);
    const effectiveLang: LangMode = hasTranslations ? langMode : 'original';

    const workCharMap = new Map<string, NmCharacter>();
    for (const wc of work.characters || []) {
      if (wc?.id) workCharMap.set(String(wc.id), wc);
    }

    const activeRoute: RouteBucket | undefined =
      index.routes.find((r) => r.key === selectedRoute) || index.routes[0];

    const sections = chart.sections || [];
    const allSegments = chart.segments || [];
    const activeSectionKey =
      selectedSection === ALL_SECTIONS_KEY || sections.some((s) => s.key === selectedSection)
        ? selectedSection
        : sections[0]?.key || ALL_SECTIONS_KEY;

    const effectiveSectionKey =
      effectiveView === 'order' &&
      activeSectionKey === ALL_SECTIONS_KEY &&
      sections.length > 1 &&
      allSegments.length > 8
        ? sections[0].key
        : activeSectionKey;

    const orderSegments: NmWalkthroughSegment[] =
      effectiveSectionKey === ALL_SECTIONS_KEY
        ? allSegments
        : allSegments.filter((s) => s.section_key === effectiveSectionKey);

    const handleJumpFromFlowchart = (routeKey: string, segmentKey: string) => {
      if (hasChars && index.routeMap.has(routeKey)) {
        setViewMode('character');
        setSelectedRoute(routeKey);
        setSelectedSegKey(segmentKey);
      } else {
        setViewMode('order');
        const seg = allSegments.find((s) => s.key === segmentKey);
        if (seg?.section_key) setSelectedSection(seg.section_key);
        setFocusedOrderSeg(segmentKey);
      }
    };

    const renderStep = (step: NmWalkthroughStep, idx: number, choiceNum: number, segKey: string) => {
      const k = `st-${segKey}-${idx}`;
      if (step.step_type === 'heading') {
        const t = resolveText(step.text, step.localized, effectiveLang);
        if (!t.primary) return null;
        return (
          <Row key={k} gap={6} align="center" width="full" marginTop={idx > 0 ? 8 : 0}>
            <Icon name="bookmark-outline" size={14} tone="muted" />
            <Row gap={6} align="center" wrap={true} grow={1} basis={0} minWidth={0}>
              <Text text={t.primary} size="xs" weight="semibold" tone="strong" selectable={true} />
              {t.secondary ? <Text text={`(${t.secondary})`} size="xs" tone="faint" selectable={true} /> : null}
            </Row>
          </Row>
        );
      }

      if (step.step_type === 'save') {
        const sv = step.save_key ? index.saveMap.get(step.save_key) : undefined;
        const t = sv
          ? resolveText(sv.label, sv.localized, effectiveLang)
          : resolveText(step.text || step.save_key || ctx.i18n.t('guide.save'), step.localized, effectiveLang);
        return (
          <Row
            key={k}
            gap={8}
            align="center"
            width="full"
            paddingX={10}
            paddingY={6}
            radius={8}
            background="accentSoft"
          >
            <Icon name="content-save-outline" size={14} color="accentSoftText" />
            <Row gap={6} align="center" wrap={true} grow={1} basis={0} minWidth={0}>
              <Text
                text={ctx.i18n.t('guide.saveHere', { name: t.primary })}
                size="xs"
                weight="semibold"
                color="accentSoftText"
                selectable={true}
              />
              {t.secondary ? <Text text={`(${t.secondary})`} size="xs" tone="muted" selectable={true} /> : null}
            </Row>
          </Row>
        );
      }

      if (step.step_type === 'choice') {
        const t = resolveText(step.text, step.localized, effectiveLang);
        const remark = step.remark ? resolveText(step.remark, step.remark_localized, effectiveLang) : null;
        const alts = (step.alternatives || [])
          .map((a) => formatInlineBilingual(resolveText(a.text, a.localized, effectiveLang)))
          .filter(Boolean);
        const extraLine = [
          alts.length > 0 ? ctx.i18n.t('guide.alternatives', { options: alts.join(' / ') }) : '',
          remark?.primary ? ctx.i18n.t('guide.remark', { note: formatInlineBilingual(remark) }) : '',
        ]
          .filter(Boolean)
          .join(' · ');

        return (
          <Row key={k} gap={8} align="start" width="full" paddingY={2}>
            <Box
              minWidth={22}
              height={22}
              paddingX={5}
              radius="full"
              background="chipBg"
              align="center"
              justify="center"
              shrink={0}
            >
              <Text text={String(choiceNum)} size="xs" weight="medium" tone="muted" wrap={false} />
            </Box>
            <Column grow={1} basis={0} minWidth={0} gap={2}>
              <Row gap={6} align="center" wrap={true}>
                <Text text={t.primary} size="sm" weight="medium" tone="strong" selectable={true} />
                {t.secondary ? <Text text={`(${t.secondary})`} size="xs" tone="muted" selectable={true} /> : null}
                {step.achievement ? <Badge label={ctx.i18n.t('guide.achievement')} tone="warning" icon="trophy" /> : null}
              </Row>
              {extraLine ? <Text text={extraLine} size="xs" tone="faint" selectable={true} /> : null}
            </Column>
          </Row>
        );
      }

      if (step.step_type === 'note') {
        const t = resolveText(step.text, step.localized, effectiveLang);
        if (!t.primary) return null;
        return (
          <Row key={k} gap={6} align="start" width="full" paddingY={2}>
            <Icon name="information-outline" size={14} tone="muted" />
            <Row gap={6} align="center" wrap={true} grow={1} basis={0} minWidth={0}>
              <Text text={t.primary} size="xs" tone="muted" selectable={true} />
              {t.secondary ? <Text text={`(${t.secondary})`} size="xs" tone="faint" selectable={true} /> : null}
            </Row>
          </Row>
        );
      }

      // action 等操作步骤：琥珀色手柄圆标 + 文字（与鲲 Galgame 攻略页一致）
      const t = resolveText(step.text, step.localized, effectiveLang);
      if (!t.primary) return null;
      return (
        <Row key={k} gap={8} align="start" width="full" paddingY={2}>
          <Box
            width={22}
            height={22}
            radius="full"
            background={{ light: '#fef3c7', dark: '#78350f@0.38' }}
            align="center"
            justify="center"
            shrink={0}
          >
            <Icon name="gamepad-variant-outline" size={13} tone="warning" />
          </Box>
          <Row gap={6} align="center" wrap={true} grow={1} basis={0} minWidth={0}>
            <Text text={t.primary} size="sm" tone="default" selectable={true} />
            {t.secondary ? <Text text={`(${t.secondary})`} size="xs" tone="muted" selectable={true} /> : null}
          </Row>
        </Row>
      );
    };

    /** 单个分段详情块（带角色色左竖条、起终点胶囊、暖色前置条件卡与步骤流） */
    const renderSegmentDetail = (seg: NmWalkthroughSegment, routeColor: string, showSectionName: boolean) => {
      const fromType = seg.from_node?.node_type || 'entry';
      const fromText = formatNodeLabel(index, fromType, seg.from_node?.key, effectiveLang);
      const toType = seg.to_node?.node_type || 'open';
      const toText = formatNodeLabel(index, toType, seg.to_node?.key, effectiveLang);
      const targetEnding =
        toType === 'ending' && seg.to_node?.key ? index.endingMap.get(seg.to_node.key) : undefined;
      const endTag = endingTagText(targetEnding);
      const sec = seg.section_key ? index.sectionMap.get(seg.section_key) : undefined;
      const secTitle = sec ? resolveText(sec.title, sec.localized, effectiveLang).primary : '';

      const rawSteps = seg.steps || [];
      const filteredSteps = choicesOnly
        ? rawSteps.filter((s) => s.step_type === 'choice' || s.step_type === 'save' || s.step_type === 'heading')
        : rawSteps;
      const hiddenCount = rawSteps.length - filteredSteps.length;
      const limit = stepLimits[seg.key] || STEP_PAGE_SIZE;
      const shownSteps = filteredSteps.slice(0, limit);
      const remainingSteps = filteredSteps.length - shownSteps.length;

      const reqEndings = (seg.requires_ending_keys || [])
        .map((rk) => {
          const e = index.endingMap.get(rk);
          return { key: rk, label: e ? resolveText(e.name, e.localized, effectiveLang).primary : rk };
        })
        .filter((r) => r.label);
      const condResolved = seg.condition
        ? resolveText(seg.condition, seg.condition_localized, effectiveLang)
        : null;

      const saveOriginKey =
        fromType === 'save' && seg.from_node?.key
          ? index.saveOriginSection.get(seg.from_node.key) || ''
          : '';
      const saveOriginSec = saveOriginKey ? index.sectionMap.get(saveOriginKey) : undefined;
      const saveOriginTitle = saveOriginSec
        ? resolveText(saveOriginSec.title, saveOriginSec.localized, effectiveLang).primary
        : '';

      const fromLabel =
        fromType === 'save' ? ctx.i18n.t('guide.load', { save: fromText.primary }) : fromText.primary;

      let choiceSeq = 0;

      return (
        <Row key={`seg-detail-${seg.key}`} gap={14} align="stretch" width="full">
          {/* 角色路线色左竖条 */}
          <Box width={3} radius="full" background={routeColor} shrink={0} />

          <Column grow={1} basis={0} minWidth={0} gap={12}>
            {/* 顶部起终点胶囊栏 */}
            <Row gap={8} align="center" wrap={true} width="full">
              <Row
                gap={5}
                align="center"
                paddingX={10}
                paddingY={4}
                radius={8}
                background={fromType === 'save' ? 'accentSoft' : 'chipBg'}
              >
                <Icon
                  name={fromType === 'save' ? 'content-save-outline' : 'play'}
                  size={13}
                  color={fromType === 'save' ? 'accentSoftText' : 'textMuted'}
                />
                <Text
                  text={fromLabel}
                  size="xs"
                  weight="semibold"
                  color={fromType === 'save' ? 'accentSoftText' : 'textMuted'}
                  wrap={false}
                />
              </Row>

              <Icon name="arrow-right" size={14} tone="faint" />

              <Row
                gap={5}
                align="center"
                paddingX={10}
                paddingY={4}
                radius={8}
                background={
                  targetEnding
                    ? { light: `${routeColor}@0.13`, dark: `${routeColor}@0.24` }
                    : 'chipBg'
                }
              >
                <Icon
                  name={targetEnding ? 'trophy-outline' : 'file-tree-outline'}
                  size={13}
                  color={targetEnding ? routeColor : 'textMuted'}
                />
                <Text
                  text={toText.primary}
                  size="xs"
                  weight="semibold"
                  color={targetEnding ? { light: routeColor, dark: 'textStrong' } : 'textStrong'}
                  wrap={false}
                />
              </Row>

              {endTag ? <Badge label={endTag} tone={endingTone(targetEnding)} /> : null}
              <Text text={segmentCountLabel(ctx, rawSteps)} size="xs" tone="faint" wrap={false} />
              {showSectionName && secTitle ? (
                <Text text={`· ${secTitle}`} size="xs" tone="faint" />
              ) : null}
            </Row>

            {/* 前置条件提示卡片（暖琥珀色调，与鲲 Galgame 攻略页一致） */}
            {condResolved?.primary || reqEndings.length > 0 ? (
              <Column
                gap={6}
                width="full"
                paddingX={14}
                paddingY={10}
                radius={12}
                background={{ light: '#fef6e0', dark: '#78350f@0.28' }}
                border={1}
                borderColor={{ light: '#f59e0b@0.25', dark: '#f59e0b@0.3' }}
              >
                <Text text={ctx.i18n.t('guide.requirements')} size="xs" weight="bold" tone="warning" />
                {condResolved?.primary ? (
                  <Row gap={6} align="center" wrap={true}>
                    <Text text={condResolved.primary} size="xs" tone="strong" selectable={true} />
                    {condResolved.secondary ? (
                      <Text text={`(${condResolved.secondary})`} size="xs" tone="muted" selectable={true} />
                    ) : null}
                  </Row>
                ) : null}
                {reqEndings.length > 0 ? (
                  <Row gap={6} align="center" wrap={true}>
                    <Text text={ctx.i18n.t('guide.viewFirst')} size="xs" tone="muted" wrap={false} />
                    {reqEndings.map((re) => (
                      <Badge key={`req-${re.key}`} label={re.label} tone="warning" />
                    ))}
                  </Row>
                ) : null}
              </Column>
            ) : null}

            {saveOriginTitle && saveOriginKey !== seg.section_key ? (
              <Text
                text={ctx.i18n.t('guide.source', { name: fromText.primary, branch: saveOriginTitle })}
                size="xs"
                tone="faint"
              />
            ) : null}

            {/* 步骤列表 */}
            {shownSteps.length === 0 ? (
              <Text
                text={
                  hiddenCount > 0
                    ? ctx.i18n.t('guide.hidden', { count: hiddenCount })
                    : ctx.i18n.t('guide.continue')
                }
                size="xs"
                tone="muted"
              />
            ) : (
              <Column gap={6} width="full">
                {shownSteps.map((st, i) => {
                  if (st.step_type === 'heading') choiceSeq = 0;
                  if (st.step_type === 'choice') choiceSeq += 1;
                  return renderStep(st, i, choiceSeq, seg.key);
                })}
              </Column>
            )}

            {remainingSteps > 0 ? (
              <TextLink
                k={`seg-more-${seg.key}`}
                text={ctx.i18n.t('guide.more', { count: remainingSteps })}
                onPress={() =>
                  setStepLimits((prev) => ({
                    ...prev,
                    [seg.key]: (prev[seg.key] || STEP_PAGE_SIZE) + STEP_PAGE_SIZE,
                  }))
                }
              />
            ) : null}
          </Column>
        </Row>
      );
    };

    /** 角色头像小图（用于按角色侧栏与流程图顶部选择条） */
    const renderCharAvatar = (route: RouteBucket, size: number, radius: number | 'full', fullWidth = false) => {
      const wc = route.characterId ? workCharMap.get(route.characterId) : undefined;
      const img = wc?.image || wc?.figure || null;
      const blurred =
        Boolean(blurNsfw) &&
        isSensitive(img, Boolean(cfg.blurSuggestive)) &&
        !revealedChars[route.key];

      if (img?.url) {
        return (
          <Image
            k={`wt-av-${route.key}-${size}`}
            src={img.url}
            width={fullWidth ? 'full' : size}
            height={size}
            radius={radius}
            fit="cover"
            blur={blurred}
            onPress={
              blurred
                ? () => setRevealedChars((prev) => ({ ...prev, [route.key]: true }))
                : undefined
            }
          />
        );
      }
      return (
        <Column
          k={`wt-avph-${route.key}-${size}`}
          width={fullWidth ? 'full' : size}
          height={size}
          radius={radius}
          background="chipBg"
          align="center"
          justify="center"
          shrink={0}
        >
          <Icon
            name={route.isCommon ? 'file-tree-outline' : 'account'}
            size={size > 40 ? 24 : 15}
            tone="muted"
          />
        </Column>
      );
    };

    const sourceName = walkthroughSourceLabel(wt.source, wt.source_url);
    const metaNotice = [
      ctx.i18n.t('guide.sourceName', { name: sourceName }),
      wt.source_author ? ctx.i18n.t('guide.author', { name: wt.source_author }) : '',
      wt.source_updated_on ? ctx.i18n.t('guide.updated', { date: wt.source_updated_on }) : '',
      wt.lang ? ctx.i18n.t('guide.language', { language: languageLabel(wt.lang) }) : '',
      hasTranslations ? ctx.i18n.t('guide.machine') : '',
    ]
      .filter(Boolean)
      .join(' · ');

    const legend = chart.legend || [];

    const viewItems: Array<{ key: ViewMode; label: string }> = hasChars
      ? [
          { key: 'character', label: ctx.i18n.t('guide.byCharacter') },
          { key: 'order', label: ctx.i18n.t('guide.inOrder') },
          { key: 'flowchart', label: ctx.i18n.t('guide.flow') },
        ]
      : [
          { key: 'order', label: ctx.i18n.t('guide.inOrder') },
          { key: 'flowchart', label: ctx.i18n.t('guide.flow') },
        ];

    // 按角色视图：当前选中角色的段落集合与聚焦段落
    const routeSegments = activeRoute?.segments || [];
    const activeCharSeg =
      routeSegments.find((s) => s.key === selectedSegKey) || routeSegments[0] || null;

    // 按顺序视图：是否默认展开
    const orderTotalSteps = orderSegments.reduce((s, seg) => s + (seg.steps?.length || 0), 0);
    const orderAutoExpand = orderSegments.length <= 3 && orderTotalSteps <= 80;

    return (
      <Column k={`wt-${gameId}-${activeWtId}`} gap={18} width="full">
        {/* 顶栏：标题 + 语言切换 + 刷新 */}
        <SectionTitle
          k="wt-title"
          title={ctx.i18n.t('tabs.guideTitle')}
          extra={
            <Row gap={8} align="center">
              {hasTranslations ? (
                <Segmented
                  k="wt-lang"
                  value={effectiveLang}
                  items={[
                    { key: 'bilingual', label: ctx.i18n.t('guide.bilingual') },
                    { key: 'original', label: ctx.i18n.t('guide.original') },
                    { key: 'zh', label: ctx.i18n.t('guide.chinese') },
                  ]}
                  onChange={setLangMode}
                />
              ) : null}
              <IconButton
                k="wt-refresh"
                icon="refresh"
                size="sm"
                label={wtState.refreshing ? ctx.i18n.t('sync.busy') : ctx.i18n.t('guide.refresh')}
                disabled={wtState.refreshing}
                onPress={handleRefresh}
              />
            </Row>
          }
        />

        {/* 多篇攻略切换 */}
        {listState.items.length > 1 ? (
          <Row k="wt-picker" gap={6} wrap={true} align="center" width="full">
            <Text text={ctx.i18n.t('guide.switch')} size="xs" tone="muted" wrap={false} />
            {listState.items.map((it, i) => (
              <Chip
                k={`wt-pick-${it.id}`}
                text={walkthroughOptionLabel(ctx, it, i)}
                tone={it.id === activeWtId ? 'accent' : 'neutral'}
                onPress={() => setSelectedWtId(it.id)}
              />
            ))}
          </Row>
        ) : null}

        {/* 概览统计 + 原页面外链 + 凡例 */}
        <Column
          k="wt-meta-card"
          gap={10}
          width="full"
          padding={14}
          radius={14}
          background="cardBg"
          border={1}
          borderColor="cardBorder"
        >
          <Row justify="between" align="center" wrap={true} gap="sm" width="full">
            <Row gap={12} align="center" wrap={true}>
              <Row gap={4} align="center">
                <Icon name="trophy-outline" size={14} tone="muted" />
                <Text text={ctx.i18n.t('guide.endings', { count: wt.ending_count ?? (chart.endings?.length || 0) })} size="xs" tone="muted" wrap={false} />
              </Row>
              <Row gap={4} align="center">
                <Icon name="content-save-outline" size={14} tone="muted" />
                <Text text={ctx.i18n.t('guide.saves', { count: wt.save_count ?? (chart.saves?.length || 0) })} size="xs" tone="muted" wrap={false} />
              </Row>
              {hasChars ? (
                <Row gap={4} align="center">
                  <Icon name="account" size={14} tone="muted" />
                  <Text text={ctx.i18n.t('guide.characters', { count: wt.characters!.length })} size="xs" tone="muted" wrap={false} />
                </Row>
              ) : null}
              <Row gap={4} align="center">
                <Icon name="file-tree-outline" size={14} tone="muted" />
                <Text text={ctx.i18n.t('guide.branches', { count: wt.segment_count ?? allSegments.length })} size="xs" tone="muted" wrap={false} />
              </Row>
            </Row>

            {wt.source_url ? (
              <Button
                k="wt-open-source"
                label={ctx.i18n.t('guide.open')}
                icon="open-in-new"
                variant="ghost"
                size="sm"
                onPress={() => ctx.shell.openURL(wt.source_url!)}
              />
            ) : null}
          </Row>

          {metaNotice ? <Text text={metaNotice} size="xs" tone="faint" /> : null}

          {legend.length > 0 ? (
            <Column gap={4} width="full" padding={10} radius={10} background="chipBg">
              {legend.map((lg, i) => {
                const t = resolveText(lg.text, lg.localized, effectiveLang);
                return (
                  <Row key={`lg-${i}`} gap={6} align="start" width="full">
                    <Icon name="information-outline" size={14} tone="accent" />
                    <Column grow={1} basis={0} minWidth={0} gap={1}>
                      <Text text={t.primary} size="xs" tone="default" selectable={true} />
                      {t.secondary ? <Text text={t.secondary} size="xs" tone="muted" selectable={true} /> : null}
                    </Column>
                  </Row>
                );
              })}
            </Column>
          ) : null}
        </Column>

        {/* 视图切换栏：按角色 | 按顺序 | 流程图  + 右侧控制项 */}
        <Row k="wt-controls" justify="between" align="center" wrap={true} gap="sm" width="full">
          <Segmented
            k="wt-view-mode"
            value={effectiveView}
            items={viewItems}
            onChange={setViewMode}
          />

          <Row gap={10} align="center">
            {effectiveView === 'flowchart' && hasChars ? (
              <Row gap={6} align="center">
                <Switch checked={showAllRoutes} onChange={setShowAllRoutes} />
                <Text text={ctx.i18n.t('guide.all')} size="xs" tone="muted" wrap={false} />
              </Row>
            ) : effectiveView !== 'flowchart' ? (
              <Chip
                k="wt-choices-only"
                text={choicesOnly ? ctx.i18n.t('guide.onlyOn') : ctx.i18n.t('guide.only')}
                tone={choicesOnly ? 'accent' : 'neutral'}
                onPress={() => setChoicesOnly(!choicesOnly)}
              />
            ) : null}
          </Row>
        </Row>

        {/* ==================== 视图 1：按角色（左侧角色列表 + 右侧段落索引与选项流） ==================== */}
        {effectiveView === 'character' ? (
          <Row k="wt-char-view" gap={16} align="start" width="full">
            {/* 左侧角色路线列表 */}
            <Column k="wt-char-sidebar" width={168} shrink={0} gap={4}>
              {index.routes.map((route) => {
                const active = route.key === activeRoute?.key;
                return (
                  <Row
                    key={`cnav-${route.key}`}
                    width="full"
                    gap={8}
                    align="center"
                    paddingX={10}
                    paddingY={7}
                    radius={10}
                    background={active ? 'accentSoft' : 'transparent'}
                    hoverBackground={active ? 'accentSoft' : 'chipBg'}
                    label={route.name}
                    onPress={() => {
                      setSelectedRoute(route.key);
                      setSelectedSegKey('');
                    }}
                  >
                    {renderCharAvatar(route, 28, 'full')}
                    <Column grow={1} basis={0} minWidth={0}>
                      <Text
                        text={route.name}
                        size="xs"
                        weight={active ? 'semibold' : 'medium'}
                        color={active ? 'accentSoftText' : 'textStrong'}
                        maxLines={1}
                      />
                    </Column>
                    <Box width={7} height={7} radius="full" background={route.color} shrink={0} />
                  </Row>
                );
              })}
            </Column>

            {/* 右侧当前角色路线内容 */}
            <Column k="wt-char-content" grow={1} basis={0} minWidth={0} gap={16}>
              {/* 多段索引卡片（与鲲 Galgame 按角色页一致） */}
              {routeSegments.length > 1 ? (
                <Column
                  k="wt-seg-index"
                  width="full"
                  gap={4}
                  padding={12}
                  radius={12}
                  background="cardBg"
                  border={1}
                  borderColor="cardBorder"
                >
                  <Text
                    text={ctx.i18n.t('guide.sections', { count: routeSegments.length })}
                    size="xs"
                    tone="muted"
                    marginBottom={4}
                  />
                  {routeSegments.map((seg, i) => {
                    const active = seg.key === activeCharSeg?.key;
                    const fromT = formatNodeLabel(index, seg.from_node?.node_type || 'entry', seg.from_node?.key, effectiveLang);
                    const toT = formatNodeLabel(index, seg.to_node?.node_type || 'open', seg.to_node?.key, effectiveLang);
                    return (
                      <Row
                        key={`sidx-${seg.key}`}
                        width="full"
                        justify="between"
                        align="center"
                        gap={8}
                        paddingX={10}
                        paddingY={6}
                        radius={8}
                        background={active ? 'accentSoft' : 'transparent'}
                        hoverBackground={active ? 'accentSoft' : 'chipBg'}
                        label={`${fromT.primary} → ${toT.primary}`}
                        onPress={() => setSelectedSegKey(seg.key)}
                      >
                        <Row gap={8} align="center" grow={1} basis={0} minWidth={0}>
                          <Text
                            text={String(i + 1)}
                            size="xs"
                            weight="semibold"
                            color={active ? 'accentSoftText' : 'textFaint'}
                            wrap={false}
                          />
                          <Text
                            text={`${fromT.primary} → ${toT.primary}`}
                            size="xs"
                            weight={active ? 'semibold' : 'medium'}
                            color={active ? 'accentSoftText' : 'textStrong'}
                            maxLines={1}
                          />
                        </Row>
                        <Text
                          text={segmentCountLabel(ctx, seg.steps || [])}
                          size="xs"
                          color={active ? 'accentSoftText' : 'textFaint'}
                          wrap={false}
                        />
                      </Row>
                    );
                  })}
                </Column>
              ) : null}

              {/* 当前聚焦段落的详细选项列表 */}
              {activeCharSeg ? (
                renderSegmentDetail(activeCharSeg, activeRoute?.color || '#64748b', true)
              ) : (
                <Text text={ctx.i18n.t('guide.noCharacter')} size="sm" tone="muted" />
              )}
            </Column>
          </Row>
        ) : null}

        {/* ==================== 视图 2：按顺序（按章节筛选与折叠） ==================== */}
        {effectiveView === 'order' ? (
          <Column k="wt-order-view" gap={14} width="full">
            {sections.length > 1 ? (
              <Row k="wt-sections" gap={6} wrap={true} width="full">
                {allSegments.length <= 8 ? (
                  <Chip
                    k="wt-sec-all"
                    text={ctx.i18n.t('guide.allChapters')}
                    count={String(allSegments.length)}
                    tone={effectiveSectionKey === ALL_SECTIONS_KEY ? 'accent' : 'neutral'}
                    onPress={() => setSelectedSection(ALL_SECTIONS_KEY)}
                  />
                ) : null}
                {sections.map((sec) => {
                  const segCount = allSegments.filter((s) => s.section_key === sec.key).length;
                  const title = resolveText(sec.title, sec.localized, effectiveLang).primary || sec.key;
                  return (
                    <Chip
                      k={`wt-sec-${sec.key}`}
                      text={title}
                      count={String(segCount)}
                      tone={effectiveSectionKey === sec.key ? 'accent' : 'neutral'}
                      onPress={() => setSelectedSection(sec.key)}
                    />
                  );
                })}
              </Row>
            ) : null}

            {orderSegments.length === 0 ? (
              <Text text={ctx.i18n.t('guide.noChapter')} size="sm" tone="muted" />
            ) : (
              <Column k="wt-order-segs" gap={12} width="full">
                {orderSegments.map((seg, i) => {
                  const rKey = index.segmentRouteMap.get(seg.key) || '';
                  const rColor = index.routeMap.get(rKey)?.color || '#64748b';
                  const fromT = formatNodeLabel(index, seg.from_node?.node_type || 'entry', seg.from_node?.key, effectiveLang);
                  const toT = formatNodeLabel(index, seg.to_node?.node_type || 'open', seg.to_node?.key, effectiveLang);
                  const isEnding = seg.to_node?.node_type === 'ending';
                  const focused = seg.key === focusedOrderSeg;
                  const segKey = `oseg-${wt.id}-${seg.key}${focused ? '-focus' : ''}`;
                  return (
                    <Collapsible
                      key={segKey}
                      k={segKey}
                      title={`${fromT.primary} → ${toT.primary}  ·  ${segmentCountLabel(ctx, seg.steps || [])}`}
                      icon={isEnding ? 'trophy-outline' : 'file-tree-outline'}
                      defaultOpen={focused || orderAutoExpand || i === 0}
                    >
                      {renderSegmentDetail(seg, rColor, false)}
                    </Collapsible>
                  );
                })}
              </Column>
            )}
          </Column>
        ) : null}

        {/* ==================== 视图 3：流程图（角色卡片 + 交互式 DAG 画布 + 右侧详情栏） ==================== */}
        {effectiveView === 'flowchart' ? (
          <Column k="wt-flow-view" gap={14} width="full">
            {/* 单路线模式下展示角色路线卡片，点选即可切换对应角色的流程图 */}
            {hasChars && !showAllRoutes ? (
              <Row k="wt-flow-chars" gap={10} wrap={true} width="full">
                {index.routes.map((route) => {
                  const active = route.key === activeRoute?.key;
                  return (
                    <Column
                      key={`froute-${route.key}`}
                      width={FLOW_CHAR_CARD_W}
                      gap={5}
                      padding={7}
                      radius={14}
                      background={active ? 'accentSoft' : 'cardBg'}
                      border={active ? 2 : 1}
                      borderColor={active ? 'accent' : 'cardBorder'}
                      hoverBackground={active ? 'accentSoft' : 'chipBg'}
                      label={route.name}
                      onPress={() => setSelectedRoute(route.key)}
                    >
                      {renderCharAvatar(route, FLOW_CHAR_AVATAR_H, 10, true)}
                      <Row gap={5} align="center" width="full">
                        <Box width={6} height={6} radius="full" background={route.color} shrink={0} />
                        <Column grow={1} basis={0} minWidth={0}>
                          <Text
                            text={route.name}
                            size="xs"
                            weight="semibold"
                            color={active ? 'accentSoftText' : 'textStrong'}
                            maxLines={1}
                          />
                        </Column>
                      </Row>
                      <Text
                        text={ctx.i18n.t('guide.summary', { endings: route.endings.length, sections: route.segments.length })}
                        size="xs"
                        tone="muted"
                        maxLines={1}
                      />
                    </Column>
                  );
                })}
              </Row>
            ) : null}

            <WalkthroughFlowchart
              ctx={ctx}
              k={`wt-fc-${activeWtId}-${showAllRoutes ? 'all' : activeRoute?.key || ''}`}
              wt={wt}
              index={index}
              routeKey={activeRoute?.key || null}
              showAllRoutes={showAllRoutes}
              langMode={effectiveLang}
              onJumpToSegment={handleJumpFromFlowchart}
            />
          </Column>
        ) : null}
      </Column>
    );
  };
}
