import type { Game } from 'lunabox';
import type {
  NmCharacter,
  NmCreditName,
  NmImage,
  NmLocalized,
  NmWork,
  NmWorkBasic,
} from './types';

export const SITE_BASE = 'https://www.kungal.com';

// ---------- 文本与 id ----------

export function normalizeText(s: unknown): string {
  return String(s || '')
    .toLowerCase()
    .replace(/[\s　\-_~～·•・:：!！?？.,，。'"`「」『』【】()（）\[\]]+/g, '');
}

/** 接受纯数字 id 或 www.kungal.com 的游戏页链接（与宿主的 NormalizeKungalID 一致） */
export function normalizeWorkId(input: unknown): string {
  const raw = String(input ?? '').trim();
  if (!raw) return '';
  const url = raw.match(/kungal\.com\/(?:[a-z-]+\/)?galgame\/(\d+)/i);
  const candidate = url ? url[1] : raw;
  return /^\d+$/.test(candidate) && candidate !== '0' ? candidate.replace(/^0+/, '') : '';
}

/** 把游戏已有的元数据来源转换成 NextMoe 的 refs（source:external_id） */
export function collectExternalRefs(game: Game | undefined): string[] {
  if (!game) return [];
  const pairs: Array<[string, string]> = [];
  if (game.source_type && game.source_id) pairs.push([game.source_type, game.source_id]);
  for (const s of game.metadata_sources || []) {
    if (s?.source_type && s?.source_id) pairs.push([s.source_type, s.source_id]);
  }
  const out: string[] = [];
  for (const [type, rawId] of pairs) {
    const ref = toRef(String(type).toLowerCase(), String(rawId).trim());
    if (ref && !out.includes(ref)) out.push(ref);
  }
  return out;
}

function toRef(source: string, id: string): string {
  switch (source) {
    case 'vndb': {
      const m = id.match(/v?(\d+)/i);
      return m ? `vndb:v${m[1]}` : '';
    }
    case 'bangumi': {
      const m = id.match(/(?:subject\/)?(\d+)/);
      return m ? `bangumi:${m[1]}` : '';
    }
    case 'steam': {
      const m = id.match(/(?:app\/)?(\d+)/);
      return m ? `steam:${m[1]}` : '';
    }
    case 'dlsite': {
      const m = id.match(/([RVB]J\d+)/i);
      return m ? `dlsite:${m[1].toUpperCase()}` : '';
    }
    case 'erogamescape': {
      const m = id.match(/(\d+)/);
      return m ? `erogamescape:${m[1]}` : '';
    }
    default:
      return '';
  }
}

/** 游戏自己的鲲 Galgame 来源（默认来源或附加来源） */
export function directWorkId(game: Game | undefined): string {
  if (!game) return '';
  if (String(game.source_type || '').toLowerCase() === 'kungal') {
    const id = normalizeWorkId(game.source_id);
    if (id) return id;
  }
  for (const s of game.metadata_sources || []) {
    if (String(s?.source_type || '').toLowerCase() === 'kungal') {
      const id = normalizeWorkId(s.source_id);
      if (id) return id;
    }
  }
  return '';
}

/** 用于检测游戏元数据来源变化的稳定签名 */
export function sourceSignature(game: Game | undefined): string {
  if (!game) return '';
  const direct = directWorkId(game);
  const refs = collectExternalRefs(game).slice().sort().join(',');
  return `${direct}|${refs}`;
}

const WALKTHROUGH_SOURCE_LABEL: Record<string, string> = {
  seiya: '誠也の部屋',
  sagaoz_foolmaker: 'sagaoz',
};

export function walkthroughSourceLabel(source: string | undefined, sourceUrl?: string | null): string {
  const key = String(source || '').trim();
  if (key && WALKTHROUGH_SOURCE_LABEL[key]) return WALKTHROUGH_SOURCE_LABEL[key];
  if (sourceUrl) {
    try {
      return new URL(sourceUrl).hostname.replace(/^www\./, '');
    } catch {
      // ignore invalid URL
    }
  }
  return key || '原攻略页';
}

/** 作品在鲲 Galgame 上的页面；只有被 kungal 认领的作品才有 */
export function workPageUrl(work: NmWorkBasic | null | undefined): string {
  if (!work) return '';
  if (work.claim && work.claim.site === 'kungal' && work.claim.site_work_id) {
    return `${SITE_BASE}/galgame/${work.claim.site_work_id}`;
  }
  return '';
}

// ---------- 多语言 ----------

/** 按应用语言排出 NextMoe localized{} 的取值顺序 */
export function langOrder(appLang: string): string[] {
  const l = String(appLang || 'zh-CN').toLowerCase();
  if (l.startsWith('ja')) return ['ja', 'zh-Hans', 'zh-Hant', 'en'];
  if (l.startsWith('en')) return ['en', 'ja', 'zh-Hans', 'zh-Hant'];
  if (l === 'zh-tw' || l === 'zh-hk' || l.includes('hant')) return ['zh-Hant', 'zh-Hans', 'ja', 'en'];
  return ['zh-Hans', 'zh-Hant', 'ja', 'en'];
}

/** 先取人工译名，没有再取机翻 */
export function pickLocalized(localized: NmLocalized | undefined, order: string[]): string {
  if (!localized) return '';
  for (const allowMachine of [false, true]) {
    for (const lang of order) {
      const v = localized[lang];
      if (v?.value && (allowMachine || !v.is_machine)) return v.value;
    }
  }
  return '';
}

export function nameOf(
  entity: { display_name: string; localized?: NmLocalized } | null | undefined,
  order: string[],
): string {
  if (!entity) return '';
  return pickLocalized(entity.localized, order) || entity.display_name || '';
}

export function workTitles(
  work: NmWork | null,
  game: Game | undefined,
  order: string[],
): { title: string; subtitle: string; aliases: string[] } {
  if (!work) return { title: String(game?.name || ''), subtitle: '', aliases: [] };
  const title = nameOf(work, order);
  const original = work.display_name || '';
  const subtitle = original && original !== title ? original : '';
  const seen = new Set([normalizeText(title), normalizeText(subtitle)]);
  const aliases: string[] = [];
  for (const t of work.titles || []) {
    const key = normalizeText(t.title);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    aliases.push(t.title);
  }
  return { title, subtitle, aliases };
}

export const INTRO_LANG_LABEL: Record<string, string> = {
  'zh-Hans': '简体中文',
  'zh-Hant': '繁體中文',
  ja: '日本語',
  en: 'English',
};

// ---------- 日期、时长、数字 ----------

export function formatDate(raw: string | null | undefined, precision?: string | null): string {
  const d = String(raw || '').slice(0, 10);
  if (!d) return '';
  const [y, m, day] = d.split('-');
  if (precision === 'year' || !m) return `${y} 年`;
  if (precision === 'month' || !day) return `${y} 年 ${Number(m)} 月`;
  return `${y}-${m}-${day}`;
}

export function formatMinutes(minutes: number | null | undefined): string {
  const total = Math.round(Number(minutes || 0));
  if (total <= 0) return '';
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m} 分钟`;
  return m === 0 ? `${h} 小时` : `${h} 小时 ${m} 分`;
}

export function formatCount(n: number | null | undefined): string {
  const v = Number(n || 0);
  if (v >= 10000) return `${(v / 10000).toFixed(v >= 100000 ? 0 : 1)} 万`;
  return String(v);
}

// ---------- 评分与来源 ----------

export const SOURCE_LABEL: Record<string, string> = {
  nextmoe: '鲲 Galgame',
  vndb: 'VNDB',
  bangumi: 'Bangumi',
  erogamescape: '批评空间',
  howlongtobeat: 'HowLongToBeat',
  steam: 'Steam',
  dlsite: 'DLsite',
  getchu: 'Getchu',
  dmm: 'DMM',
  official_site: '官方网站',
  wikidata: 'Wikidata',
};

const RATING_ORDER = ['nextmoe', 'vndb', 'bangumi', 'erogamescape', 'howlongtobeat'];

/** 各源的原生刻度：批评空间与 HLTB 是百分制，其余十分制 */
export function ratingScale(source: string): number {
  return source === 'erogamescape' || source === 'howlongtobeat' ? 100 : 10;
}

export function sortBySource<T extends { source: string }>(list: T[] | undefined): T[] {
  const rank = (s: string) => {
    const i = RATING_ORDER.indexOf(s);
    return i < 0 ? RATING_ORDER.length : i;
  };
  return (list || []).slice().sort((a, b) => rank(a.source) - rank(b.source));
}

export function formatScore(score: number, scale: number): string {
  return scale === 100 ? String(Math.round(score)) : score.toFixed(score >= 10 ? 0 : 2).replace(/0$/, '');
}

export function linkLabel(source: string, url: string): string {
  if (SOURCE_LABEL[source]) return SOURCE_LABEL[source];
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return source || '链接';
  }
}

// ---------- 平台、语言、公司、角色 ----------

const PLATFORM_LABEL: Record<string, string> = {
  win: 'Windows',
  mac: 'macOS',
  lin: 'Linux',
  and: 'Android',
  ios: 'iOS',
  web: '网页',
  swi: 'Switch',
  ps3: 'PS3',
  ps4: 'PS4',
  ps5: 'PS5',
  psv: 'PS Vita',
  psp: 'PSP',
  xb1: 'Xbox One',
  xxs: 'Xbox Series',
  n3d: '3DS',
  dvd: 'DVD',
  bdp: '蓝光',
  mob: '手机',
  oth: '其他',
};

const LANGUAGE_LABEL: Record<string, string> = {
  ja: '日文',
  'zh-Hans': '简体中文',
  'zh-Hant': '繁体中文',
  zh: '中文',
  en: '英文',
  ko: '韩文',
  ru: '俄文',
  es: '西班牙文',
  de: '德文',
  fr: '法文',
  it: '意大利文',
  vi: '越南文',
  id: '印尼文',
  th: '泰文',
  'pt-br': '葡萄牙文（巴西）',
  'pt-pt': '葡萄牙文',
  pl: '波兰文',
  uk: '乌克兰文',
};

export function platformLabel(code: string): string {
  return PLATFORM_LABEL[code] || code;
}

export function languageLabel(code: string): string {
  return LANGUAGE_LABEL[code] || code;
}

/** 所有发行的平台与语言并集，语言按中文 → 原语言 → 其他排序 */
export function releaseFacets(work: NmWork | null): { platforms: string[]; languages: string[] } {
  const platforms: string[] = [];
  const languages: string[] = [];
  for (const r of work?.releases || []) {
    for (const p of r.platforms || []) if (p && !platforms.includes(p)) platforms.push(p);
    for (const l of r.languages || []) if (l && !languages.includes(l)) languages.push(l);
  }
  const first = ['zh-Hans', 'zh-Hant', work?.olang || 'ja'];
  languages.sort((a, b) => {
    const ia = first.indexOf(a);
    const ib = first.indexOf(b);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });
  const pOrder = Object.keys(PLATFORM_LABEL);
  platforms.sort((a, b) => {
    const ia = pOrder.indexOf(a);
    const ib = pOrder.indexOf(b);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });
  return { platforms, languages };
}

const COMPANY_ROLE_LABEL: Record<string, string> = {
  developer: '开发',
  publisher: '发行',
  circle: '社团',
};

export function companyRoleLabel(role: string | undefined): string {
  return COMPANY_ROLE_LABEL[String(role || '')] || String(role || '');
}

const ROSTER_LABEL: Record<string, string> = {
  main: '主角',
  primary: '主要角色',
  secondary: '配角',
  side: '配角',
  appears: '登场',
};

export function rosterLabel(role: string | undefined): string {
  return ROSTER_LABEL[String(role || '')] || '角色';
}

export function rosterRank(role: string | undefined): number {
  const order = ['main', 'primary', 'secondary', 'side', 'appears'];
  const i = order.indexOf(String(role || ''));
  return i < 0 ? order.length : i;
}

export function voicesOf(c: NmCharacter, order: string[]): string {
  return (c.voices || []).map((v: NmCreditName) => nameOf(v, order)).filter(Boolean).join('、');
}

// ---------- 成人内容 ----------

/**
 * 图片是否需要在用户开启 NSFW 模糊时模糊：explicit 一律模糊，suggestive 取决于插件设置。
 * 宿主自己的封面有独立的模糊逻辑，这里只管插件画出来的截图、角色图和关联封面。
 */
export function isSensitive(img: NmImage | null | undefined, blurSuggestive: boolean): boolean {
  const s = String(img?.sexual || '');
  return s === 'explicit' || (blurSuggestive && s === 'suggestive');
}
