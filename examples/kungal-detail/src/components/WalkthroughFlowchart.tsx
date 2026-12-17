import { Badge, Box, Button, Column, Divider, Icon, IconButton, Row, ScrollArea, Stack, Text, useEffect, useState } from 'lunabox';
import type { Context } from 'lunabox';
import type { NmWalkthrough, NmWalkthroughStep } from '../types';
import { TextLink } from './common';
import {
  buildFlowGraph,
  endingTagText,
  endingTone,
  formatInlineBilingual,
  resolveText,
} from './walkthroughModel';
import type { ChartIndex, FlowEdge, FlowNode, LangMode } from './walkthroughModel';

const CANVAS_H = 480;
/** 默认假设画布可见宽度（用于初始居中；滚轮缩放与拖拽平移可自由调整） */
const DEFAULT_VIEW_W = 520;
const MIN_ZOOM = 0.45;
const MAX_ZOOM = 1.8;
const INSPECTOR_STEP_CHUNK = 40;
const MAX_FLOW_EDGES = 80;

type Selection = { kind: 'edge'; id: string } | { kind: 'node'; id: string } | null;

function clampZoom(v: number): number {
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Number(v.toFixed(3))));
}

export interface WalkthroughFlowchartProps {
  ctx: Context;
  k: string;
  wt: NmWalkthrough;
  index: ChartIndex;
  routeKey: string | null;
  showAllRoutes: boolean;
  langMode: LangMode;
  onJumpToSegment: (routeKey: string, segmentKey: string) => void;
}

export function WalkthroughFlowchart({
  ctx,
  k,
  wt,
  index,
  routeKey,
  showAllRoutes,
  langMode,
  onJumpToSegment,
}: WalkthroughFlowchartProps) {
  const effectiveRouteKey = showAllRoutes ? null : routeKey;
  const graph = buildFlowGraph(wt, index, effectiveRouteKey, langMode);

  const [selection, setSelection] = useState<Selection>(null);
  const [zoom, setZoom] = useState(1);
  const [panX, setPanX] = useState(0);
  const [panY, setPanY] = useState(0);
  const [stepLimit, setStepLimit] = useState(INSPECTOR_STEP_CHUNK);

  // 切换路线或切换「显示全部路线」时重置视口与选中态
  useEffect(() => {
    const fitScale =
      graph.width > DEFAULT_VIEW_W
        ? Math.max(MIN_ZOOM, Math.min(1, Number((DEFAULT_VIEW_W / graph.width).toFixed(2))))
        : 1;
    setZoom(fitScale);
    setPanX(0);
    setPanY(0);
    setSelection(null);
    setStepLimit(INSPECTOR_STEP_CHUNK);
  }, [wt.id, effectiveRouteKey, showAllRoutes]);

  useEffect(() => {
    setStepLimit(INSPECTOR_STEP_CHUNK);
  }, [selection?.kind, selection?.id]);

  if (graph.nodes.length === 0) {
    return (
      <Column
        k={`${k}-empty`}
        width="full"
        padding={24}
        radius={14}
        background="cardBg"
        border={1}
        borderColor="cardBorder"
        align="center"
      >
        <Text text={ctx.i18n.t('chart.empty')} size="sm" tone="muted" />
      </Column>
    );
  }

  // 极少数超大规模全部路线图超出安全渲染上限时，裁剪边数避免触碰宿主 2000 节点限制
  const truncated = graph.edges.length > MAX_FLOW_EDGES;
  const renderEdges = truncated ? graph.edges.slice(0, MAX_FLOW_EDGES) : graph.edges;
  const visibleNodeIds = truncated
    ? new Set(renderEdges.flatMap((e) => [e.fromId, e.toId]))
    : null;
  const renderNodes = visibleNodeIds
    ? graph.nodes.filter((n) => visibleNodeIds.has(n.id))
    : graph.nodes;

  const scaledW = Math.round(graph.width * zoom);
  const scaledH = Math.round(graph.height * zoom);
  const baseOffsetX = Math.max(0, Math.round((DEFAULT_VIEW_W - scaledW) / 2));
  const baseOffsetY = Math.max(0, Math.round((CANVAS_H - scaledH) / 2));
  const originX = baseOffsetX + panX;
  const originY = baseOffsetY + panY;

  const selectedEdge: FlowEdge | null =
    selection?.kind === 'edge' ? graph.edgeMap.get(selection.id) || null : null;
  const selectedNode: FlowNode | null =
    selection?.kind === 'node' ? graph.nodeMap.get(selection.id) || null : null;

  const resetView = () => {
    const fitScale =
      graph.width > DEFAULT_VIEW_W
        ? Math.max(MIN_ZOOM, Math.min(1, Number((DEFAULT_VIEW_W / graph.width).toFixed(2))))
        : 1;
    setZoom(fitScale);
    setPanX(0);
    setPanY(0);
  };

  const handleWheel = (ev: { dx: number; dy: number; precise?: boolean; scale?: number }) => {
    if (ev.scale && ev.scale > 0 && ev.scale !== 1) {
      setZoom((z) => clampZoom(z * ev.scale!));
      return;
    }
    if (!ev.dy) return;
    setZoom((z) => {
      const delta = ev.precise ? -ev.dy * 0.0025 : ev.dy > 0 ? -0.12 : 0.12;
      return clampZoom(z + delta);
    });
  };

  const sx = (v: number) => Math.round(originX + v * zoom);
  const sy = (v: number) => Math.round(originY + v * zoom);
  const sw = (v: number) => Math.max(1, Math.round(v * zoom));

  const renderEdgeLines = (edge: FlowEdge) => {
    const active = selectedEdge?.id === edge.id;
    const lineColor = active ? 'primary' : `${edge.color}@0.75`;
    const z = active ? 4 : 1;
    const pts = edge.points;
    const segs = [];

    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const x1 = sx(a.x);
      const y1 = sy(a.y);
      const x2 = sx(b.x);
      const y2 = sy(b.y);
      const isHoriz = Math.abs(y1 - y2) <= 1;
      const left = Math.min(x1, x2);
      const top = Math.min(y1, y2);
      const width = isHoriz ? Math.max(2, Math.abs(x2 - x1)) : 2;
      const height = isHoriz ? 2 : Math.max(2, Math.abs(y2 - y1));
      segs.push(
        <Box
          key={`el-${edge.id}-${i}`}
          position="absolute"
          left={left}
          top={top}
          width={width}
          height={height}
          background={lineColor}
          zIndex={z}
          pointerEvents="none"
        />,
      );
    }

    // 目标节点入口处的向下箭头
    const last = pts[pts.length - 1];
    if (last) {
      segs.push(
        <Box
          key={`ea-${edge.id}`}
          position="absolute"
          left={sx(last.x) - 6}
          top={sy(last.y) - 11}
          zIndex={z + 1}
          pointerEvents="none"
        >
          <Icon name="chevron-down" size={14} color={lineColor} />
        </Box>,
      );
    }

    return segs;
  };

  const renderEdgePill = (edge: FlowEdge) => {
    const active = selectedEdge?.id === edge.id;
    const pillW = Math.max(74, sw(edge.pillW));
    const pillH = Math.max(22, sw(edge.pillH));
    const left = Math.round(sx(edge.pillX + edge.pillW / 2) - pillW / 2);
    const top = Math.round(sy(edge.pillY + edge.pillH / 2) - pillH / 2);

    return (
      <Row
        key={`ep-${edge.id}`}
        position="absolute"
        left={left}
        top={top}
        width={pillW}
        height={pillH}
        zIndex={active ? 12 : 6}
        radius="full"
        gap={4}
        paddingX={8}
        align="center"
        justify="center"
        background={active ? 'primary' : 'cardBg'}
        hoverBackground={active ? 'primary' : 'accentSoft'}
        border={1}
        borderColor={active ? 'primary' : `${edge.color}@0.6`}
        shadow="sm"
        label={edge.pillLabel}
        onPress={() => setSelection({ kind: 'edge', id: edge.id })}
      >
        <Icon
          name="format-list-bulleted"
          size={12}
          color={active ? 'white' : edge.color}
        />
        <Text
          text={edge.pillLabel}
          size="xs"
          weight="medium"
          color={active ? 'white' : edge.color}
          maxLines={1}
          wrap={false}
        />
      </Row>
    );
  };

  const renderNode = (node: FlowNode) => {
    const active = selectedNode?.id === node.id;
    const w = Math.max(92, sw(node.w));
    const h = Math.max(30, sw(node.h));
    const left = Math.round(sx(node.x + node.w / 2) - w / 2);
    const top = Math.round(sy(node.y + node.h / 2) - h / 2);

    const isEnding = node.kind === 'ending';
    const isSave = node.kind === 'save';
    const isEntry = node.kind === 'entry';

    const bg = isEnding
      ? { light: `${node.color}@0.13`, dark: `${node.color}@0.22` }
      : isSave || isEntry
        ? 'cardBg'
        : 'chipBg';
    const borderCol = active
      ? 'primary'
      : isEnding
        ? `${node.color}@0.45`
        : 'cardBorder';
    const iconName = isSave
      ? 'content-save-outline'
      : isEnding
        ? 'trophy-outline'
        : isEntry
          ? 'play'
          : 'file-tree-outline';
    const iconColor = isEnding ? node.color : active ? 'accent' : 'textMuted';
    const textColor = isEnding ? { light: node.color, dark: 'textStrong' } : 'textStrong';

    return (
      <Row
        key={`fn-${node.id}`}
        position="absolute"
        left={left}
        top={top}
        width={w}
        height={h}
        zIndex={active ? 14 : 8}
        radius={isEnding ? 14 : 999}
        gap={6}
        paddingX={12}
        align="center"
        justify="center"
        background={bg}
        hoverBackground={isEnding ? { light: `${node.color}@0.2`, dark: `${node.color}@0.3` } : 'chipBg'}
        border={active ? 2 : 1}
        borderColor={borderCol}
        shadow="sm"
        label={node.label}
        onPress={() => setSelection({ kind: 'node', id: node.id })}
      >
        <Icon name={iconName} size={14} color={iconColor} />
        <Text
          text={node.label}
          size="xs"
          weight={isEnding || isSave ? 'semibold' : 'medium'}
          color={textColor}
          maxLines={1}
          wrap={false}
        />
      </Row>
    );
  };

  const renderInspectorStep = (step: NmWalkthroughStep, idx: number, choiceNum: number) => {
    const key = `ins-st-${idx}`;
    if (step.step_type === 'heading') {
      const t = resolveText(step.text, step.localized, langMode);
      if (!t.primary) return null;
      return (
        <Row key={key} gap={4} align="center" width="full" marginTop={idx > 0 ? 4 : 0}>
          <Icon name="bookmark-outline" size={12} tone="muted" />
          <Text text={formatInlineBilingual(t)} size="xs" weight="semibold" tone="muted" />
        </Row>
      );
    }

    if (step.step_type === 'choice') {
      const t = resolveText(step.text, step.localized, langMode);
      return (
        <Row key={key} gap={6} align="start" width="full">
          <Box
            minWidth={20}
            paddingX={4}
            paddingY={1}
            radius="full"
            background="chipBg"
            align="center"
            shrink={0}
          >
            <Text text={String(choiceNum)} size="xs" weight="medium" tone="muted" wrap={false} />
          </Box>
          <Column grow={1} basis={0} minWidth={0} gap={1}>
            <Text text={t.primary} size="xs" weight="medium" tone="strong" selectable={true} />
            {t.secondary ? <Text text={`(${t.secondary})`} size="xs" tone="faint" selectable={true} /> : null}
          </Column>
        </Row>
      );
    }

    const t = resolveText(step.text, step.localized, langMode);
    if (!t.primary) return null;
    const isNote = step.step_type === 'note';
    return (
      <Row key={key} gap={6} align="start" width="full">
        <Icon
          name={isNote ? 'information-outline' : 'gamepad-variant-outline'}
          size={13}
          tone={isNote ? 'muted' : 'warning'}
        />
        <Column grow={1} basis={0} minWidth={0} gap={1}>
          <Text text={t.primary} size="xs" tone={isNote ? 'muted' : 'default'} selectable={true} />
          {t.secondary ? <Text text={`(${t.secondary})`} size="xs" tone="faint" selectable={true} /> : null}
        </Column>
      </Row>
    );
  };

  const renderInspector = () => {
    if (selectedEdge) {
      const fromNode = graph.nodeMap.get(selectedEdge.fromId);
      const toNode = graph.nodeMap.get(selectedEdge.toId);
      const steps = selectedEdge.steps || [];
      const shown = steps.slice(0, stepLimit);
      const remaining = steps.length - shown.length;

      const reqNames = selectedEdge.requiresEndingKeys
        .map((rk) => {
          const e = index.endingMap.get(rk);
          return e ? resolveText(e.name, e.localized, langMode).primary : rk;
        })
        .filter(Boolean);
      const condText = selectedEdge.condition
        ? formatInlineBilingual(resolveText(selectedEdge.condition, selectedEdge.conditionLocalized, langMode))
        : '';

      let choiceSeq = 0;

      return (
        <Column k={`ins-edge-${selectedEdge.id}`} gap={12} width="full">
          <Text
            text={`${fromNode?.label || ''} → ${toNode?.label || ''}`}
            size="xs"
            weight="semibold"
            tone="muted"
          />

          {condText || reqNames.length > 0 ? (
            <Column
              gap={4}
              width="full"
              padding={10}
              radius={10}
              background={{ light: '#fef3c7', dark: '#78350f@0.32' }}
            >
              <Text text={ctx.i18n.t('guide.requirements')} size="xs" weight="semibold" tone="warning" />
              {condText ? <Text text={condText} size="xs" tone="default" /> : null}
              {reqNames.length > 0 ? (
                <Text text={ctx.i18n.t('chart.requires', { names: reqNames.join('、') })} size="xs" tone="muted" />
              ) : null}
            </Column>
          ) : null}

          {shown.length === 0 ? (
            <Text text={ctx.i18n.t('chart.continue')} size="xs" tone="muted" />
          ) : (
            <Column gap={8} width="full">
              {shown.map((st, i) => {
                if (st.step_type === 'heading') choiceSeq = 0;
                if (st.step_type === 'choice') choiceSeq += 1;
                return renderInspectorStep(st, i, choiceSeq);
              })}
            </Column>
          )}

          {remaining > 0 ? (
            <TextLink
              k="ins-more"
              text={ctx.i18n.t('chart.more', { count: remaining })}
              onPress={() => setStepLimit((n) => n + INSPECTOR_STEP_CHUNK)}
            />
          ) : null}

          <Box marginTop={4} width="full">
            <Button
              k="ins-jump"
              label={ctx.i18n.t('chart.openRoute')}
              icon="format-list-bulleted"
              variant="secondary"
              size="sm"
              onPress={() => onJumpToSegment(selectedEdge.routeKey, selectedEdge.segmentKey)}
            />
          </Box>
        </Column>
      );
    }

    if (selectedNode) {
      const incoming = renderEdges.filter((e) => e.toId === selectedNode.id);
      const outgoing = renderEdges.filter((e) => e.fromId === selectedNode.id);
      const endTag = endingTagText(selectedNode.ending);

      return (
        <Column k={`ins-node-${selectedNode.id}`} gap={12} width="full">
          <Column gap={4} width="full">
            <Row gap={6} align="center" wrap={true}>
              <Text text={selectedNode.label} size="sm" weight="bold" tone="strong" />
              {endTag ? <Badge label={endTag} tone={endingTone(selectedNode.ending)} /> : null}
            </Row>
            {selectedNode.sublabel ? (
              <Text text={selectedNode.sublabel} size="xs" tone="faint" />
            ) : null}
          </Column>

          <Divider subtle={true} />

          {incoming.length > 0 ? (
            <Column gap={8} width="full">
              <Text text={ctx.i18n.t('chart.incoming', { count: incoming.length })} size="xs" weight="semibold" tone="muted" />
              {incoming.map((e) => {
                const from = graph.nodeMap.get(e.fromId);
                return (
                  <Row
                    key={`in-${e.id}`}
                    width="full"
                    justify="between"
                    align="center"
                    gap={6}
                    paddingX={10}
                    paddingY={8}
                    radius={8}
                    background="chipBg"
                    hoverBackground="accentSoft"
                    onPress={() => setSelection({ kind: 'edge', id: e.id })}
                  >
                    <Text text={ctx.i18n.t('chart.from', { name: from?.label || '' })} size="xs" tone="default" maxLines={1} />
                    <Text text={e.pillLabel} size="xs" tone="accent" wrap={false} />
                  </Row>
                );
              })}
            </Column>
          ) : null}

          {outgoing.length > 0 ? (
            <Column gap={8} width="full">
              <Text text={ctx.i18n.t('chart.outgoing', { count: outgoing.length })} size="xs" weight="semibold" tone="muted" />
              {outgoing.map((e) => {
                const to = graph.nodeMap.get(e.toId);
                return (
                  <Row
                    key={`out-${e.id}`}
                    width="full"
                    justify="between"
                    align="center"
                    gap={6}
                    paddingX={10}
                    paddingY={8}
                    radius={8}
                    background="chipBg"
                    hoverBackground="accentSoft"
                    onPress={() => setSelection({ kind: 'edge', id: e.id })}
                  >
                    <Text text={ctx.i18n.t('chart.to', { name: to?.label || '' })} size="xs" tone="default" maxLines={1} />
                    <Text text={e.pillLabel} size="xs" tone="accent" wrap={false} />
                  </Row>
                );
              })}
            </Column>
          ) : null}
        </Column>
      );
    }

    return (
      <Column
        k="ins-placeholder"
        width="full"
        height={CANVAS_H - 32}
        justify="center"
        align="center"
        gap={10}
        paddingX={8}
      >
        <Icon name="file-tree-outline" size={28} tone="faint" />
        <Text text={ctx.i18n.t('chart.select')} size="sm" weight="medium" tone="muted" />
        <Text
          text={ctx.i18n.t('chart.selectHint')}
          size="xs"
          tone="faint"
        />
        {truncated ? (
          <Text
            text={ctx.i18n.t('chart.limit', { limit: MAX_FLOW_EDGES })}
            size="xs"
            tone="warning"
          />
        ) : null}
      </Column>
    );
  };

  return (
    <Row
      k={k}
      width="full"
      radius={14}
      background="cardBg"
      border={1}
      borderColor="cardBorder"
      clip={true}
      align="stretch"
    >
      {/* 左侧流程图画布：支持滚轮 / 捏合缩放、拖拽空白平移 */}
      <Stack
        k={`${k}-canvas`}
        grow={1}
        basis={0}
        minWidth={0}
        height={CANVAS_H}
        background={{ light: '#f8f9fc', dark: '#13141a' }}
        clip={true}
        onWheel={handleWheel}
      >
        {/* 铺底拖拽层：拖空白处平移画布，不遮挡节点和胶囊点击 */}
        <Box
          k={`${k}-pan-bg`}
          position="absolute"
          inset={0}
          zIndex={0}
          onPan={(ev) => {
            setPanX((x) => Math.round(x + ev.dx));
            setPanY((y) => Math.round(y + ev.dy));
          }}
        />

        {/* 连线层 */}
        {renderEdges.flatMap(renderEdgeLines)}

        {/* 连线选项胶囊层 */}
        {renderEdges.map(renderEdgePill)}

        {/* 节点层 */}
        {renderNodes.map(renderNode)}

        {/* 右上角缩放与重置浮条 */}
        <Column
          k={`${k}-controls`}
          position="absolute"
          top={10}
          right={10}
          zIndex={20}
          gap={4}
          padding={4}
          radius={12}
          background="cardBg"
          border={1}
          borderColor="cardBorder"
          shadow="sm"
          align="center"
        >
          <IconButton
            k={`${k}-zoom-in`}
            icon="magnify-plus-outline"
            size="sm"
            label={ctx.i18n.t('chart.zoomIn')}
            disabled={zoom >= MAX_ZOOM}
            onPress={() => setZoom((z) => clampZoom(z + 0.15))}
          />
          <IconButton
            k={`${k}-zoom-out`}
            icon="magnify-minus-outline"
            size="sm"
            label={ctx.i18n.t('chart.zoomOut')}
            disabled={zoom <= MIN_ZOOM}
            onPress={() => setZoom((z) => clampZoom(z - 0.15))}
          />
          <IconButton
            k={`${k}-reset`}
            icon="refresh"
            size="sm"
            label={ctx.i18n.t('chart.reset')}
            onPress={resetView}
          />
        </Column>

        {/* 左下角操作提示 */}
        <Box
          k={`${k}-hint`}
          position="absolute"
          bottom={10}
          left={12}
          zIndex={18}
          pointerEvents="none"
        >
          <Text
            text={ctx.i18n.t('chart.controls')}
            size="xs"
            tone="faint"
          />
        </Box>
      </Stack>

      {/* 右侧选项与节点详情侧栏 */}
      <Column
        k={`${k}-inspector`}
        width={252}
        shrink={0}
        height={CANVAS_H}
        borderLeft={true}
        borderColor="divider"
        background="cardBg"
      >
        <ScrollArea k={`${k}-ins-scroll`} height={CANVAS_H} padding="lg" gap="md">
          {renderInspector()}
        </ScrollArea>
      </Column>
    </Row>
  );
}
