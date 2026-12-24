// DeepSeek Harness 风格的设计令牌、格式化工具与工具摘要辅助函数。
import type { ColorValue } from 'lunabox';
import type { UIBlock, UIToolCall } from './chat';
import { STATUS_LABELS, clip } from './tools';

/**
 * 源自 deepseek-harness (packages/client/ui-theme/src/styles/design-platform.css) 的蓝灰中性色与品牌蓝令牌，
 * 同时适配 LunaBox 明暗主题。
 */
export const DS = {
  // 文字层级
  inkPrimary: { light: '#0f1115', dark: '#f9fafb' } as ColorValue,
  inkSecondary: { light: '#61666b', dark: '#cfd3d6' } as ColorValue,
  inkTertiary: { light: '#81858c', dark: '#adb2b8' } as ColorValue,
  inkCaption: { light: '#979da6', dark: '#81858c' } as ColorValue,
  inkDimmed: { light: '#c4c9d0', dark: '#5e626a' } as ColorValue,

  // 表面色
  userBubbleBg: { light: '#edf3fe', dark: '#2c2c2e' } as ColorValue,
  composerBg: { light: '#ffffff', dark: '#232324' } as ColorValue,
  detailCardBg: { light: '#f5f6f7', dark: '#1b1b1c' } as ColorValue,
  detailHeaderBg: { light: '#eef1f6', dark: '#232324' } as ColorValue,
  pillBg: { light: '#eef1f6', dark: '#353638' } as ColorValue,
  pillHoverBg: { light: '#e3e8f0', dark: '#43454a' } as ColorValue,
  loadEarlierBg: { light: '#eef1f6', dark: '#2c2c2e' } as ColorValue,
  sidebarActionBg: { light: '#eef1f6', dark: '#353638' } as ColorValue,
  sidebarActionHover: { light: '#e3e8f0', dark: '#43454a' } as ColorValue,
  hoverBg: { light: '#2631480f', dark: '#ffffff14' } as ColorValue,
  rowHoverBg: { light: '#2631480a', dark: '#ffffff0d' } as ColorValue,
  activeBg: { light: '#2631481a', dark: '#ffffff1c' } as ColorValue,

  // 边框与分隔线（l1 / l2）
  borderSubtle: { light: '#0000000d', dark: '#ffffff10' } as ColorValue,
  borderHairline: { light: '#0000001a', dark: '#ffffff1f' } as ColorValue,
  borderMedium: { light: '#00000024', dark: '#ffffff29' } as ColorValue,

  // DeepSeek 品牌蓝与语义状态色
  accent: { light: '#4176e6', dark: '#5686fe' } as ColorValue,
  accentHover: { light: '#3367d6', dark: '#6c96ff' } as ColorValue,
  accentSoft: { light: '#edf3fe', dark: '#283142' } as ColorValue,
  accentText: { light: '#4176e6', dark: '#7aaaff' } as ColorValue,
  error: { light: '#ec1313', dark: '#f25a5a' } as ColorValue,
  errorSoft: { light: '#ec131314', dark: '#f25a5a1f' } as ColorValue,
  success: { light: '#22c55e', dark: '#4ed17e' } as ColorValue,
  warning: { light: '#dd8629', dark: '#f7ad31' } as ColorValue,
};

/** DeepSeek Harness 风格耗时格式：1m 20s / 14s / <1s */
export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '<1s';
  const sec = Math.floor(ms / 1000);
  if (sec < 1) return `${Math.max(1, Math.round(ms))}ms`;
  if (sec < 60) return `${sec}s`;
  const min = Math.floor(sec / 60);
  const rem = sec % 60;
  if (min < 60) return rem > 0 ? `${min}m ${rem}s` : `${min}m`;
  const hr = Math.floor(min / 60);
  const remMin = min % 60;
  return remMin > 0 ? `${hr}h ${remMin}m` : `${hr}h`;
}

/** 紧凑相对时间：刚刚 / 5m / 2h / 3d / 1mo */
export function formatRelativeTime(ts: number, justNow = '刚刚'): string {
  const diff = Math.max(0, Date.now() - ts);
  const min = Math.floor(diff / 60000);
  if (min < 1) return justNow;
  if (min < 60) return `${min}m`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h`;
  const day = Math.floor(hr / 24);
  if (day < 30) return `${day}d`;
  const mo = Math.floor(day / 30);
  if (mo < 12) return `${mo}mo`;
  return `${Math.floor(mo / 12)}y`;
}

/** 紧凑 token 数量：4.9M / 12.4K / 850 */
export function formatTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(Math.round(n));
}

export function safeParseJson(raw: string | undefined): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw);
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** 提取单行思考预览（参考 DeepSeek Harness ReasoningRow：去除 **，流式取最新完整段落首行，完成后取首行） */
export function thinkingSummary(raw: string, streaming: boolean): string {
  const text = raw.trim();
  if (!text) return '';
  let line = '';
  if (streaming) {
    const paragraphs = text.split(/\r?\n(?:[\t ]*\r?\n)+/);
    for (let i = paragraphs.length - 1; i >= 0; i--) {
      const candidate = paragraphs[i].split('\n')[0].trim();
      if (candidate) {
        line = candidate;
        break;
      }
    }
  } else {
    line = text.split('\n').find((l) => l.trim()) || text;
  }
  return clip(line.replace(/\*\*/g, '').replace(/^#+\s*/, '').trim(), 120);
}

interface ToolVisualMeta {
  title: string;
  icon: string;
  category: string;
  categoryDone: string;
}

const TOOL_META: Record<string, ToolVisualMeta> = {
  run_command: { title: '命令', icon: 'console-line', category: 'command', categoryDone: '执行了命令' },
  web_fetch: { title: '网页', icon: 'file-document-outline', category: 'web', categoryDone: '访问了网页' },
  search_games: { title: '搜索游戏', icon: 'magnify', category: 'read', categoryDone: '查询了游戏库' },
  get_game: { title: '游戏详情', icon: 'gamepad-variant-outline', category: 'read', categoryDone: '查询了游戏库' },
  list_categories: { title: '收藏夹', icon: 'folder-multiple', category: 'read', categoryDone: '查询了游戏库' },
  update_game: { title: '修改游戏', icon: 'pencil-outline', category: 'write', categoryDone: '修改了游戏库' },
  create_game: { title: '添加游戏', icon: 'plus-circle-outline', category: 'write', categoryDone: '修改了游戏库' },
  delete_games: { title: '删除游戏', icon: 'delete-outline', category: 'write', categoryDone: '修改了游戏库' },
  set_game_tags: { title: '设置标签', icon: 'tag-edit-outline', category: 'write', categoryDone: '修改了游戏库' },
  organize_category: { title: '整理收藏夹', icon: 'folder-plus-outline', category: 'write', categoryDone: '修改了游戏库' },
  search_metadata: { title: '搜索元数据', icon: 'database-search', category: 'meta', categoryDone: '查询了元数据' },
  update_game_metadata: { title: '更新元数据', icon: 'database-sync-outline', category: 'write', categoryDone: '更新了元数据' },
  add_game_from_metadata: { title: '元数据入库', icon: 'database-plus-outline', category: 'meta', categoryDone: '查询了元数据' },
};

export function toolMeta(call: UIToolCall): ToolVisualMeta {
  const hit = TOOL_META[call.name];
  if (hit) return hit;
  return {
    title: call.label || call.name || '工具',
    icon: call.icon || 'toolbox-outline',
    category: 'other',
    categoryDone: '调用了工具',
  };
}

/** 为每个工具生成一行语义摘要（复刻 DeepSeek Harness ToolRow 的单行摘要体验） */
export function toolSummary(call: UIToolCall): string {
  const args = safeParseJson(call.args);
  if (!args) return call.status === 'streaming' ? '正在生成参数…' : '';
  const str = (k: string) => (typeof args[k] === 'string' ? (args[k] as string).trim() : '');

  switch (call.name) {
    case 'run_command': {
      const reason = str('reason');
      const cmd = str('command');
      return clip((reason || cmd).split('\n')[0], 96);
    }
    case 'web_fetch':
      return clip(str('url'), 110);
    case 'search_games': {
      const parts: string[] = [];
      if (str('query')) parts.push(str('query'));
      if (str('source')) parts.push(args.exclude_source ? `排除:${str('source')}` : `来源:${str('source')}`);
      if (str('status')) parts.push(STATUS_LABELS[str('status')] || str('status'));
      if (str('tag')) parts.push(`#${str('tag')}`);
      return parts.length ? clip(parts.join(' · '), 80) : '列出最近游玩的游戏';
    }
    case 'get_game':
      return clip(str('id'), 60);
    case 'update_game': {
      const patch = args.patch && typeof args.patch === 'object' ? Object.keys(args.patch as Record<string, unknown>) : [];
      const id = str('id');
      return clip(patch.length ? `${id} (${patch.join(', ')})` : id, 80);
    }
    case 'create_game':
      return clip(str('name') || str('company'), 80);
    case 'delete_games': {
      const ids = Array.isArray(args.ids) ? args.ids : [];
      return ids.length ? `${ids.length} 个游戏` : '';
    }
    case 'set_game_tags': {
      const tags = Array.isArray(args.tags) ? (args.tags as unknown[]).map(String) : [];
      return clip(tags.length ? tags.join('、') : '清空标签', 80);
    }
    case 'list_categories':
      return '列出所有收藏夹';
    case 'organize_category': {
      const action = str('action');
      if (action === 'create') return `新建「${str('name')}」`;
      const count = Array.isArray(args.game_ids) ? args.game_ids.length : 0;
      const verb = action === 'remove' ? '移出' : '加入';
      return `${verb} ${count} 个游戏`;
    }
    case 'search_metadata': {
      const name = str('name');
      const src = str('source');
      return clip(src ? `${name} · ${src}` : name, 80);
    }
    case 'update_game_metadata': {
      const src = str('source');
      const sid = str('source_id');
      const id = str('id');
      const target = src && sid ? `${src}:${sid}` : src;
      return clip(target ? `${id} → ${target}` : id, 80);
    }
    case 'add_game_from_metadata': {
      const src = str('source');
      const sid = str('source_id');
      return src && sid ? `${src}:${sid}` : src || sid;
    }
  }

  for (const key of ['reason', 'query', 'name', 'url', 'command', 'id', 'action']) {
    if (str(key)) return clip(str(key).split('\n')[0], 80);
  }
  if (Array.isArray(args.ids)) return `${args.ids.length} 项`;
  return '';
}

/** 提取工具错误胶囊徽标文案（如 "exit code 1" / "已拒绝" / "失败"） */
export function toolErrorBadge(call: UIToolCall): string | null {
  if (typeof call.exitCode === 'number' && call.exitCode !== 0) {
    return `exit code ${call.exitCode}`;
  }
  if (call.status === 'error') {
    if (call.result?.includes('拒绝')) return '已拒绝';
    if (call.result?.includes('中止')) return '已中止';
    return '失败';
  }
  return null;
}

/**
 * 组合过程分组标题（参考 DeepSeek Harness step-process.ts 的 processTitle：
 * 按出现顺序提取最多 3 类操作汇总成自然语句，例如 "执行了命令、查询了游戏库、访问了网页"）。
 */
export function processGroupTitle(blocks: UIBlock[], running: boolean): string {
  const seen = new Set<string>();
  const labels: string[] = [];
  let toolCount = 0;
  let hasThinking = false;
  for (const b of blocks) {
    if (b.kind === 'tool') {
      if (b.call.status === 'waiting') return '待确认的操作';
      toolCount++;
      const m = toolMeta(b.call);
      if (!seen.has(m.category)) {
        seen.add(m.category);
        labels.push(b.call.status === 'done' ? m.categoryDone : m.title);
      }
    } else if (b.kind === 'thinking' && b.text.trim()) {
      hasThinking = true;
    }
  }
  if (labels.length === 0) {
    if (running) return '正在思考…';
    return hasThinking ? '思考过程' : '执行步骤';
  }
  const head = labels.slice(0, 3).join('、');
  const suffix = labels.length > 3 ? '等操作' : '';
  if (running) return `${head}${suffix}…`;
  return toolCount > 1 ? `${head}${suffix}（${toolCount} 步）` : `${head}${suffix}`;
}
