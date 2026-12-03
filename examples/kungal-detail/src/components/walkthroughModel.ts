import { pickLocalized } from '../format';
import type {
  NmLocalized,
  NmWalkthrough,
  NmWalkthroughChart,
  NmWalkthroughEnding,
  NmWalkthroughEntry,
  NmWalkthroughSave,
  NmWalkthroughSection,
  NmWalkthroughSegment,
  NmWalkthroughStep,
} from '../types';

export type LangMode = 'bilingual' | 'original' | 'zh';
export type ViewMode = 'character' | 'order' | 'flowchart';

export const COMMON_ROUTE_KEY = '__common__';
export const ALL_SECTIONS_KEY = '__all__';

const ZH_ORDER = ['zh-Hans', 'zh-Hant'];

/** 角色路线语义色板（与鲲 Galgame 攻略页一致：蓝、洋红、翠绿、琥珀、玫红、紫、青、橙） */
export const ROUTE_PALETTE = [
  '#3b82f6',
  '#ec4899',
  '#10b981',
  '#d97706',
  '#f43f5e',
  '#8b5cf6',
  '#06b6d4',
  '#f97316',
];
export const COMMON_ROUTE_COLOR = '#64748b';

export interface ResolvedText {
  primary: string;
  secondary: string;
}

export function resolveText(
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

export function formatInlineBilingual(t: ResolvedText): string {
  return t.secondary ? `${t.primary} (${t.secondary})` : t.primary;
}

export function hasAnyLocalized(chart: NmWalkthroughChart | undefined): boolean {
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

export interface RouteBucket {
  key: string;
  name: string;
  originalName: string;
  characterId: string;
  color: string;
  isCommon: boolean;
  endings: NmWalkthroughEnding[];
  segments: NmWalkthroughSegment[];
}

export interface ChartIndex {
  sectionMap: Map<string, NmWalkthroughSection>;
  entryMap: Map<string, NmWalkthroughEntry>;
  saveMap: Map<string, NmWalkthroughSave>;
  endingMap: Map<string, NmWalkthroughEnding>;
  saveOriginSection: Map<string, string>;
  segmentRouteMap: Map<string, string>;
  routeMap: Map<string, RouteBucket>;
  routes: RouteBucket[];
}

export function buildChartIndex(wt: NmWalkthrough, order: string[]): ChartIndex {
  const chart = wt.chart || {};
  const sectionMap = new Map<string, NmWalkthroughSection>();
  const entryMap = new Map<string, NmWalkthroughEntry>();
  const saveMap = new Map<string, NmWalkthroughSave>();
  const endingMap = new Map<string, NmWalkthroughEnding>();
  const saveOriginSection = new Map<string, string>();
  const segmentRouteMap = new Map<string, string>();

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
  chars.forEach((c, idx) => {
    const label = pickLocalized(c.localized, order) || c.display_name || c.name;
    charBuckets.set(c.key, {
      key: c.key,
      name: label,
      originalName: c.display_name || c.name,
      characterId: String(c.character_id || ''),
      color: ROUTE_PALETTE[idx % ROUTE_PALETTE.length],
      isCommon: false,
      endings: [],
      segments: [],
    });
  });

  const commonBucket: RouteBucket = {
    key: COMMON_ROUTE_KEY,
    name: '共通 / 其他',
    originalName: '',
    characterId: '',
    color: COMMON_ROUTE_COLOR,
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
      segmentRouteMap.set(seg.key, COMMON_ROUTE_KEY);
    } else {
      segmentRouteMap.set(seg.key, owners[0]);
      for (const k of owners) charBuckets.get(k)!.segments.push(seg);
    }
  }

  const routes = [...charBuckets.values()];
  if (commonBucket.endings.length > 0 || commonBucket.segments.length > 0 || routes.length === 0) {
    routes.push(commonBucket);
  }

  const routeMap = new Map<string, RouteBucket>();
  for (const r of routes) routeMap.set(r.key, r);

  return {
    sectionMap,
    entryMap,
    saveMap,
    endingMap,
    saveOriginSection,
    segmentRouteMap,
    routeMap,
    routes,
  };
}

export function formatNodeLabel(
  index: ChartIndex,
  nodeType: string,
  key: string | null | undefined,
  langMode: LangMode,
): ResolvedText {
  if (nodeType === 'entry') {
    const entry = key ? index.entryMap.get(key) : undefined;
    if (entry) return resolveText(entry.label, entry.localized, langMode);
    return { primary: '从头开始', secondary: '' };
  }
  if (nodeType === 'save') {
    const save = key ? index.saveMap.get(key) : undefined;
    if (save) return resolveText(save.label, save.localized, langMode);
    return { primary: key || '存档点', secondary: '' };
  }
  if (nodeType === 'ending') {
    const end = key ? index.endingMap.get(key) : undefined;
    if (end) return resolveText(end.name, end.localized, langMode);
    return { primary: key || '结局', secondary: '' };
  }
  if (nodeType === 'collect') return { primary: 'CG / 要素回收', secondary: '' };
  if (nodeType === 'open') return { primary: '继续后续路线', secondary: '' };
  return { primary: key || nodeType || '节点', secondary: '' };
}

export function endingTone(
  end: NmWalkthroughEnding | undefined,
): 'brand' | 'success' | 'warning' | 'danger' | 'default' {
  const outcome = String(end?.outcome || end?.ending_type || '').toLowerCase();
  if (outcome === 'true') return 'brand';
  if (outcome === 'happy' || outcome === 'good') return 'success';
  if (outcome === 'bad') return 'danger';
  return 'default';
}

export function endingTagText(end: NmWalkthroughEnding | undefined): string {
  if (!end) return '';
  const outcome = String(end.outcome || '').toLowerCase();
  const type = String(end.ending_type || '').toLowerCase();
  if (type === 'true' || outcome === 'true') return 'TRUE';
  if (outcome === 'bad' || type === 'bad') return 'BAD';
  if (end.after) return 'AFTER';
  if (end.other && end.other_label) return end.other_label;
  return '';
}

// ---------- 流程图数据结构与分层 DAG 布局 ----------

export type FlowNodeKind = 'entry' | 'save' | 'ending' | 'collect' | 'open';

export interface FlowNode {
  id: string;
  kind: FlowNodeKind;
  rawKey: string;
  label: string;
  sublabel: string;
  color: string;
  ending?: NmWalkthroughEnding;
  level: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface FlowEdge {
  id: string;
  segmentKey: string;
  routeKey: string;
  color: string;
  fromId: string;
  toId: string;
  steps: NmWalkthroughStep[];
  choiceCount: number;
  actionCount: number;
  pillLabel: string;
  condition?: string | null;
  conditionLocalized?: NmLocalized;
  requiresEndingKeys: string[];
  pillX: number;
  pillY: number;
  pillW: number;
  pillH: number;
  /** 正交折线点列（逻辑坐标），供原生 Box 直线段绘制 */
  points: Array<{ x: number; y: number }>;
}

export interface FlowGraphLayout {
  nodes: FlowNode[];
  edges: FlowEdge[];
  nodeMap: Map<string, FlowNode>;
  edgeMap: Map<string, FlowEdge>;
  width: number;
  height: number;
}

/** 估算节点宽度，让中文与日文标签不拥挤也不截断 */
function estimateTextPx(text: string): number {
  let w = 0;
  for (const ch of text) {
    w += ch.charCodeAt(0) > 0x7f ? 12.5 : 7.2;
  }
  return w;
}

function makeNodeId(nodeType: string, key: string | null | undefined, segKey: string): string {
  if (nodeType === 'entry' || nodeType === 'save' || nodeType === 'ending') {
    return `${nodeType}:${key || segKey}`;
  }
  return `${nodeType}:${segKey}`;
}

function edgePillText(choiceCount: number, actionCount: number, stepCount: number): string {
  if (choiceCount > 0) return `${choiceCount} 个选项`;
  if (actionCount > 0) return `${actionCount} 项行动`;
  if (stepCount > 0) return `${stepCount} 条说明`;
  return '直接推进';
}

/**
 * 构建流程图并完成分层 DAG 布局：
 * - 将每个分段在内部的 `step_type === 'save'` 处拆分为子边，自动在存档点处形成分支树（与鲲 Galgame 官网一致）。
 * - 使用最长路径分层 + 重心法减少交叉 + 正交连线，并避免节点与标签重叠。
 */
export function buildFlowGraph(
  wt: NmWalkthrough,
  index: ChartIndex,
  routeKey: string | null,
  langMode: LangMode,
): FlowGraphLayout {
  const segments =
    routeKey && index.routeMap.has(routeKey)
      ? index.routeMap.get(routeKey)!.segments
      : wt.chart?.segments || [];

  const nodeMap = new Map<string, FlowNode>();
  const edges: FlowEdge[] = [];

  const ensureNode = (
    nodeType: string,
    rawKey: string | null | undefined,
    segKey: string,
    fallbackColor: string,
  ): FlowNode => {
    const kind: FlowNodeKind =
      nodeType === 'entry' ||
      nodeType === 'save' ||
      nodeType === 'ending' ||
      nodeType === 'collect' ||
      nodeType === 'open'
        ? nodeType
        : 'open';
    const id = makeNodeId(kind, rawKey, segKey);
    const existing = nodeMap.get(id);
    if (existing) return existing;

    const resolved = formatNodeLabel(index, kind, rawKey, langMode);
    const ending = kind === 'ending' && rawKey ? index.endingMap.get(rawKey) : undefined;
    let color = fallbackColor;
    if (ending?.character_keys?.length) {
      const r = index.routeMap.get(ending.character_keys[0]);
      if (r) color = r.color;
    } else if (kind === 'ending') {
      color = COMMON_ROUTE_COLOR;
    }

    const minW = kind === 'ending' ? 148 : 112;
    const maxW = kind === 'ending' ? 220 : 186;
    const w = Math.round(Math.max(minW, Math.min(maxW, estimateTextPx(resolved.primary) + 46)));
    const h = kind === 'ending' ? 42 : 36;

    const node: FlowNode = {
      id,
      kind,
      rawKey: String(rawKey || ''),
      label: resolved.primary,
      sublabel: resolved.secondary,
      color,
      ending,
      level: 0,
      x: 0,
      y: 0,
      w,
      h,
    };
    nodeMap.set(id, node);
    return node;
  };

  for (const seg of segments) {
    const ownerRouteKey = routeKey || index.segmentRouteMap.get(seg.key) || COMMON_ROUTE_KEY;
    const routeColor = index.routeMap.get(ownerRouteKey)?.color || COMMON_ROUTE_COLOR;
    const steps = seg.steps || [];

    // 按内部 save 步骤切分，还原「存档01 -> 24个选项 -> 存档13 -> 1个选项 -> 结局」结构
    let curFromType = seg.from_node?.node_type || 'entry';
    let curFromKey = seg.from_node?.key || null;
    let chunk: NmWalkthroughStep[] = [];
    let partIdx = 0;

    const pushEdge = (toType: string, toKey: string | null | undefined, edgeSteps: NmWalkthroughStep[]) => {
      const fromNode = ensureNode(curFromType, curFromKey, seg.key, routeColor);
      const toNode = ensureNode(toType, toKey, seg.key, routeColor);
      const choiceCount = edgeSteps.filter((s) => s.step_type === 'choice').length;
      const actionCount = edgeSteps.filter((s) => s.step_type === 'action').length;
      const pillLabel = edgePillText(choiceCount, actionCount, edgeSteps.length);
      const pillW = Math.round(Math.max(82, Math.min(130, estimateTextPx(pillLabel) + 34)));

      edges.push({
        id: `${seg.key}#${partIdx}`,
        segmentKey: seg.key,
        routeKey: ownerRouteKey,
        color: routeColor,
        fromId: fromNode.id,
        toId: toNode.id,
        steps: edgeSteps,
        choiceCount,
        actionCount,
        pillLabel,
        condition: partIdx === 0 ? seg.condition : null,
        conditionLocalized: partIdx === 0 ? seg.condition_localized : undefined,
        requiresEndingKeys: partIdx === 0 ? seg.requires_ending_keys || [] : [],
        pillX: 0,
        pillY: 0,
        pillW,
        pillH: 26,
        points: [],
      });
      partIdx += 1;
    };

    for (const st of steps) {
      if (st.step_type === 'save' && st.save_key) {
        pushEdge('save', st.save_key, chunk);
        curFromType = 'save';
        curFromKey = st.save_key;
        chunk = [];
      } else {
        chunk.push(st);
      }
    }
    pushEdge(seg.to_node?.node_type || 'open', seg.to_node?.key, chunk);
  }

  const nodes = [...nodeMap.values()];
  if (nodes.length === 0) {
    return { nodes: [], edges: [], nodeMap, edgeMap: new Map(), width: 320, height: 200 };
  }

  // 1. 拓扑最长路径分层（限制迭代次数防止异常数据存在环时死循环）
  const outEdges = new Map<string, FlowEdge[]>();
  const inEdges = new Map<string, FlowEdge[]>();
  for (const n of nodes) {
    outEdges.set(n.id, []);
    inEdges.set(n.id, []);
  }
  for (const e of edges) {
    outEdges.get(e.fromId)!.push(e);
    inEdges.get(e.toId)!.push(e);
  }

  const maxRelax = Math.min(nodes.length + 2, 48);
  for (let iter = 0; iter < maxRelax; iter++) {
    let changed = false;
    for (const e of edges) {
      if (e.fromId === e.toId) continue;
      const u = nodeMap.get(e.fromId)!;
      const v = nodeMap.get(e.toId)!;
      if (v.level < u.level + 1) {
        v.level = u.level + 1;
        changed = true;
      }
    }
    if (!changed) break;
  }

  // 2. 按层分组，并基于父节点位置做 2 轮重心排序以减少连线交叉
  const maxLevel = nodes.reduce((m, n) => Math.max(m, n.level), 0);
  const layers: FlowNode[][] = Array.from({ length: maxLevel + 1 }, () => []);
  for (const n of nodes) layers[n.level].push(n);

  const indexInLayer = new Map<string, number>();
  const syncOrder = () => {
    for (const layer of layers) {
      layer.forEach((n, i) => indexInLayer.set(n.id, i));
    }
  };
  syncOrder();

  for (let pass = 0; pass < 2; pass++) {
    for (let lv = 1; lv <= maxLevel; lv++) {
      layers[lv].sort((a, b) => {
        const score = (node: FlowNode) => {
          const parents = inEdges.get(node.id) || [];
          if (parents.length === 0) return indexInLayer.get(node.id) || 0;
          const sum = parents.reduce((s, e) => s + (indexInLayer.get(e.fromId) || 0), 0);
          return sum / parents.length;
        };
        return score(a) - score(b);
      });
    }
    syncOrder();
  }

  // 3. 计算每层节点坐标（水平居中对齐）
  const PAD_X = 36;
  const PAD_Y = 28;
  const NODE_GAP_X = 28;
  const LEVEL_GAP_Y = 82;

  const layerWidths = layers.map((layer) => {
    if (layer.length === 0) return 0;
    return layer.reduce((s, n) => s + n.w, 0) + (layer.length - 1) * NODE_GAP_X;
  });
  const contentW = Math.max(300, ...layerWidths);
  const totalW = contentW + PAD_X * 2;

  let curY = PAD_Y;
  for (let lv = 0; lv <= maxLevel; lv++) {
    const layer = layers[lv];
    const rowW = layerWidths[lv];
    let curX = Math.round((totalW - rowW) / 2);
    let maxH = 38;
    for (const n of layer) {
      n.x = curX;
      n.y = curY;
      curX += n.w + NODE_GAP_X;
      if (n.h > maxH) maxH = n.h;
    }
    curY += maxH + LEVEL_GAP_Y;
  }
  const totalH = Math.max(220, curY - LEVEL_GAP_Y + PAD_Y);

  // 4. 计算每条边的正交折线与选项胶囊位置
  const pairSeen = new Map<string, number>();
  for (const e of edges) {
    const from = nodeMap.get(e.fromId)!;
    const to = nodeMap.get(e.toId)!;
    const siblings = outEdges.get(from.id) || [];
    const sibIdx = siblings.indexOf(e);
    const sibOffset = siblings.length > 1 ? (sibIdx - (siblings.length - 1) / 2) * 14 : 0;

    const pairKey = `${e.fromId}->${e.toId}`;
    const dupIdx = pairSeen.get(pairKey) || 0;
    pairSeen.set(pairKey, dupIdx + 1);
    const dupOffset = dupIdx * 24;

    const startX = Math.round(from.x + from.w / 2 + Math.max(-24, Math.min(24, sibOffset)));
    const startY = from.y + from.h;
    const endX = Math.round(to.x + to.w / 2 + dupOffset);
    const endY = to.y;

    const pillH = e.pillH;
    const pillY = Math.round(endY - pillH - 18);
    const busY = Math.round(
      from.level + 1 === to.level
        ? startY + Math.min(20, Math.max(10, (pillY - startY) * 0.5))
        : startY + 14 + (sibIdx % 3) * 6,
    );

    if (Math.abs(startX - endX) <= 2 && endY > startY) {
      e.points = [
        { x: startX, y: startY },
        { x: startX, y: endY },
      ];
      e.pillX = Math.round(startX - e.pillW / 2);
      e.pillY = Math.round(startY + (endY - startY - pillH) / 2);
    } else if (endY > startY) {
      e.points = [
        { x: startX, y: startY },
        { x: startX, y: busY },
        { x: endX, y: busY },
        { x: endX, y: endY },
      ];
      e.pillX = Math.round(endX - e.pillW / 2);
      e.pillY = Math.max(busY + 4, pillY);
    } else {
      // 罕见回边（目标在上方或同层）
      const sideX = Math.max(from.x + from.w, to.x + to.w) + 24;
      e.points = [
        { x: startX, y: startY },
        { x: startX, y: startY + 14 },
        { x: sideX, y: startY + 14 },
        { x: sideX, y: endY - 14 },
        { x: endX, y: endY - 14 },
        { x: endX, y: endY },
      ];
      e.pillX = Math.round(sideX - e.pillW / 2);
      e.pillY = Math.round((startY + endY - pillH) / 2);
    }
  }

  const edgeMap = new Map<string, FlowEdge>();
  for (const e of edges) edgeMap.set(e.id, e);

  return { nodes, edges, nodeMap, edgeMap, width: totalW, height: totalH };
}
