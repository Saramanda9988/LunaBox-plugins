import { Badge, Box, Button, Column, Divider, Empty, Icon, IconButton, Image, Row, Skeleton, Text, useEffect, useState } from 'lunabox';
import type { Context } from 'lunabox';
import {
  isSensitive,
  langOrder,
  languageLabel,
  pickLocalized,
  walkthroughSourceLabel,
} from '../format';
import type { DetailStore } from '../store';
import type {
  NmCharacter,
  NmLocalized,
  NmWalkthrough,
  NmWalkthroughChart,
  NmWalkthroughEnding,
  NmWalkthroughEntry,
  NmWalkthroughSave,
  NmWalkthroughSection,
  NmWalkthroughSegment,
  NmWalkthroughStep,
  NmWalkthroughSummary,
  SlotRenderProps,
} from '../types';
import { Chip, SectionTitle, Segmented, StatusView, TextLink } from './common';

type LangMode = 'bilingual' | 'original' | 'zh';
type ViewMode = 'character' | 'order';

const COMMON_ROUTE_KEY = '__common__';
const ALL_SECTIONS_KEY = '__all__';
/** 单个分段默认展示的步骤上限，防止超长攻略触发宿主 2000 节点限制 */
const STEP_PAGE_SIZE = 50;
const CHAR_CARD_W = 112;
const CHAR_AVATAR_H = 112;

interface ResolvedText {
  primary: string;
  secondary: string;
}

const ZH_ORDER = ['zh-Hans', 'zh-Hant'];

function resolveText(
  original: string | null | undefined,
  localized: NmLocalized | undefined,
  mode: LangMode,
): ResolvedText {
  const orig = String(original || '').trim();
  const zh = pickLocalized(localized, ZH_ORDER).trim();
  if (!orig && !zh) return { primary: '', secondary: '' };
  if (!zh || zh === orig || mode === 'original') {
    return { primary: orig || zh, secondary: '' };
  }
  if (mode === 'zh') {
    return { primary: zh, secondary: '' };
  }
  return { primary: zh, secondary: orig };
}

function hasAnyLocalized(chart: NmWalkthroughChart | undefined): boolean {
  if (!chart) return false;
  const checkLoc = (loc?: NmLocalized) => Boolean(pickLocalized(loc, ZH_ORDER));
  for (const s of chart.sections || []) if (checkLoc(s.localized)) return true;
  for (const e of chart.endings || []) if (checkLoc(e.localized)) return true;
  for (const sv of chart.saves || []) if (checkLoc(sv.localized)) return true;
  for (const seg of chart.segments || []) {
    if (checkLoc(seg.condition_localized)) return true;
    for (const st of seg.steps || []) {
      if (checkLoc(st.localized) || checkLoc(st.remark_localized)) return true;
    }
  }
  return false;
}

interface RouteBucket {
  key: string;
  name: string;
  originalName: string;
  characterId: string;
  isCommon: boolean;
  endings: NmWalkthroughEnding[];
  segments: NmWalkthroughSegment[];
}

interface ChartIndex {
  sectionMap: Map<string, NmWalkthroughSection>;
  entryMap: Map<string, NmWalkthroughEntry>;
  saveMap: Map<string, NmWalkthroughSave>;
  endingMap: Map<string, NmWalkthroughEnding>;
  saveOriginSection: Map<string, string>;
  routes: RouteBucket[];
}

function buildChartIndex(
  wt: NmWalkthrough,
  order: string[],
): ChartIndex {
  const chart = wt.chart || {};
  const sectionMap = new Map<string, NmWalkthroughSection>();
  const entryMap = new Map<string, NmWalkthroughEntry>();
  const saveMap = new Map<string, NmWalkthroughSave>();
  const endingMap = new Map<string, NmWalkthroughEnding>();
  const saveOriginSection = new Map<string, string>();

  for (const s of chart.sections || []) sectionMap.set(s.key, s);
  for (const e of chart.entries || []) entryMap.set(e.key, e);
  for (const sv of chart.saves || []) saveMap.set(sv.key, sv);
  for (const end of chart.endings || []) endingMap.set(end.key, end);

  const segments = chart.segments || [];
  for (const seg of segments) {
    for (const st of seg.steps || []) {
      if (st.step_type === 'save' && st.save_key && !saveOriginSection.has(st.save_key)) {
        saveOriginSection.set(st.save_key, seg.section_key || '');
      }
    }
  }

  const chars = wt.characters || [];
  const charBuckets = new Map<string, RouteBucket>();
  for (const c of chars) {
    const label = pickLocalized(c.localized, order) || c.display_name || c.name;
    charBuckets.set(c.key, {
      key: c.key,
      name: label,
      originalName: c.display_name || c.name,
      characterId: String(c.character_id || ''),
      isCommon: false,
      endings: [],
      segments: [],
    });
  }

  const commonBucket: RouteBucket = {
    key: COMMON_ROUTE_KEY,
    name: '共通 / 其他',
    originalName: '',
    characterId: '',
    isCommon: true,
    endings: [],
    segments: [],
  };

  for (const end of chart.endings || []) {
    const keys = (end.character_keys || []).filter((k) => charBuckets.has(k));
    if (keys.length === 0) {
      commonBucket.endings.push(end);
    } else {
      for (const k of keys) charBuckets.get(k)!.endings.push(end);
    }
  }

  for (const seg of segments) {
    let owners: string[] = [];
    if (seg.to_node?.node_type === 'ending' && seg.to_node.key) {
      const end = endingMap.get(seg.to_node.key);
      owners = (end?.character_keys || []).filter((k) => charBuckets.has(k));
    } else if (seg.section_key) {
      const sec = sectionMap.get(seg.section_key);
      const secChars = (sec?.character_keys || []).filter((k) => charBuckets.has(k));
      if (secChars.length === 1) owners = secChars;
    }

    if (owners.length === 0) {
      commonBucket.segments.push(seg);
    } else {
      for (const k of owners) charBuckets.get(k)!.segments.push(seg);
    }
  }

  const routes = [...charBuckets.values()];
  if (commonBucket.endings.length > 0 || commonBucket.segments.length > 0 || routes.length === 0) {
    routes.push(commonBucket);
  }

  return { sectionMap, entryMap, saveMap, endingMap, saveOriginSection, routes };
}

function endingTone(end: NmWalkthroughEnding | undefined): 'brand' | 'success' | 'warning' | 'danger' | 'default' {
  const outcome = String(end?.outcome || end?.ending_type || '').toLowerCase();
  if (outcome === 'true') return 'brand';
  if (outcome === 'happy' || outcome === 'good') return 'success';
  if (outcome === 'bad') return 'danger';
  return 'default';
}

function endingTagText(end: NmWalkthroughEnding | undefined): string {
  if (!end) return '';
  const outcome = String(end.outcome || '').toLowerCase();
  const type = String(end.ending_type || '').toLowerCase();
  if (type === 'true' || outcome === 'true') return 'TRUE';
  if (outcome === 'bad' || type === 'bad') return 'BAD';
  if (end.after) return 'AFTER';
  if (end.other && end.other_label) return end.other_label;
  return '';
}

function walkthroughOptionLabel(item: NmWalkthroughSummary, idx: number): string {
  const parts: string[] = [];
  if (item.release?.display_name) parts.push(item.release.display_name);
  else parts.push(walkthroughSourceLabel(item.source, item.source_url));
  if (item.lang) parts.push(languageLabel(item.lang));
  if (Number(item.ending_count) > 0) parts.push(`${item.ending_count} 结局`);
  return parts.length > 0 ? parts.join(' · ') : `攻略 ${idx + 1}`;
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
    const [selectedSection, setSelectedSection] = useState(ALL_SECTIONS_KEY);
    const [choicesOnly, setChoicesOnly] = useState(false);
    const [expandedSegs, setExpandedSegs] = useState<Record<string, boolean>>({});
    const [stepLimits, setStepLimits] = useState<Record<string, number>>({});
    const [revealedChars, setRevealedChars] = useState<Record<string, boolean>>({});

    useEffect(() => {
      setSelectedWtId('');
      setSelectedRoute('');
      setSelectedSection(ALL_SECTIONS_KEY);
      setExpandedSegs({});
      setStepLimits({});
      setRevealedChars({});
    }, [gameId, workId]);

    useEffect(() => {
      setSelectedRoute('');
      setSelectedSection(ALL_SECTIONS_KEY);
      setExpandedSegs({});
      setStepLimits({});
    }, [activeWtId]);

    if (!work) {
      return <StatusView k="wt" state={state} store={store} game={game} what="攻略" />;
    }

    const handleRefresh = () => {
      if (!workId) return;
      void store.loadWalkthroughList(workId, { force: true });
      if (activeWtId) void store.loadWalkthrough(activeWtId, { force: true });
    };

    // 攻略列表加载中
    if (listState.status === 'loading' || listState.status === 'idle') {
      return (
        <Column k={`wt-loading-${workId}`} gap="md" width="full">
          <SectionTitle k="wt-title-loading" title="游戏攻略" />
          <Text text="正在从鲲 Galgame 加载攻略…" size="sm" tone="muted" />
          <Skeleton lines={6} height={16} />
        </Column>
      );
    }

    // 攻略列表出错
    if (listState.status === 'error' && listState.items.length === 0) {
      return (
        <Column k={`wt-err-${workId}`} gap="md" width="full" align="center">
          <Empty
            icon="cloud-alert-outline"
            title="获取鲲 Galgame 攻略失败"
            description={listState.error}
          />
          <Button
            k="wt-list-retry"
            label="重试"
            icon="refresh"
            variant="secondary"
            size="sm"
            onPress={handleRefresh}
          />
        </Column>
      );
    }

    // 暂无攻略
    if (listState.items.length === 0) {
      return (
        <Column k={`wt-empty-${workId}`} gap="md" width="full">
          <SectionTitle
            k="wt-title-empty"
            title="游戏攻略"
            extra={
              <IconButton
                k="wt-empty-refresh"
                icon="refresh"
                size="sm"
                label="重新检查攻略"
                disabled={listState.refreshing}
                onPress={handleRefresh}
              />
            }
          />
          <Empty
            icon="text-box-search-outline"
            title="暂无攻略"
            description="鲲 Galgame 暂未收录这部作品的分支攻略。"
          />
        </Column>
      );
    }

    // 单篇攻略加载中
    const wt = wtState.detail;
    if (!wt) {
      if (wtState.status === 'error') {
        return (
          <Column k={`wt-detail-err-${activeWtId}`} gap="md" width="full" align="center">
            <Empty
              icon="cloud-alert-outline"
              title="获取攻略详情失败"
              description={wtState.error}
            />
            <Button
              k="wt-detail-retry"
              label="重试"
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
          <SectionTitle k="wt-title-detail-loading" title="游戏攻略" />
          <Text text="正在加载选项与路线结构…" size="sm" tone="muted" />
          <Skeleton lines={8} height={16} />
        </Column>
      );
    }

    const chart = wt.chart || {};
    const index = buildChartIndex(wt, order);
    const hasChars = (wt.characters || []).length > 0;
    const effectiveView: ViewMode = hasChars ? viewMode : 'order';
    const hasTranslations = hasAnyLocalized(chart);
    const effectiveLang: LangMode = hasTranslations ? langMode : 'original';

    // 作品角色表，用于给攻略角色路线卡片匹配头像
    const workCharMap = new Map<string, NmCharacter>();
    for (const wc of work.characters || []) {
      if (wc?.id) workCharMap.set(String(wc.id), wc);
    }

    const activeRoute =
      index.routes.find((r) => r.key === selectedRoute) || index.routes[0];

    const sections = chart.sections || [];
    const allSegments = chart.segments || [];
    const activeSectionKey =
      selectedSection === ALL_SECTIONS_KEY || sections.some((s) => s.key === selectedSection)
        ? selectedSection
        : sections[0]?.key || ALL_SECTIONS_KEY;

    // 按顺序视图下，如果总段数超过 8 且有多个分组，默认选中第一个分组避免节点数过多
    const effectiveSectionKey =
      effectiveView === 'order' &&
      activeSectionKey === ALL_SECTIONS_KEY &&
      sections.length > 1 &&
      allSegments.length > 8
        ? sections[0].key
        : activeSectionKey;

    const visibleSegments: NmWalkthroughSegment[] =
      effectiveView === 'character'
        ? activeRoute?.segments || []
        : effectiveSectionKey === ALL_SECTIONS_KEY
          ? allSegments
          : allSegments.filter((s) => s.section_key === effectiveSectionKey);

    const totalVisibleSteps = visibleSegments.reduce((sum, s) => sum + (s.steps?.length || 0), 0);
    const autoExpandAll = visibleSegments.length <= 3 && totalVisibleSteps <= 80;

    const isExpanded = (seg: NmWalkthroughSegment, idx: number): boolean => {
      if (seg.key in expandedSegs) return Boolean(expandedSegs[seg.key]);
      if (autoExpandAll) return true;
      return idx === 0;
    };

    const toggleSeg = (segKey: string, currentlyOpen: boolean) => {
      setExpandedSegs((prev) => ({ ...prev, [segKey]: !currentlyOpen }));
    };

    const formatNodeLabel = (nodeType: string, key: string | null | undefined): ResolvedText => {
      if (nodeType === 'entry') {
        const entry: NmWalkthroughEntry | undefined = key ? index.entryMap.get(key) : undefined;
        if (entry) return resolveText(entry.label, entry.localized, effectiveLang);
        return { primary: '从头开始', secondary: '' };
      }
      if (nodeType === 'save') {
        const save: NmWalkthroughSave | undefined = key ? index.saveMap.get(key) : undefined;
        if (save) return resolveText(save.label, save.localized, effectiveLang);
        return { primary: key || '存档点', secondary: '' };
      }
      if (nodeType === 'ending') {
        const end = key ? index.endingMap.get(key) : undefined;
        if (end) return resolveText(end.name, end.localized, effectiveLang);
        return { primary: key || '结局', secondary: '' };
      }
      if (nodeType === 'collect') return { primary: 'CG / 要素回收', secondary: '' };
      if (nodeType === 'open') return { primary: '继续后续路线', secondary: '' };
      return { primary: key || nodeType || '节点', secondary: '' };
    };

    const renderStep = (step: NmWalkthroughStep, idx: number, choiceNum: number, segKey: string) => {
      const k = `st-${segKey}-${idx}`;
      if (step.step_type === 'heading') {
        const t = resolveText(step.text, step.localized, effectiveLang);
        if (!t.primary) return null;
        return (
          <Row
            key={k}
            gap={6}
            align="center"
            width="full"
            marginTop={idx > 0 ? 6 : 0}
            paddingY={2}
            borderBottom={true}
            borderColor="divider"
          >
            <Text text={t.primary} size="xs" weight="bold" tone="muted" selectable={true} />
            {t.secondary ? <Text text={t.secondary} size="xs" tone="faint" selectable={true} /> : null}
          </Row>
        );
      }

      if (step.step_type === 'save') {
        const sv = step.save_key ? index.saveMap.get(step.save_key) : undefined;
        const t = sv
          ? resolveText(sv.label, sv.localized, effectiveLang)
          : resolveText(step.text || step.save_key || '存档点', step.localized, effectiveLang);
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
            <Column grow={1} basis={0} minWidth={0} gap={1}>
              <Text
                text={`存档点：${t.primary}`}
                size="xs"
                weight="semibold"
                color="accentSoftText"
                selectable={true}
              />
              {t.secondary ? <Text text={t.secondary} size="xs" tone="muted" selectable={true} /> : null}
            </Column>
          </Row>
        );
      }

      if (step.step_type === 'choice') {
        const t = resolveText(step.text, step.localized, effectiveLang);
        const remark = step.remark ? resolveText(step.remark, step.remark_localized, effectiveLang) : null;
        const alts = (step.alternatives || [])
          .map((a) => resolveText(a.text, a.localized, effectiveLang).primary)
          .filter(Boolean);
        const extraLine = [
          alts.length > 0 ? `可选替代：${alts.join(' / ')}` : '',
          remark?.primary ? `备注：${remark.primary}` : '',
        ]
          .filter(Boolean)
          .join(' · ');

        return (
          <Row
            key={k}
            gap={8}
            align="start"
            width="full"
            paddingX={10}
            paddingY={6}
            radius={8}
            background="chipBg"
          >
            <Box
              minWidth={22}
              paddingX={5}
              paddingY={1}
              radius={6}
              background="cardBg"
              align="center"
              shrink={0}
            >
              <Text text={String(choiceNum)} size="xs" weight="semibold" tone="accent" wrap={false} />
            </Box>
            <Column grow={1} basis={0} minWidth={0} gap={2}>
              <Row gap={6} align="center" wrap={true}>
                <Text text={t.primary} size="sm" weight="medium" tone="strong" selectable={true} />
                {step.achievement ? <Badge label="成就" tone="warning" icon="trophy" /> : null}
              </Row>
              {t.secondary ? <Text text={t.secondary} size="xs" tone="muted" selectable={true} /> : null}
              {extraLine ? <Text text={extraLine} size="xs" tone="faint" selectable={true} /> : null}
            </Column>
          </Row>
        );
      }

      if (step.step_type === 'note') {
        const t = resolveText(step.text, step.localized, effectiveLang);
        if (!t.primary) return null;
        return (
          <Row key={k} gap={6} align="start" width="full" paddingX={6} paddingY={2}>
            <Icon name="information-outline" size={14} tone="muted" />
            <Column grow={1} basis={0} minWidth={0} gap={1}>
              <Text text={t.primary} size="xs" tone="muted" selectable={true} />
              {t.secondary ? <Text text={t.secondary} size="xs" tone="faint" selectable={true} /> : null}
            </Column>
          </Row>
        );
      }

      // action 及其他扩展步骤类型
      const t = resolveText(step.text, step.localized, effectiveLang);
      if (!t.primary) return null;
      return (
        <Row key={k} gap={6} align="start" width="full" paddingX={6} paddingY={2}>
          <Icon name="skip-next-circle" size={14} tone="faint" />
          <Column grow={1} basis={0} minWidth={0} gap={1}>
            <Text text={t.primary} size="xs" tone="default" selectable={true} />
            {t.secondary ? <Text text={t.secondary} size="xs" tone="faint" selectable={true} /> : null}
          </Column>
        </Row>
      );
    };

    const renderSegment = (seg: NmWalkthroughSegment, idx: number) => {
      const open = isExpanded(seg, idx);
      const fromText = formatNodeLabel(seg.from_node?.node_type || 'entry', seg.from_node?.key);
      const toText = formatNodeLabel(seg.to_node?.node_type || 'open', seg.to_node?.key);
      const targetEnding =
        seg.to_node?.node_type === 'ending' && seg.to_node.key
          ? index.endingMap.get(seg.to_node.key)
          : undefined;
      const endTag = endingTagText(targetEnding);
      const sec = seg.section_key ? index.sectionMap.get(seg.section_key) : undefined;
      const secTitle = sec ? resolveText(sec.title, sec.localized, effectiveLang).primary : '';

      const rawSteps = seg.steps || [];
      const choiceCount = rawSteps.filter((s) => s.step_type === 'choice').length;
      const saveCount = rawSteps.filter((s) => s.step_type === 'save').length;
      const actionCount = rawSteps.filter((s) => s.step_type === 'action').length;
      const countSummary = [
        choiceCount > 0 ? `${choiceCount} 选项` : '',
        saveCount > 0 ? `${saveCount} 存档` : '',
        actionCount > 0 ? `${actionCount} 行动` : '',
      ]
        .filter(Boolean)
        .join(' · ') || `${rawSteps.length} 步`;

      const filteredSteps = choicesOnly
        ? rawSteps.filter((s) => s.step_type === 'choice' || s.step_type === 'save' || s.step_type === 'heading')
        : rawSteps;
      const hiddenCount = rawSteps.length - filteredSteps.length;
      const limit = stepLimits[seg.key] || STEP_PAGE_SIZE;
      const shownSteps = filteredSteps.slice(0, limit);
      const remainingSteps = filteredSteps.length - shownSteps.length;

      const reqNames = (seg.requires_ending_keys || [])
        .map((k) => {
          const e = index.endingMap.get(k);
          return e ? resolveText(e.name, e.localized, effectiveLang).primary : k;
        })
        .filter(Boolean);
      const condText = seg.condition
        ? resolveText(seg.condition, seg.condition_localized, effectiveLang).primary
        : '';
      const prerequisiteLine = [
        reqNames.length > 0 ? `前置结局：${reqNames.join('、')}` : '',
        condText ? `条件：${condText}` : '',
      ]
        .filter(Boolean)
        .join(' · ');

      const saveOriginKey =
        seg.from_node?.node_type === 'save' && seg.from_node.key
          ? index.saveOriginSection.get(seg.from_node.key) || ''
          : '';
      const saveOriginSec = saveOriginKey ? index.sectionMap.get(saveOriginKey) : undefined;
      const saveOriginTitle = saveOriginSec
        ? resolveText(saveOriginSec.title, saveOriginSec.localized, effectiveLang).primary
        : '';

      let choiceSeq = 0;

      return (
        <Column
          key={`seg-${seg.key}`}
          width="full"
          radius={14}
          background="cardBg"
          border={1}
          borderColor="cardBorder"
        >
          {/* 分段页头：起点 → 终点 + 统计 + 折叠开关 */}
          <Row
            k={`seg-hdr-${seg.key}`}
            width="full"
            justify="between"
            align="center"
            gap="sm"
            paddingX={14}
            paddingY={12}
            radius={14}
            hoverBackground="chipBg"
            label={`${fromText.primary} → ${toText.primary}`}
            onPress={() => toggleSeg(seg.key, open)}
          >
            <Row gap={8} align="center" wrap={true} grow={1} basis={0} minWidth={0}>
              <Row
                gap={4}
                align="center"
                paddingX={8}
                paddingY={3}
                radius={8}
                background={seg.from_node?.node_type === 'save' ? 'accentSoft' : 'chipBg'}
              >
                <Icon
                  name={seg.from_node?.node_type === 'save' ? 'content-save-outline' : 'play'}
                  size={13}
                  color={seg.from_node?.node_type === 'save' ? 'accentSoftText' : 'textMuted'}
                />
                <Text
                  text={fromText.primary}
                  size="xs"
                  weight="medium"
                  color={seg.from_node?.node_type === 'save' ? 'accentSoftText' : 'textMuted'}
                  wrap={false}
                />
              </Row>

              <Icon name="arrow-right" size={14} tone="faint" />

              <Text
                text={toText.primary}
                size="sm"
                weight="semibold"
                tone={targetEnding ? 'strong' : 'default'}
              />
              {endTag ? <Badge label={endTag} tone={endingTone(targetEnding)} /> : null}
              {effectiveView === 'character' && secTitle ? (
                <Text text={`· ${secTitle}`} size="xs" tone="faint" />
              ) : null}
            </Row>

            <Row gap={8} align="center" shrink={0}>
              <Text text={countSummary} size="xs" tone="faint" wrap={false} />
              <Icon name={open ? 'chevron-down' : 'chevron-right'} size={16} tone="muted" />
            </Row>
          </Row>

          {/* 展开内容 */}
          {open ? (
            <Column width="full" gap={8} paddingX={14} paddingBottom={14}>
              <Divider subtle={true} />

              {prerequisiteLine ? (
                <Row
                  gap={6}
                  align="center"
                  width="full"
                  paddingX={10}
                  paddingY={6}
                  radius={8}
                  background="chipBg"
                >
                  <Icon name="lock" size={13} tone="warning" />
                  <Text text={prerequisiteLine} size="xs" tone="warning" selectable={true} />
                </Row>
              ) : null}

              {saveOriginTitle && saveOriginKey !== seg.section_key ? (
                <Text
                  text={`提示：起点存档「${fromText.primary}」位于「${saveOriginTitle}」中。`}
                  size="xs"
                  tone="faint"
                />
              ) : null}

              {shownSteps.length === 0 ? (
                <Text
                  text={
                    hiddenCount > 0
                      ? `本段没有选项或存档点（已隐藏 ${hiddenCount} 条行动/备注）。`
                      : '本段无额外选项，直接推进即可。'
                  }
                  size="xs"
                  tone="muted"
                />
              ) : (
                <Column gap={6} width="full">
                  {shownSteps.map((st, i) => {
                    if (st.step_type === 'choice') choiceSeq += 1;
                    return renderStep(st, i, choiceSeq, seg.key);
                  })}
                </Column>
              )}

              {remainingSteps > 0 ? (
                <Row gap="sm" align="center" marginTop={4}>
                  <TextLink
                    k={`seg-more-${seg.key}`}
                    text={`展开后续步骤（还有 ${remainingSteps} 项）`}
                    onPress={() =>
                      setStepLimits((prev) => ({
                        ...prev,
                        [seg.key]: (prev[seg.key] || STEP_PAGE_SIZE) + STEP_PAGE_SIZE,
                      }))
                    }
                  />
                </Row>
              ) : null}
            </Column>
          ) : null}
        </Column>
      );
    };

    const sourceName = walkthroughSourceLabel(wt.source, wt.source_url);
    const metaNotice = [
      `整理自 ${sourceName}`,
      wt.source_author ? `作者 ${wt.source_author}` : '',
      wt.source_updated_on ? `原页更新于 ${wt.source_updated_on}` : '',
      wt.lang ? `原文语言：${languageLabel(wt.lang)}` : '',
      hasTranslations ? '中文选项为机器翻译，游戏内以原文为准' : '',
    ]
      .filter(Boolean)
      .join(' · ');

    const legend = chart.legend || [];

    return (
      <Column k={`wt-${gameId}-${activeWtId}`} gap={20} width="full">
        {/* 顶栏：标题 + 语言切换 + 刷新 */}
        <SectionTitle
          k="wt-title"
          title="游戏攻略"
          extra={
            <Row gap={8} align="center">
              {hasTranslations ? (
                <Segmented
                  k="wt-lang"
                  value={effectiveLang}
                  items={[
                    { key: 'bilingual', label: '双语' },
                    { key: 'original', label: '原文' },
                    { key: 'zh', label: '中文' },
                  ]}
                  onChange={setLangMode}
                />
              ) : null}
              <IconButton
                k="wt-refresh"
                icon="refresh"
                size="sm"
                label={wtState.refreshing ? '同步中…' : '刷新攻略'}
                disabled={wtState.refreshing}
                onPress={handleRefresh}
              />
            </Row>
          }
        />

        {/* 多篇攻略切换（仅当同一作品收录了多份攻略时显示） */}
        {listState.items.length > 1 ? (
          <Row k="wt-picker" gap={6} wrap={true} align="center" width="full">
            <Text text="切换攻略" size="xs" tone="muted" wrap={false} />
            {listState.items.map((it, i) => (
              <Chip
                k={`wt-pick-${it.id}`}
                text={walkthroughOptionLabel(it, i)}
                tone={it.id === activeWtId ? 'accent' : 'neutral'}
                onPress={() => setSelectedWtId(it.id)}
              />
            ))}
          </Row>
        ) : null}

        {/* 概览统计 + 原页面外链 + 来源说明 */}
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
                <Text text={`${wt.ending_count ?? (chart.endings?.length || 0)} 个结局`} size="xs" tone="muted" wrap={false} />
              </Row>
              <Row gap={4} align="center">
                <Icon name="content-save-outline" size={14} tone="muted" />
                <Text text={`${wt.save_count ?? (chart.saves?.length || 0)} 个存档点`} size="xs" tone="muted" wrap={false} />
              </Row>
              {hasChars ? (
                <Row gap={4} align="center">
                  <Icon name="account" size={14} tone="muted" />
                  <Text text={`${wt.characters!.length} 名角色`} size="xs" tone="muted" wrap={false} />
                </Row>
              ) : null}
              <Row gap={4} align="center">
                <Icon name="file-tree-outline" size={14} tone="muted" />
                <Text text={`${wt.segment_count ?? allSegments.length} 段分支`} size="xs" tone="muted" wrap={false} />
              </Row>
            </Row>

            {wt.source_url ? (
              <Button
                k="wt-open-source"
                label="查看原攻略页面"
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

        {/* 视图切换与步骤过滤 */}
        <Row k="wt-controls" justify="between" align="center" wrap={true} gap="sm" width="full">
          {hasChars ? (
            <Segmented
              k="wt-view-mode"
              value={effectiveView}
              items={[
                { key: 'character', label: '按角色' },
                { key: 'order', label: '按顺序' },
              ]}
              onChange={setViewMode}
            />
          ) : (
            <Text text="按攻略顺序" size="sm" weight="semibold" tone="muted" />
          )}

          <Row gap={6} align="center">
            <Chip
              k="wt-choices-only"
              text={choicesOnly ? '仅看选项与存档（已开启）' : '仅看选项与存档'}
              tone={choicesOnly ? 'accent' : 'neutral'}
              onPress={() => setChoicesOnly(!choicesOnly)}
            />
          </Row>
        </Row>

        {/* 按角色：角色路线卡片 */}
        {effectiveView === 'character' ? (
          <Column k="wt-char-routes" gap={12} width="full">
            <Row gap={10} wrap={true} width="full">
              {index.routes.map((route) => {
                const active = route.key === activeRoute?.key;
                const wc = route.characterId ? workCharMap.get(route.characterId) : undefined;
                const img = wc?.image || wc?.figure || null;
                const blurred =
                  Boolean(blurNsfw) &&
                  isSensitive(img, Boolean(cfg.blurSuggestive)) &&
                  !revealedChars[route.key];

                return (
                  <Column
                    key={`route-${route.key}`}
                    width={CHAR_CARD_W}
                    gap={6}
                    padding={8}
                    radius={14}
                    background={active ? 'accentSoft' : 'cardBg'}
                    border={active ? 2 : 1}
                    borderColor={active ? 'accent' : 'cardBorder'}
                    hoverBackground={active ? 'accentSoft' : 'chipBg'}
                    label={route.name}
                    onPress={() => setSelectedRoute(route.key)}
                  >
                    {img?.url ? (
                      <Image
                        k={`route-img-${route.key}`}
                        src={img.url}
                        width="full"
                        height={CHAR_AVATAR_H}
                        radius={10}
                        fit="cover"
                        blur={blurred}
                        onPress={
                          blurred
                            ? () => setRevealedChars((prev) => ({ ...prev, [route.key]: true }))
                            : undefined
                        }
                      />
                    ) : (
                      <Column
                        k={`route-ph-${route.key}`}
                        width="full"
                        height={CHAR_AVATAR_H}
                        radius={10}
                        background="chipBg"
                        align="center"
                        justify="center"
                      >
                        <Icon
                          name={route.isCommon ? 'file-tree-outline' : 'account'}
                          size={26}
                          tone={active ? 'accent' : 'muted'}
                        />
                      </Column>
                    )}
                    <Text
                      text={route.name}
                      size="xs"
                      weight="semibold"
                      color={active ? 'accentSoftText' : 'textStrong'}
                      maxLines={1}
                    />
                    <Text
                      text={`${route.endings.length} 个结局 · ${route.segments.length} 段`}
                      size="xs"
                      tone="muted"
                      maxLines={1}
                    />
                  </Column>
                );
              })}
            </Row>

            {/* 当前选中路线的结局一览 */}
            {activeRoute && activeRoute.endings.length > 0 ? (
              <Row k="wt-route-endings" gap={6} wrap={true} align="center" width="full">
                <Text text="路线结局" size="xs" tone="muted" wrap={false} />
                {activeRoute.endings.map((end) => {
                  const t = resolveText(end.name, end.localized, effectiveLang);
                  const tag = endingTagText(end);
                  return (
                    <Badge
                      key={`rend-${end.key}`}
                      label={tag ? `${t.primary} · ${tag}` : t.primary}
                      tone={endingTone(end)}
                    />
                  );
                })}
              </Row>
            ) : null}
          </Column>
        ) : null}

        {/* 按顺序：章节分组切换 */}
        {effectiveView === 'order' && sections.length > 1 ? (
          <Row k="wt-sections" gap={6} wrap={true} width="full">
            {allSegments.length <= 8 ? (
              <Chip
                k="wt-sec-all"
                text="全部章节"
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

        {/* 分段攻略列表 */}
        {visibleSegments.length === 0 ? (
          <Text text="该分类下暂无攻略分支。" size="sm" tone="muted" />
        ) : (
          <Column k="wt-segments" gap={12} width="full">
            {visibleSegments.map((seg, i) => renderSegment(seg, i))}
          </Column>
        )}
      </Column>
    );
  };
}
