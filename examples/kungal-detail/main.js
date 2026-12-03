// lunabox-plugins/examples/kungal-detail/src/format.ts
var SITE_BASE = "https://www.kungal.com";
function normalizeText(s) {
  return String(s || "").toLowerCase().replace(/[\s　\-_~～·•・:：!！?？.,，。'"`「」『』【】()（）\[\]]+/g, "");
}
function normalizeWorkId(input) {
  const raw = String(input ?? "").trim();
  if (!raw) return "";
  const url = raw.match(/kungal\.com\/(?:[a-z-]+\/)?galgame\/(\d+)/i);
  const candidate = url ? url[1] : raw;
  return /^\d+$/.test(candidate) && candidate !== "0" ? candidate.replace(/^0+/, "") : "";
}
function collectExternalRefs(game) {
  if (!game) return [];
  const pairs = [];
  if (game.source_type && game.source_id) pairs.push([game.source_type, game.source_id]);
  for (const s of game.metadata_sources || []) {
    if (s?.source_type && s?.source_id) pairs.push([s.source_type, s.source_id]);
  }
  const out = [];
  for (const [type, rawId] of pairs) {
    const ref = toRef(String(type).toLowerCase(), String(rawId).trim());
    if (ref && !out.includes(ref)) out.push(ref);
  }
  return out;
}
function toRef(source, id) {
  switch (source) {
    case "vndb": {
      const m = id.match(/v?(\d+)/i);
      return m ? `vndb:v${m[1]}` : "";
    }
    case "bangumi": {
      const m = id.match(/(?:subject\/)?(\d+)/);
      return m ? `bangumi:${m[1]}` : "";
    }
    case "steam": {
      const m = id.match(/(?:app\/)?(\d+)/);
      return m ? `steam:${m[1]}` : "";
    }
    case "dlsite": {
      const m = id.match(/([RVB]J\d+)/i);
      return m ? `dlsite:${m[1].toUpperCase()}` : "";
    }
    case "erogamescape": {
      const m = id.match(/(\d+)/);
      return m ? `erogamescape:${m[1]}` : "";
    }
    default:
      return "";
  }
}
function directWorkId(game) {
  if (!game) return "";
  if (String(game.source_type || "").toLowerCase() === "kungal") {
    const id = normalizeWorkId(game.source_id);
    if (id) return id;
  }
  for (const s of game.metadata_sources || []) {
    if (String(s?.source_type || "").toLowerCase() === "kungal") {
      const id = normalizeWorkId(s.source_id);
      if (id) return id;
    }
  }
  return "";
}
function sourceSignature(game) {
  if (!game) return "";
  const direct = directWorkId(game);
  const refs = collectExternalRefs(game).slice().sort().join(",");
  return `${direct}|${refs}`;
}
var WALKTHROUGH_SOURCE_LABEL = {
  seiya: "\u8AA0\u4E5F\u306E\u90E8\u5C4B",
  sagaoz_foolmaker: "sagaoz"
};
function walkthroughSourceLabel(source, sourceUrl) {
  const key = String(source || "").trim();
  if (key && WALKTHROUGH_SOURCE_LABEL[key]) return WALKTHROUGH_SOURCE_LABEL[key];
  if (sourceUrl) {
    try {
      return new URL(sourceUrl).hostname.replace(/^www\./, "");
    } catch {
    }
  }
  return key || "\u539F\u653B\u7565\u9875";
}
function workPageUrl(work) {
  if (!work) return "";
  if (work.claim && work.claim.site === "kungal" && work.claim.site_work_id) {
    return `${SITE_BASE}/galgame/${work.claim.site_work_id}`;
  }
  return "";
}
function langOrder(appLang) {
  const l = String(appLang || "zh-CN").toLowerCase();
  if (l.startsWith("ja")) return ["ja", "zh-Hans", "zh-Hant", "en"];
  if (l.startsWith("en")) return ["en", "ja", "zh-Hans", "zh-Hant"];
  if (l === "zh-tw" || l === "zh-hk" || l.includes("hant")) return ["zh-Hant", "zh-Hans", "ja", "en"];
  return ["zh-Hans", "zh-Hant", "ja", "en"];
}
function pickLocalized(localized, order) {
  if (!localized) return "";
  for (const allowMachine of [false, true]) {
    for (const lang of order) {
      const v = localized[lang];
      if (v?.value && (allowMachine || !v.is_machine)) return v.value;
    }
  }
  return "";
}
function nameOf(entity, order) {
  if (!entity) return "";
  return pickLocalized(entity.localized, order) || entity.display_name || "";
}
function workTitles(work, game, order) {
  if (!work) return { title: String(game?.name || ""), subtitle: "", aliases: [] };
  const title = nameOf(work, order);
  const original = work.display_name || "";
  const subtitle = original && original !== title ? original : "";
  const seen = /* @__PURE__ */ new Set([normalizeText(title), normalizeText(subtitle)]);
  const aliases = [];
  for (const t of work.titles || []) {
    const key = normalizeText(t.title);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    aliases.push(t.title);
  }
  return { title, subtitle, aliases };
}
var INTRO_LANG_LABEL = {
  "zh-Hans": "\u7B80\u4F53\u4E2D\u6587",
  "zh-Hant": "\u7E41\u9AD4\u4E2D\u6587",
  ja: "\u65E5\u672C\u8A9E",
  en: "English"
};
function formatDate(raw, precision) {
  const d = String(raw || "").slice(0, 10);
  if (!d) return "";
  const [y, m, day] = d.split("-");
  if (precision === "year" || !m) return `${y} \u5E74`;
  if (precision === "month" || !day) return `${y} \u5E74 ${Number(m)} \u6708`;
  return `${y}-${m}-${day}`;
}
function formatMinutes(minutes) {
  const total = Math.round(Number(minutes || 0));
  if (total <= 0) return "";
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m} \u5206\u949F`;
  return m === 0 ? `${h} \u5C0F\u65F6` : `${h} \u5C0F\u65F6 ${m} \u5206`;
}
function formatCount(n) {
  const v = Number(n || 0);
  if (v >= 1e4) return `${(v / 1e4).toFixed(v >= 1e5 ? 0 : 1)} \u4E07`;
  return String(v);
}
var SOURCE_LABEL = {
  nextmoe: "\u9CB2 Galgame",
  vndb: "VNDB",
  bangumi: "Bangumi",
  erogamescape: "\u6279\u8BC4\u7A7A\u95F4",
  howlongtobeat: "HowLongToBeat",
  steam: "Steam",
  dlsite: "DLsite",
  getchu: "Getchu",
  dmm: "DMM",
  official_site: "\u5B98\u65B9\u7F51\u7AD9",
  wikidata: "Wikidata"
};
var RATING_ORDER = ["nextmoe", "vndb", "bangumi", "erogamescape", "howlongtobeat"];
function ratingScale(source) {
  return source === "erogamescape" || source === "howlongtobeat" ? 100 : 10;
}
function sortBySource(list) {
  const rank = (s) => {
    const i = RATING_ORDER.indexOf(s);
    return i < 0 ? RATING_ORDER.length : i;
  };
  return (list || []).slice().sort((a, b) => rank(a.source) - rank(b.source));
}
function formatScore(score, scale) {
  return scale === 100 ? String(Math.round(score)) : score.toFixed(score >= 10 ? 0 : 2).replace(/0$/, "");
}
function linkLabel(source, url) {
  if (SOURCE_LABEL[source]) return SOURCE_LABEL[source];
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return source || "\u94FE\u63A5";
  }
}
var PLATFORM_LABEL = {
  win: "Windows",
  mac: "macOS",
  lin: "Linux",
  and: "Android",
  ios: "iOS",
  web: "\u7F51\u9875",
  swi: "Switch",
  ps3: "PS3",
  ps4: "PS4",
  ps5: "PS5",
  psv: "PS Vita",
  psp: "PSP",
  xb1: "Xbox One",
  xxs: "Xbox Series",
  n3d: "3DS",
  dvd: "DVD",
  bdp: "\u84DD\u5149",
  mob: "\u624B\u673A",
  oth: "\u5176\u4ED6"
};
var LANGUAGE_LABEL = {
  ja: "\u65E5\u6587",
  "zh-Hans": "\u7B80\u4F53\u4E2D\u6587",
  "zh-Hant": "\u7E41\u4F53\u4E2D\u6587",
  zh: "\u4E2D\u6587",
  en: "\u82F1\u6587",
  ko: "\u97E9\u6587",
  ru: "\u4FC4\u6587",
  es: "\u897F\u73ED\u7259\u6587",
  de: "\u5FB7\u6587",
  fr: "\u6CD5\u6587",
  it: "\u610F\u5927\u5229\u6587",
  vi: "\u8D8A\u5357\u6587",
  id: "\u5370\u5C3C\u6587",
  th: "\u6CF0\u6587",
  "pt-br": "\u8461\u8404\u7259\u6587\uFF08\u5DF4\u897F\uFF09",
  "pt-pt": "\u8461\u8404\u7259\u6587",
  pl: "\u6CE2\u5170\u6587",
  uk: "\u4E4C\u514B\u5170\u6587"
};
function platformLabel(code) {
  return PLATFORM_LABEL[code] || code;
}
function languageLabel(code) {
  return LANGUAGE_LABEL[code] || code;
}
function releaseFacets(work) {
  const platforms = [];
  const languages = [];
  for (const r of work?.releases || []) {
    for (const p of r.platforms || []) if (p && !platforms.includes(p)) platforms.push(p);
    for (const l of r.languages || []) if (l && !languages.includes(l)) languages.push(l);
  }
  const first = ["zh-Hans", "zh-Hant", work?.olang || "ja"];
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
var COMPANY_ROLE_LABEL = {
  developer: "\u5F00\u53D1",
  publisher: "\u53D1\u884C",
  circle: "\u793E\u56E2"
};
function companyRoleLabel(role) {
  return COMPANY_ROLE_LABEL[String(role || "")] || String(role || "");
}
var ROSTER_LABEL = {
  main: "\u4E3B\u89D2",
  primary: "\u4E3B\u8981\u89D2\u8272",
  secondary: "\u914D\u89D2",
  side: "\u914D\u89D2",
  appears: "\u767B\u573A"
};
function rosterLabel(role) {
  return ROSTER_LABEL[String(role || "")] || "\u89D2\u8272";
}
function rosterRank(role) {
  const order = ["main", "primary", "secondary", "side", "appears"];
  const i = order.indexOf(String(role || ""));
  return i < 0 ? order.length : i;
}
function voicesOf(c, order) {
  return (c.voices || []).map((v) => nameOf(v, order)).filter(Boolean).join("\u3001");
}
function isSensitive(img, blurSuggestive) {
  const s = String(img?.sexual || "");
  return s === "explicit" || blurSuggestive && s === "suggestive";
}

// lunabox-plugins/examples/kungal-detail/src/api.ts
var API_BASE = "https://api.nextmoe.dev/v2";
var DETAIL_INCLUDE = "credits,characters,screenshots,popularity,playtimes";
var NextMoeError = class extends Error {
  constructor(message, status, code, currentId) {
    super(message);
    this.status = status;
    this.code = code;
    this.currentId = currentId;
  }
};
function createNextMoeApi(ctx) {
  async function resolveCredential() {
    const cfg = ctx.config.get() || {};
    const key = String(cfg.apiKey || "").trim();
    if (key) return key;
    try {
      return String(await ctx.metadata.getAuthToken("kungal") || "").trim();
    } catch {
      return "";
    }
  }
  function send(url, credential) {
    const headers = { Accept: "application/json" };
    if (credential) headers.Authorization = `Bearer ${credential}`;
    return fetch(url, { method: "GET", headers });
  }
  let rejectedCredential = "";
  async function request(path, params) {
    const query = new URLSearchParams(params).toString();
    const url = `${API_BASE}${path}${query ? `?${query}` : ""}`;
    let credential = await resolveCredential();
    if (credential && credential === rejectedCredential) credential = "";
    let resp = await send(url, credential);
    if (resp.status === 401 && credential) {
      ctx.logger.warn("NextMoe \u51ED\u636E\u65E0\u6548\u6216\u5DF2\u8FC7\u671F\uFF0C\u6539\u4E3A\u533F\u540D\u8BF7\u6C42");
      rejectedCredential = credential;
      resp = await send(url, "");
    }
    const text = await resp.text();
    let body = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = null;
    }
    if (!resp.ok) {
      const problem = body || {};
      throw new NextMoeError(
        describeError(resp, problem),
        resp.status,
        String(problem.code || ""),
        String(problem.current_id || "")
      );
    }
    if (!body || typeof body !== "object") {
      throw new NextMoeError("\u9CB2 Galgame \u63A5\u53E3\u8FD4\u56DE\u4E86\u65E0\u6CD5\u89E3\u6790\u7684\u6570\u636E", resp.status, "", "");
    }
    return body;
  }
  function describeError(resp, problem) {
    if (resp.status === 429) {
      const retry = resp.headers.get("Retry-After");
      const wait = retry && /^\d+$/.test(retry) ? `\uFF0C\u7EA6 ${retry} \u79D2\u540E\u518D\u8BD5` : "\uFF0C\u8BF7\u7A0D\u540E\u518D\u8BD5";
      return `\u9CB2 Galgame \u63A5\u53E3\u8BF7\u6C42\u8FC7\u4E8E\u9891\u7E41${wait}\u3002\u767B\u5F55\u9CB2 Galgame \u8D26\u53F7\u53EF\u63D0\u9AD8\u989D\u5EA6`;
    }
    const msg = problem.detail || problem.title || `HTTP ${resp.status}`;
    return `\u9CB2 Galgame \u63A5\u53E3\u9519\u8BEF\uFF1A${msg}`;
  }
  async function fetchWork(workId, spoiler) {
    const params = { nsfw: "true", view: "full", include: DETAIL_INCLUDE, spoiler };
    try {
      return await request(`/catalog/works/${encodeURIComponent(workId)}`, params);
    } catch (err) {
      if (err instanceof NextMoeError && err.code === "ENTITY_MERGED" && err.currentId) {
        return request(`/catalog/works/${encodeURIComponent(err.currentId)}`, params);
      }
      if (err instanceof NextMoeError && err.status === 404) {
        throw new NextMoeError(`\u9CB2 Galgame \u4E0A\u6CA1\u6709\u4F5C\u54C1 #${workId}`, 404, err.code, "");
      }
      throw err;
    }
  }
  async function lookupByRefs(refs) {
    if (refs.length === 0) return null;
    const list = await request("/catalog/works", {
      refs: refs.slice(0, 100).join(","),
      nsfw: "true",
      include: "refs",
      fields: "display_name,refs"
    });
    const wanted = new Set(refs.map((r) => r.toLowerCase()));
    let best = null;
    for (const item of list.items || []) {
      const hits = (item.refs || []).filter(
        (r) => wanted.has(`${r.source}:${r.external_id}`.toLowerCase())
      ).length;
      if (!best || hits > best.hits) {
        best = { workId: String(item.id), title: String(item.display_name || ""), hits };
      }
    }
    return best ? { workId: best.workId, title: best.title } : null;
  }
  async function searchWorks(q, limit = 8) {
    const list = await request("/catalog/works", {
      q,
      limit: String(limit),
      nsfw: "true",
      include: "titles",
      fields: "display_name,localized,titles,medium,release_date,release_date_precision,content_rating"
    });
    return list.items || [];
  }
  async function matchGame(game, allowSearch) {
    const byRef = await lookupByRefs(collectExternalRefs(game));
    if (byRef) return byRef;
    if (!allowSearch) return null;
    const names = [game.name, ...game.aliases || []].map((n) => String(n || "").trim()).filter(Boolean);
    const targets = new Set(names.map(normalizeText).filter(Boolean));
    for (const q of names.slice(0, 2)) {
      const hits = await searchWorks(q, 5);
      for (const hit of hits) {
        const candidates = [
          hit.display_name,
          ...Object.values(hit.localized || {}).map((l) => l.value),
          ...(hit.titles || []).map((t) => t.title)
        ];
        if (candidates.some((c) => targets.has(normalizeText(c)))) {
          return { workId: String(hit.id), title: String(hit.display_name || "") };
        }
      }
    }
    return null;
  }
  async function listSeriesWorks(seriesId) {
    const list = await request("/catalog/works", {
      series_id: seriesId,
      nsfw: "true",
      limit: "50",
      fields: "display_name,localized,medium,release_date,release_date_precision,content_rating,cover,claim"
    });
    return list.items || [];
  }
  async function listWalkthroughs(workId) {
    const list = await request("/catalog/walkthroughs", {
      work_id: workId,
      nsfw: "true",
      limit: "20"
    });
    return list.items || [];
  }
  async function fetchWalkthrough(walkthroughId) {
    try {
      return await request(`/catalog/walkthroughs/${encodeURIComponent(walkthroughId)}`, {
        nsfw: "true"
      });
    } catch (err) {
      if (err instanceof NextMoeError && err.status === 404) {
        throw new NextMoeError(`\u9CB2 Galgame \u4E0A\u6CA1\u6709\u653B\u7565 #${walkthroughId}`, 404, err.code, "");
      }
      throw err;
    }
  }
  return { fetchWork, matchGame, searchWorks, listSeriesWorks, listWalkthroughs, fetchWalkthrough };
}

// lunabox-plugins/examples/kungal-detail/src/components/CharactersTab.tsx
import { Column as Column2, Grid, Image, Row as Row2, Text as Text2, useEffect, useState } from "lunabox";

// lunabox-plugins/examples/kungal-detail/src/components/common.tsx
import { Box, Button, Column, Empty, Row, Skeleton, Text } from "lunabox";
import { jsx, jsxs } from "lunabox/jsx-runtime";
function SectionTitle({ k, title, extra }) {
  return /* @__PURE__ */ jsxs(Row, { k, justify: "between", align: "center", width: "full", gap: "sm", children: [
    /* @__PURE__ */ jsx(Text, { text: title, size: "lg", weight: "bold", tone: "strong" }),
    extra || null
  ] });
}
function Chip({
  k,
  text,
  count,
  tone = "neutral",
  onPress
}) {
  const accent = tone === "accent";
  return /* @__PURE__ */ jsxs(
    Row,
    {
      k,
      gap: 4,
      align: "center",
      paddingX: 8,
      paddingY: 3,
      radius: 8,
      background: accent ? "accentSoft" : "chipBg",
      hoverBackground: onPress ? "accentSoft" : void 0,
      label: text,
      onPress,
      children: [
        /* @__PURE__ */ jsx(Text, { text, size: "xs", weight: "medium", color: accent ? "accentSoftText" : "textMuted", wrap: false }),
        count ? /* @__PURE__ */ jsx(Text, { text: count, size: "xs", tone: "faint", wrap: false }) : null
      ]
    }
  );
}
function TextLink({ k, text, onPress }) {
  return /* @__PURE__ */ jsx(Box, { k, alignSelf: "start", label: text, onPress, children: /* @__PURE__ */ jsx(Text, { text, size: "sm", tone: "accent" }) });
}
function Segmented({
  k,
  value,
  items,
  onChange
}) {
  return /* @__PURE__ */ jsx(Row, { k, gap: 2, padding: 3, radius: 12, background: "chipBg", align: "center", children: items.map((it) => {
    const active = it.key === value;
    return /* @__PURE__ */ jsx(
      Box,
      {
        paddingX: 10,
        paddingY: 4,
        radius: 9,
        background: active ? "cardBg" : "transparent",
        shadow: active ? "sm" : void 0,
        label: it.label,
        onPress: () => onChange(it.key),
        children: /* @__PURE__ */ jsx(Text, { text: it.label, size: "xs", weight: active ? "semibold" : "medium", tone: active ? "accent" : "muted" })
      },
      `${k}-${it.key}`
    );
  }) });
}
function StatusView({
  k,
  state,
  store,
  game,
  what
}) {
  if (state.status === "loading" || state.status === "idle") {
    return /* @__PURE__ */ jsxs(Column, { k: `${k}-loading`, gap: "md", width: "full", children: [
      /* @__PURE__ */ jsx(Text, { text: `\u6B63\u5728\u4ECE\u9CB2 Galgame \u52A0\u8F7D${what}\u2026`, size: "sm", tone: "muted" }),
      /* @__PURE__ */ jsx(Skeleton, { lines: 5, height: 16 })
    ] });
  }
  const failed = state.status === "error";
  return /* @__PURE__ */ jsxs(Column, { k: `${k}-empty`, width: "full", align: "center", gap: "sm", children: [
    /* @__PURE__ */ jsx(
      Empty,
      {
        icon: failed ? "cloud-alert-outline" : "link-variant-off",
        title: failed ? `\u83B7\u53D6\u9CB2 Galgame ${what}\u5931\u8D25` : "\u6CA1\u6709\u5339\u914D\u5230\u9CB2 Galgame \u6761\u76EE",
        description: failed ? state.error : "\u672A\u80FD\u6309\u6E38\u620F\u73B0\u6709\u7684\u5916\u90E8 ID \u6216\u540D\u79F0\u627E\u5230\u5BF9\u5E94\u6761\u76EE\u3002\u8BF7\u524D\u5F80\u300C\u7F16\u8F91 \u2192 \u5143\u6570\u636E\u6765\u6E90\u300D\u6DFB\u52A0\u300C\u9CB2 Galgame\u300D\u7684\u6E38\u620F ID\uFF08\u6216\u8865\u5145 VNDB / Bangumi / Steam \u7B49\u6765\u6E90 ID\uFF09\u540E\u91CD\u65B0\u5339\u914D\u3002"
      }
    ),
    /* @__PURE__ */ jsx(Row, { gap: "sm", align: "center", children: /* @__PURE__ */ jsx(
      Button,
      {
        k: `${k}-retry`,
        label: "\u91CD\u65B0\u5339\u914D",
        icon: "refresh",
        variant: "secondary",
        size: "sm",
        onPress: () => store.loadGame(game, { force: true })
      }
    ) })
  ] });
}

// lunabox-plugins/examples/kungal-detail/src/components/CharactersTab.tsx
import { jsx as jsx2, jsxs as jsxs2 } from "lunabox/jsx-runtime";
var SPOILER_RANK = { none: 0, minor: 1, major: 2 };
var CHAR_COLS = 5;
var AVATAR_H = 220;
var FIGURE_H = 280;
function createCharactersTab(ctx, store) {
  return function CharactersTab({ game, blurNsfw }) {
    const state = store.useGameDetail(game);
    const work = state.detail;
    const gameId = game?.id ? String(game.id) : "";
    const order = langOrder(ctx.i18n.getLanguage());
    const cfg = store.getConfig();
    const [view, setView] = useState("avatar");
    const [revealed, setRevealed] = useState({});
    useEffect(() => {
      setRevealed({});
    }, [gameId]);
    if (!work) {
      return /* @__PURE__ */ jsx2(StatusView, { k: "chars", state, store, game, what: "\u89D2\u8272" });
    }
    const ceiling = SPOILER_RANK[cfg.spoiler || "none"] ?? 0;
    const all = (work.characters || []).filter((c) => (SPOILER_RANK[c.spoiler || "none"] ?? 0) <= ceiling).sort((a, b) => rosterRank(a.roster_role) - rosterRank(b.roster_role));
    const hasFigures = all.some((c) => c.figure?.url);
    const useFigure = view === "figure" && hasFigures;
    const renderCard = (c) => {
      const img = (useFigure ? c.figure || c.image : c.image || c.figure) || null;
      const blurred = Boolean(blurNsfw) && isSensitive(img, Boolean(cfg.blurSuggestive)) && !revealed[c.id];
      const name = nameOf(c, order);
      const cv = voicesOf(c, order);
      return /* @__PURE__ */ jsxs2(
        Column2,
        {
          gap: 6,
          width: "full",
          height: "full",
          padding: 8,
          radius: 14,
          background: "cardBg",
          border: 1,
          borderColor: "cardBorder",
          children: [
            img?.url ? /* @__PURE__ */ jsx2(
              Image,
              {
                k: `char-img-${c.id}`,
                src: img.url,
                width: "full",
                height: useFigure ? FIGURE_H : AVATAR_H,
                radius: 10,
                fit: useFigure ? "contain" : "cover",
                transparent: useFigure,
                blur: blurred,
                previewable: !blurred,
                onPress: blurred ? () => setRevealed((prev) => ({ ...prev, [c.id]: true })) : void 0
              }
            ) : /* @__PURE__ */ jsx2(
              Column2,
              {
                k: `char-ph-${c.id}`,
                width: "full",
                height: useFigure ? FIGURE_H : AVATAR_H,
                radius: 10,
                background: "chipBg",
                align: "center",
                justify: "center",
                children: /* @__PURE__ */ jsx2(Text2, { text: "\u6682\u65E0\u56FE\u7247", size: "xs", tone: "faint" })
              }
            ),
            /* @__PURE__ */ jsxs2(Row2, { gap: 6, align: "center", width: "full", children: [
              /* @__PURE__ */ jsx2(Text2, { text: rosterLabel(c.roster_role), size: "xs", weight: "medium", color: "accentSoftText", wrap: false }),
              /* @__PURE__ */ jsx2(Column2, { grow: 1, basis: 0, minWidth: 0, children: /* @__PURE__ */ jsx2(Text2, { text: name, size: "sm", weight: "semibold", tone: "strong", maxLines: 1, selectable: true }) })
            ] }),
            name !== c.display_name ? /* @__PURE__ */ jsx2(Text2, { text: c.display_name, size: "xs", tone: "muted", maxLines: 1 }) : null,
            cv ? /* @__PURE__ */ jsx2(Text2, { text: `CV ${cv}`, size: "xs", tone: "muted", maxLines: 1 }) : null
          ]
        },
        `char-${c.id}`
      );
    };
    return /* @__PURE__ */ jsxs2(Column2, { k: `chars-${gameId}`, gap: "lg", width: "full", children: [
      /* @__PURE__ */ jsx2(
        SectionTitle,
        {
          k: "chars-title",
          title: "\u767B\u573A\u89D2\u8272",
          extra: hasFigures ? /* @__PURE__ */ jsx2(
            Segmented,
            {
              k: "chars-view",
              value: view,
              items: [
                { key: "avatar", label: "\u5934\u50CF" },
                { key: "figure", label: "\u7ACB\u7ED8" }
              ],
              onChange: setView
            }
          ) : null
        }
      ),
      all.length === 0 ? /* @__PURE__ */ jsx2(Text2, { text: "\u9CB2 Galgame \u6682\u672A\u6536\u5F55\u8FD9\u90E8\u4F5C\u54C1\u7684\u89D2\u8272\u3002", size: "sm", tone: "muted" }) : /* @__PURE__ */ jsx2(Grid, { k: "chars-grid", cols: CHAR_COLS, gap: "md", children: all.map(renderCard) })
    ] });
  };
}

// lunabox-plugins/examples/kungal-detail/src/components/DetailAside.tsx
import { Box as Box2, Column as Column3, Divider, Icon, Image as Image2, Row as Row3, Skeleton as Skeleton2, Text as Text3, useEffect as useEffect2, useState as useState2 } from "lunabox";
import { Fragment, jsx as jsx3, jsxs as jsxs3 } from "lunabox/jsx-runtime";
var TAG_PREVIEW = 24;
function visibleTags(tags, hideSexual) {
  const tierRank = (t) => t.tier === "core" ? 0 : t.tier === "longtail" ? 1 : 2;
  return (tags || []).filter((t) => t.tier !== "hidden" && !(hideSexual && t.is_sexual)).sort((a, b) => tierRank(a) - tierRank(b) || Number(b.work_count || 0) - Number(a.work_count || 0));
}
function Block({ k, title, children }) {
  return /* @__PURE__ */ jsxs3(Column3, { k, gap: 8, width: "full", children: [
    /* @__PURE__ */ jsx3(Text3, { text: title, size: "xs", weight: "semibold", tone: "muted" }),
    children
  ] });
}
function KV({ k, label, value }) {
  if (!value) return null;
  return /* @__PURE__ */ jsxs3(Row3, { k, gap: "md", align: "start", width: "full", children: [
    /* @__PURE__ */ jsx3(Box2, { width: 64, shrink: 0, children: /* @__PURE__ */ jsx3(Text3, { text: label, size: "sm", tone: "muted" }) }),
    /* @__PURE__ */ jsx3(Column3, { grow: 1, basis: 0, minWidth: 0, children: /* @__PURE__ */ jsx3(Text3, { text: value, size: "sm", tone: "default", selectable: true }) })
  ] });
}
function createDetailAside(ctx, store) {
  return function DetailAside({ game, blurNsfw }) {
    const state = store.useGameDetail(game);
    const work = state.detail;
    const gameId = game?.id ? String(game.id) : "";
    const order = langOrder(ctx.i18n.getLanguage());
    const [tagsOpen, setTagsOpen] = useState2(false);
    useEffect2(() => {
      setTagsOpen(false);
    }, [gameId]);
    if (!work) {
      if (state.status === "loading" || state.status === "idle") {
        return /* @__PURE__ */ jsxs3(Column3, { k: "aside-loading", gap: "md", width: "full", children: [
          /* @__PURE__ */ jsx3(Text3, { text: "\u9CB2 Galgame \u4FE1\u606F\u540C\u6B65\u4E2D\u2026", size: "xs", tone: "muted" }),
          /* @__PURE__ */ jsx3(Skeleton2, { lines: 8, height: 14 })
        ] });
      }
      return /* @__PURE__ */ jsxs3(Column3, { k: "aside-empty", gap: "sm", width: "full", children: [
        /* @__PURE__ */ jsx3(Text3, { text: "\u9CB2 Galgame", size: "sm", weight: "semibold", tone: "strong" }),
        /* @__PURE__ */ jsx3(
          Text3,
          {
            text: state.status === "error" ? state.error : "\u6CA1\u6709\u5339\u914D\u5230\u6761\u76EE\uFF0C\u53EF\u5728\u300C\u7F16\u8F91 \u2192 \u5143\u6570\u636E\u6765\u6E90\u300D\u4E2D\u6DFB\u52A0\u300C\u9CB2 Galgame\u300D\u6765\u6E90 ID\u3002",
            size: "xs",
            tone: state.status === "error" ? "danger" : "muted"
          }
        )
      ] });
    }
    const tags = visibleTags(work.tags, Boolean(blurNsfw));
    const shownTags = tagsOpen ? tags : tags.slice(0, TAG_PREVIEW);
    const companies = work.companies || [];
    const engines = work.engines || [];
    const series = work.series || [];
    const links = (work.links || []).filter((l) => l?.url);
    const pageUrl = workPageUrl(work) || `https://www.kungal.com/galgame/${work.id}`;
    return /* @__PURE__ */ jsxs3(Column3, { k: `aside-${gameId}`, gap: 18, width: "full", children: [
      tags.length > 0 ? /* @__PURE__ */ jsx3(Block, { k: "aside-tags", title: `\u6807\u7B7E\uFF08${tags.length}\uFF09`, children: /* @__PURE__ */ jsxs3(Column3, { gap: 8, width: "full", children: [
        /* @__PURE__ */ jsx3(Row3, { gap: 6, wrap: true, width: "full", children: shownTags.map((t, i) => /* @__PURE__ */ jsx3(
          Chip,
          {
            k: `tag-${i}`,
            text: t.display_name,
            count: Number(t.work_count) > 0 ? `+${formatCount(t.work_count)}` : void 0,
            tone: t.tier === "core" ? "accent" : "neutral"
          }
        )) }),
        tags.length > TAG_PREVIEW ? /* @__PURE__ */ jsx3(
          TextLink,
          {
            k: "aside-tags-toggle",
            text: tagsOpen ? "\u6536\u8D77" : `\u5C55\u5F00\u5168\u90E8 ${tags.length} \u4E2A\u6807\u7B7E`,
            onPress: () => setTagsOpen(!tagsOpen)
          }
        ) : null
      ] }) }) : null,
      companies.length > 0 ? /* @__PURE__ */ jsx3(Block, { k: "aside-companies", title: "\u5236\u4F5C\u65B9", children: /* @__PURE__ */ jsx3(Column3, { gap: 10, width: "full", children: companies.map((c) => /* @__PURE__ */ jsxs3(Row3, { gap: 10, align: "center", width: "full", children: [
        c.logo?.url ? /* @__PURE__ */ jsx3(Image2, { src: c.logo.url, width: 32, height: 32, radius: 8, fit: "contain", transparent: true }) : /* @__PURE__ */ jsx3(Column3, { width: 32, height: 32, radius: 8, background: "chipBg", align: "center", justify: "center", children: /* @__PURE__ */ jsx3(Icon, { name: "palette", size: 16, tone: "muted" }) }),
        /* @__PURE__ */ jsxs3(Column3, { grow: 1, basis: 0, minWidth: 0, gap: 1, children: [
          /* @__PURE__ */ jsx3(Text3, { text: nameOf(c, order), size: "sm", weight: "medium", tone: "default", maxLines: 1, selectable: true }),
          /* @__PURE__ */ jsx3(
            Text3,
            {
              text: [companyRoleLabel(c.attribution_role), c.work_count ? `${c.work_count} \u90E8\u4F5C\u54C1` : ""].filter(Boolean).join(" \xB7 "),
              size: "xs",
              tone: "muted"
            }
          )
        ] })
      ] }, `co-${c.id}-${c.attribution_role}`)) }) }) : null,
      /* @__PURE__ */ jsxs3(Column3, { k: "aside-kv", gap: 10, width: "full", children: [
        /* @__PURE__ */ jsx3(KV, { k: "kv-series", label: "\u6240\u5C5E\u7CFB\u5217", value: series.map((s) => s.display_name).join("\u3001") }),
        /* @__PURE__ */ jsx3(KV, { k: "kv-engine", label: "\u6E38\u620F\u5F15\u64CE", value: engines.map((e) => e.display_name).join("\u3001") }),
        /* @__PURE__ */ jsx3(KV, { k: "kv-date", label: "\u53D1\u552E\u65E5\u671F", value: formatDate(work.release_date, work.release_date_precision) }),
        /* @__PURE__ */ jsx3(KV, { k: "kv-age", label: "\u5E74\u9F84\u9650\u5236", value: work.content_rating === "r18" ? "R18" : work.content_rating === "all_ages" ? "\u5168\u5E74\u9F84" : String(work.content_rating || "") })
      ] }),
      links.length > 0 ? /* @__PURE__ */ jsxs3(Fragment, { children: [
        /* @__PURE__ */ jsx3(Divider, { subtle: true }),
        /* @__PURE__ */ jsx3(Block, { k: "aside-links", title: "\u76F8\u5173\u94FE\u63A5", children: /* @__PURE__ */ jsxs3(Row3, { gap: 6, wrap: true, width: "full", children: [
          /* @__PURE__ */ jsx3(Chip, { k: "link-kungal", text: "\u9CB2 Galgame", tone: "accent", onPress: () => ctx.shell.openURL(pageUrl) }),
          links.map((l, i) => /* @__PURE__ */ jsx3(
            Chip,
            {
              k: `link-${i}`,
              text: linkLabel(l.source, l.url),
              onPress: () => ctx.shell.openURL(l.url)
            }
          ))
        ] }) })
      ] }) : null
    ] });
  };
}

// lunabox-plugins/examples/kungal-detail/src/components/GalleryTab.tsx
import { Button as Button2, Column as Column4, Grid as Grid2, Image as Image3, Text as Text4, useEffect as useEffect3, useState as useState3 } from "lunabox";
import { jsx as jsx4, jsxs as jsxs4 } from "lunabox/jsx-runtime";
var SHOT_COLS = 3;
var SHOT_H = 160;
var COVER_COLS = 4;
var COVER_H = 270;
function groupBySource(images) {
  const groups = /* @__PURE__ */ new Map();
  const seen = /* @__PURE__ */ new Set();
  for (const img of images) {
    if (!img?.url || seen.has(img.url)) continue;
    seen.add(img.url);
    const src = img.source || "other";
    if (!groups.has(src)) groups.set(src, []);
    groups.get(src).push(img);
  }
  return [...groups.entries()].map(([source, list]) => ({ source, images: list }));
}
function sourceName(source) {
  if (source === "other" || source === "") return "\u5176\u4ED6";
  if (source === "ai_redraw") return "\u9CB2 Galgame \u91CD\u7ED8";
  return SOURCE_LABEL[source] || source;
}
function createGalleryTab(store) {
  return function GalleryTab({ game, blurNsfw }) {
    const state = store.useGameDetail(game);
    const work = state.detail;
    const gameId = game?.id ? String(game.id) : "";
    const blurSuggestive = Boolean(store.getConfig().blurSuggestive);
    const [revealAll, setRevealAll] = useState3(false);
    const [revealed, setRevealed] = useState3({});
    useEffect3(() => {
      setRevealAll(false);
      setRevealed({});
    }, [gameId]);
    if (!work) {
      return /* @__PURE__ */ jsx4(StatusView, { k: "gallery", state, store, game, what: "\u753B\u5ECA" });
    }
    const shots = groupBySource(work.screenshots || []);
    const covers = (work.covers || []).filter((c) => c?.url && c.url !== work.cover?.url);
    const total = shots.reduce((n, g) => n + g.images.length, 0);
    const sensitiveCount = [...shots.flatMap((g) => g.images), ...covers].filter(
      (i) => isSensitive(i, blurSuggestive)
    ).length;
    const canReveal = Boolean(blurNsfw) && sensitiveCount > 0;
    const tile = (img, key, height, fit) => {
      const blurred = Boolean(blurNsfw) && isSensitive(img, blurSuggestive) && !revealAll && !revealed[img.url];
      return /* @__PURE__ */ jsxs4(Column4, { gap: 4, width: "full", children: [
        /* @__PURE__ */ jsx4(
          Image3,
          {
            k: `${key}-img`,
            src: img.url,
            width: "full",
            height,
            radius: 12,
            fit,
            blur: blurred,
            previewable: !blurred,
            hoverBorder: true,
            onPress: blurred ? () => setRevealed((prev) => ({ ...prev, [img.url]: true })) : void 0
          }
        ),
        blurred ? /* @__PURE__ */ jsx4(Text4, { text: "\u654F\u611F\u753B\u9762\uFF0C\u70B9\u51FB\u67E5\u770B", size: "xs", tone: "warning" }) : null
      ] }, key);
    };
    return /* @__PURE__ */ jsxs4(Column4, { k: `gallery-${gameId}`, gap: 28, width: "full", children: [
      /* @__PURE__ */ jsx4(
        SectionTitle,
        {
          k: "gallery-title",
          title: "\u753B\u5ECA",
          extra: canReveal ? /* @__PURE__ */ jsx4(
            Button2,
            {
              k: "gallery-reveal",
              label: revealAll ? "\u91CD\u65B0\u6A21\u7CCA\u654F\u611F\u56FE\u7247" : `\u663E\u793A ${sensitiveCount} \u5F20\u654F\u611F\u56FE\u7247`,
              icon: revealAll ? "eye-off" : "eye-outline",
              variant: "ghost",
              size: "sm",
              onPress: () => setRevealAll(!revealAll)
            }
          ) : null
        }
      ),
      total === 0 && covers.length === 0 ? /* @__PURE__ */ jsx4(Text4, { text: "\u9CB2 Galgame \u6682\u672A\u6536\u5F55\u8FD9\u90E8\u4F5C\u54C1\u7684\u622A\u56FE\u3002", size: "sm", tone: "muted" }) : null,
      shots.map((g) => /* @__PURE__ */ jsxs4(Column4, { gap: "sm", width: "full", children: [
        /* @__PURE__ */ jsx4(Text4, { text: `${sourceName(g.source)}\uFF08${g.images.length}\uFF09`, size: "sm", weight: "semibold", tone: "muted" }),
        /* @__PURE__ */ jsx4(Grid2, { cols: SHOT_COLS, gap: "md", children: g.images.map((img, i) => tile(img, `shot-${g.source}-${i}`, SHOT_H, "cover")) })
      ] }, `shots-${g.source}`)),
      covers.length > 0 ? /* @__PURE__ */ jsxs4(Column4, { k: "covers-sec", gap: "sm", width: "full", children: [
        /* @__PURE__ */ jsx4(Text4, { text: `\u5C01\u9762\uFF08${covers.length}\uFF09`, size: "sm", weight: "semibold", tone: "muted" }),
        /* @__PURE__ */ jsx4(Grid2, { cols: COVER_COLS, gap: "md", children: covers.map((img, i) => tile(img, `cover-${i}`, COVER_H, "cover")) })
      ] }) : null
    ] });
  };
}

// lunabox-plugins/examples/kungal-detail/src/components/HeaderCard.tsx
import { Badge, Box as Box3, Column as Column5, Icon as Icon2, IconButton, NativeSlot, Row as Row4, Skeleton as Skeleton3, Text as Text5 } from "lunabox";
import { jsx as jsx5, jsxs as jsxs5 } from "lunabox/jsx-runtime";
var COVER_W = 200;
var CARD_PAD = 20;
var CARD_GAP = 24;
var PAGE_PAD_X = 32;
var ALIAS_LIMIT = 8;
function RatingTile({ k, rating }) {
  const scale = ratingScale(rating.source);
  const own = rating.source === "nextmoe";
  return /* @__PURE__ */ jsxs5(
    Column5,
    {
      k,
      gap: 2,
      paddingX: 12,
      paddingY: 8,
      radius: 12,
      minWidth: 88,
      background: own ? "accentSoft" : "chipBg",
      children: [
        /* @__PURE__ */ jsx5(Text5, { text: SOURCE_LABEL[rating.source] || rating.source, size: "xs", tone: "muted", wrap: false }),
        /* @__PURE__ */ jsxs5(Row4, { gap: 3, align: "end", children: [
          /* @__PURE__ */ jsx5(
            Text5,
            {
              text: formatScore(Number(rating.score), scale),
              size: "xl",
              weight: "bold",
              color: own ? "accentSoftText" : "textStrong",
              wrap: false
            }
          ),
          /* @__PURE__ */ jsx5(Text5, { text: `/${scale}`, size: "xs", tone: "faint", wrap: false })
        ] }),
        /* @__PURE__ */ jsx5(Text5, { text: `${formatCount(rating.vote_count)} \u4EBA`, size: "xs", tone: "faint", wrap: false })
      ]
    }
  );
}
function createHeaderCard(ctx, store) {
  return function HeaderCard({ game, contentMaxWidth, safeTop }) {
    const state = store.useGameDetail(game);
    const work = state.detail;
    const order = langOrder(ctx.i18n.getLanguage());
    const { title, subtitle, aliases } = workTitles(work, game, order);
    const { platforms, languages } = releaseFacets(work);
    const maxW = Number(contentMaxWidth) > 0 ? Number(contentMaxWidth) : 1200;
    const toolbarMaxW = Math.max(320, maxW - COVER_W - CARD_GAP - CARD_PAD * 2);
    const ratings = sortBySource(work?.ratings).filter((r) => Number(r.score) > 0);
    const playtimes = sortBySource(work?.playtimes).filter((p) => Number(p.minutes) > 0);
    const pageUrl = workPageUrl(work) || (state.workId ? `https://www.kungal.com/galgame/${state.workId}` : "");
    const extraAliases = aliases.length - ALIAS_LIMIT;
    let dataRows;
    if (work) {
      dataRows = /* @__PURE__ */ jsxs5(Column5, { k: "kg-hero-data", gap: 12, width: "full", children: [
        aliases.length > 0 ? /* @__PURE__ */ jsxs5(Row4, { k: "kg-hero-aliases", gap: 6, wrap: true, width: "full", children: [
          aliases.slice(0, ALIAS_LIMIT).map((a, i) => /* @__PURE__ */ jsx5(Chip, { k: `alias-${i}`, text: a })),
          extraAliases > 0 ? /* @__PURE__ */ jsx5(Chip, { k: "alias-more", text: `+${extraAliases}` }) : null
        ] }) : null,
        platforms.length > 0 || languages.length > 0 ? /* @__PURE__ */ jsxs5(Row4, { k: "kg-hero-facets", gap: 6, wrap: true, width: "full", children: [
          platforms.map((p) => /* @__PURE__ */ jsx5(Chip, { k: `pf-${p}`, text: platformLabel(p), tone: "accent" })),
          languages.map((l) => /* @__PURE__ */ jsx5(Chip, { k: `lang-${l}`, text: languageLabel(l) }))
        ] }) : null,
        ratings.length > 0 ? /* @__PURE__ */ jsx5(Row4, { k: "kg-hero-ratings", gap: 8, wrap: true, width: "full", children: ratings.map((r) => /* @__PURE__ */ jsx5(RatingTile, { k: `rt-${r.source}`, rating: r })) }) : null,
        playtimes.length > 0 ? /* @__PURE__ */ jsxs5(Row4, { k: "kg-hero-playtime", gap: 6, wrap: true, align: "center", width: "full", children: [
          /* @__PURE__ */ jsx5(Icon2, { name: "timer-outline", size: 15, tone: "muted" }),
          /* @__PURE__ */ jsx5(Text5, { text: "\u6E38\u73A9\u65F6\u957F", size: "xs", tone: "muted", wrap: false }),
          playtimes.map((p) => /* @__PURE__ */ jsx5(
            Chip,
            {
              k: `pt-${p.source}`,
              text: `${SOURCE_LABEL[p.source] || p.source} ${formatMinutes(p.minutes)}`,
              count: Number(p.vote_count) > 0 ? `${formatCount(p.vote_count)} \u4EBA` : void 0
            }
          ))
        ] }) : null
      ] });
    } else if (state.status === "loading" || state.status === "idle") {
      dataRows = /* @__PURE__ */ jsx5(Column5, { k: "kg-hero-loading", gap: "sm", width: "full", maxWidth: 520, children: /* @__PURE__ */ jsx5(Skeleton3, { lines: 3, height: 14 }) });
    } else {
      dataRows = /* @__PURE__ */ jsxs5(Row4, { k: "kg-hero-unmatched", gap: "sm", align: "center", wrap: true, children: [
        /* @__PURE__ */ jsx5(Icon2, { name: state.status === "error" ? "cloud-alert-outline" : "link-variant-off", size: 16, tone: "warning" }),
        /* @__PURE__ */ jsx5(
          Text5,
          {
            text: state.status === "error" ? state.error : "\u6CA1\u6709\u5339\u914D\u5230\u9CB2 Galgame \u6761\u76EE\uFF0C\u8BF7\u5728\u300C\u7F16\u8F91 \u2192 \u5143\u6570\u636E\u6765\u6E90\u300D\u4E2D\u6DFB\u52A0\u300C\u9CB2 Galgame\u300D\u6765\u6E90 ID",
            size: "sm",
            tone: "muted"
          }
        )
      ] });
    }
    return /* @__PURE__ */ jsx5(
      Column5,
      {
        k: `kg-hero-${game?.id || ""}`,
        width: "full",
        paddingTop: 16 + (Number(safeTop) || 0),
        paddingX: PAGE_PAD_X,
        paddingBottom: 8,
        children: /* @__PURE__ */ jsxs5(Column5, { width: "full", maxWidth: maxW, centerX: true, gap: 12, children: [
          /* @__PURE__ */ jsx5(NativeSlot, { name: "back" }),
          /* @__PURE__ */ jsxs5(
            Row4,
            {
              k: "kg-hero-card",
              width: "full",
              gap: CARD_GAP,
              align: "start",
              padding: CARD_PAD,
              radius: 16,
              background: "cardBg",
              border: 1,
              borderColor: "cardBorder",
              shadow: "sm",
              children: [
                /* @__PURE__ */ jsx5(Box3, { k: "kg-hero-cover", shrink: 0, radius: 12, clip: true, children: /* @__PURE__ */ jsx5(NativeSlot, { name: "cover", width: COVER_W }) }),
                /* @__PURE__ */ jsxs5(Column5, { k: "kg-hero-main", grow: 1, basis: 0, minWidth: 0, gap: 12, children: [
                  /* @__PURE__ */ jsxs5(Row4, { k: "kg-hero-title", width: "full", justify: "between", align: "start", gap: "md", children: [
                    /* @__PURE__ */ jsxs5(Column5, { grow: 1, basis: 0, minWidth: 0, gap: 4, children: [
                      /* @__PURE__ */ jsxs5(Row4, { gap: "sm", align: "center", wrap: true, children: [
                        /* @__PURE__ */ jsx5(Text5, { text: title, size: "2xl", weight: "bold", tone: "strong", selectable: true }),
                        work?.content_rating === "r18" ? /* @__PURE__ */ jsx5(Badge, { label: "R18", tone: "danger" }) : null,
                        work && work.release_status && work.release_status !== "released" ? /* @__PURE__ */ jsx5(Badge, { label: "\u672A\u53D1\u552E", tone: "warning" }) : null
                      ] }),
                      subtitle ? /* @__PURE__ */ jsx5(Text5, { text: subtitle, size: "sm", tone: "muted", selectable: true }) : null
                    ] }),
                    /* @__PURE__ */ jsxs5(Row4, { gap: 4, align: "center", shrink: 0, children: [
                      pageUrl ? /* @__PURE__ */ jsx5(
                        IconButton,
                        {
                          k: "kg-hero-open",
                          icon: "open-in-new",
                          size: "sm",
                          label: "\u5728\u9CB2 Galgame \u6253\u5F00",
                          onPress: () => ctx.shell.openURL(pageUrl)
                        }
                      ) : null,
                      /* @__PURE__ */ jsx5(
                        IconButton,
                        {
                          k: "kg-hero-refresh",
                          icon: "refresh",
                          size: "sm",
                          label: state.refreshing ? "\u540C\u6B65\u4E2D\u2026" : "\u4ECE\u9CB2 Galgame \u5237\u65B0",
                          disabled: state.refreshing,
                          onPress: () => store.loadGame(game, { force: true })
                        }
                      )
                    ] })
                  ] }),
                  dataRows,
                  /* @__PURE__ */ jsx5(Box3, { k: "kg-hero-toolbar", width: "full", marginTop: 4, children: /* @__PURE__ */ jsx5(NativeSlot, { name: "toolbar", maxWidth: toolbarMaxW }) })
                ] })
              ]
            }
          )
        ] })
      }
    );
  };
}

// lunabox-plugins/examples/kungal-detail/src/components/IntroTab.tsx
import { Column as Column6, Divider as Divider2, NativeSlot as NativeSlot2, Row as Row5, Box as Box4, Text as Text6, useEffect as useEffect4, useState as useState4 } from "lunabox";
import { jsx as jsx6, jsxs as jsxs6 } from "lunabox/jsx-runtime";
var INTRO_PREVIEW = 320;
var CREDIT_PREVIEW = 6;
function cleanIntro(raw) {
  return raw.replace(/\[url=[^\]]*\]([\s\S]*?)\[\/url\]/gi, "$1").replace(/\[\/?(?:b|i|u|s|spoiler|quote|raw|code)\]/gi, "").replace(/\\\n/g, "\n").replace(/^\s+|\s+$/g, "");
}
function orderedIntros(intros, order) {
  const byLang = /* @__PURE__ */ new Map();
  for (const it of intros || []) {
    if (!it?.value?.trim()) continue;
    const prev = byLang.get(it.lang);
    if (!prev || prev.is_machine && !it.is_machine) byLang.set(it.lang, it);
  }
  const rank = (l) => {
    const i = order.indexOf(l);
    return i < 0 ? order.length : i;
  };
  return [...byLang.values()].sort((a, b) => rank(a.lang) - rank(b.lang));
}
function uniqueNames(credits, order) {
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  for (const c of credits) {
    const key = c.id || c.display_name;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(nameOf(c, order));
  }
  return out;
}
function createIntroTab(ctx, store) {
  return function IntroTab({ game }) {
    const state = store.useGameDetail(game);
    const work = state.detail;
    const gameId = game?.id ? String(game.id) : "";
    const order = langOrder(ctx.i18n.getLanguage());
    const [lang, setLang] = useState4("");
    const [introOpen, setIntroOpen] = useState4(false);
    const [creditsOpen, setCreditsOpen] = useState4(false);
    useEffect4(() => {
      setLang("");
      setIntroOpen(false);
      setCreditsOpen(false);
    }, [gameId]);
    if (!work) {
      return /* @__PURE__ */ jsxs6(Column6, { k: `intro-${gameId}`, gap: 24, width: "full", children: [
        /* @__PURE__ */ jsx6(StatusView, { k: "intro", state, store, game, what: "\u7B80\u4ECB" }),
        /* @__PURE__ */ jsx6(Divider2, { subtle: true }),
        /* @__PURE__ */ jsx6(NativeSlot2, { k: "intro-native-summary", name: "summary" })
      ] });
    }
    const intros = orderedIntros(work.intros, order);
    const active = intros.find((i) => i.lang === lang) || intros[0];
    const text = active ? cleanIntro(active.value) : "";
    const chars = Array.from(text);
    const collapsible = chars.length > INTRO_PREVIEW;
    const shown = collapsible && !introOpen ? `${chars.slice(0, INTRO_PREVIEW).join("").trimEnd()}\u2026` : text;
    const introSource = active ? [
      active.source ? `\u6765\u6E90\uFF1A${SOURCE_LABEL[active.source] || (active.source === "curated" ? "\u9CB2 Galgame \u7F16\u8F91" : active.source)}` : "",
      active.is_machine ? "\u673A\u5668\u7FFB\u8BD1" : ""
    ].filter(Boolean).join(" \xB7 ") : "";
    const credits = (work.credits || []).filter((g) => g.credits?.length);
    const shownCredits = creditsOpen ? credits : credits.slice(0, CREDIT_PREVIEW);
    return /* @__PURE__ */ jsxs6(Column6, { k: `intro-${gameId}`, gap: 28, width: "full", children: [
      /* @__PURE__ */ jsxs6(Column6, { k: "intro-sec", gap: "md", width: "full", children: [
        /* @__PURE__ */ jsx6(
          SectionTitle,
          {
            k: "intro-title",
            title: "\u6E38\u620F\u4ECB\u7ECD",
            extra: intros.length > 1 ? /* @__PURE__ */ jsx6(
              Segmented,
              {
                k: "intro-lang",
                value: active?.lang || "",
                items: intros.map((i) => ({ key: i.lang, label: INTRO_LANG_LABEL[i.lang] || i.lang })),
                onChange: (v) => {
                  setLang(v);
                  setIntroOpen(false);
                }
              }
            ) : null
          }
        ),
        text ? /* @__PURE__ */ jsxs6(Column6, { gap: "sm", width: "full", children: [
          introSource ? /* @__PURE__ */ jsx6(Text6, { text: introSource, size: "xs", tone: "faint" }) : null,
          /* @__PURE__ */ jsx6(Text6, { text: shown, size: "sm", tone: "default", selectable: true }),
          collapsible ? /* @__PURE__ */ jsx6(TextLink, { k: "intro-toggle", text: introOpen ? "\u6536\u8D77" : "\u5C55\u5F00\u5168\u6587", onPress: () => setIntroOpen(!introOpen) }) : null
        ] }) : /* @__PURE__ */ jsx6(NativeSlot2, { k: "intro-native-summary", name: "summary" })
      ] }),
      credits.length > 0 ? /* @__PURE__ */ jsxs6(Column6, { k: "credits-sec", gap: "md", width: "full", children: [
        /* @__PURE__ */ jsx6(SectionTitle, { k: "credits-title", title: "\u5236\u4F5C\u4EBA\u5458" }),
        /* @__PURE__ */ jsx6(Column6, { gap: 10, width: "full", children: shownCredits.map((g) => /* @__PURE__ */ jsxs6(Row5, { gap: "md", align: "start", width: "full", children: [
          /* @__PURE__ */ jsx6(Box4, { width: 72, shrink: 0, children: /* @__PURE__ */ jsx6(Text6, { text: g.role_name || g.role_key, size: "sm", tone: "muted" }) }),
          /* @__PURE__ */ jsx6(Column6, { grow: 1, basis: 0, minWidth: 0, children: /* @__PURE__ */ jsx6(
            Text6,
            {
              text: uniqueNames(g.credits, order).join("\u3000"),
              size: "sm",
              tone: "default",
              selectable: true
            }
          ) })
        ] }, `credit-${g.role_key}`)) }),
        credits.length > CREDIT_PREVIEW ? /* @__PURE__ */ jsx6(
          TextLink,
          {
            k: "credits-toggle",
            text: creditsOpen ? "\u6536\u8D77" : `\u5C55\u5F00\u5168\u90E8 ${credits.length} \u7EC4\u804C\u52A1`,
            onPress: () => setCreditsOpen(!creditsOpen)
          }
        ) : null
      ] }) : null,
      /* @__PURE__ */ jsx6(Divider2, { subtle: true }),
      /* @__PURE__ */ jsxs6(Column6, { k: "local-tags-sec", gap: "md", width: "full", children: [
        /* @__PURE__ */ jsx6(SectionTitle, { k: "local-tags-title", title: "\u6211\u7684\u6807\u7B7E" }),
        /* @__PURE__ */ jsx6(NativeSlot2, { k: "intro-native-tags", name: "tags" })
      ] })
    ] });
  };
}

// lunabox-plugins/examples/kungal-detail/src/components/RelationsTab.tsx
import { Column as Column7, Grid as Grid3, Image as Image4, Spacer, Text as Text7 } from "lunabox";
import { jsx as jsx7, jsxs as jsxs7 } from "lunabox/jsx-runtime";
var MEDIUM_LABEL = {
  galgame: "Galgame",
  anime: "\u52A8\u753B",
  manga: "\u6F2B\u753B",
  novel: "\u5C0F\u8BF4",
  music: "\u97F3\u4E50"
};
var WORK_COLS = 4;
var WORK_COVER_H = 260;
function createRelationsTab(ctx, store) {
  return function RelationsTab({ game, blurNsfw }) {
    const state = store.useGameDetail(game);
    const work = state.detail;
    const gameId = game?.id ? String(game.id) : "";
    const order = langOrder(ctx.i18n.getLanguage());
    const blurSuggestive = Boolean(store.getConfig().blurSuggestive);
    const firstSeries = work?.series?.[0];
    const seriesState = store.useSeries(firstSeries?.id || "");
    if (!work) {
      return /* @__PURE__ */ jsx7(StatusView, { k: "rel", state, store, game, what: "\u5173\u8054\u4F5C\u54C1" });
    }
    const card = (w, key, badge, current) => {
      const url = workPageUrl(w);
      const cover = w.cover || null;
      const blurred = Boolean(blurNsfw) && (isSensitive(cover, blurSuggestive) || w.content_rating === "r18" && !cover);
      return /* @__PURE__ */ jsxs7(
        Column7,
        {
          gap: 6,
          width: "full",
          height: "full",
          padding: 8,
          radius: 14,
          background: current ? "accentSoft" : "cardBg",
          border: 1,
          borderColor: current ? "accent" : "cardBorder",
          hoverBackground: url && !current ? "chipBg" : void 0,
          label: nameOf(w, order),
          onPress: url && !current ? () => ctx.shell.openURL(url) : void 0,
          children: [
            cover?.url ? /* @__PURE__ */ jsx7(Image4, { k: `${key}-cover`, src: cover.url, width: "full", height: WORK_COVER_H, radius: 10, fit: "cover", blur: blurred }) : /* @__PURE__ */ jsx7(Column7, { k: `${key}-nocover`, width: "full", height: WORK_COVER_H, radius: 10, background: "chipBg", align: "center", justify: "center", children: /* @__PURE__ */ jsx7(Text7, { text: MEDIUM_LABEL[w.medium || ""] || "\u6682\u65E0\u5C01\u9762", size: "xs", tone: "faint" }) }),
            /* @__PURE__ */ jsx7(Text7, { text: badge, size: "xs", weight: "medium", color: "accentSoftText", maxLines: 1 }),
            /* @__PURE__ */ jsx7(Text7, { text: nameOf(w, order), size: "sm", weight: "semibold", tone: "strong" }),
            /* @__PURE__ */ jsx7(Spacer, {}),
            /* @__PURE__ */ jsx7(
              Text7,
              {
                text: [formatDate(w.release_date, w.release_date_precision), w.content_rating === "r18" ? "R18" : ""].filter(Boolean).join(" \xB7 ") || " ",
                size: "xs",
                tone: "muted",
                maxLines: 1
              }
            )
          ]
        },
        key
      );
    };
    const members = seriesState.works.slice().sort((a, b) => String(a.release_date || "9999").localeCompare(String(b.release_date || "9999")));
    const relations = work.relations || [];
    const otherSeries = (work.series || []).slice(1);
    return /* @__PURE__ */ jsxs7(Column7, { k: `rel-${gameId}`, gap: 28, width: "full", children: [
      firstSeries ? /* @__PURE__ */ jsxs7(Column7, { k: "series-sec", gap: "md", width: "full", children: [
        /* @__PURE__ */ jsx7(SectionTitle, { k: "series-title", title: `Galgame \u7CFB\u5217 \xB7 ${firstSeries.display_name}` }),
        seriesState.loading && members.length === 0 ? /* @__PURE__ */ jsx7(Text7, { text: "\u6B63\u5728\u52A0\u8F7D\u7CFB\u5217\u4F5C\u54C1\u2026", size: "sm", tone: "muted" }) : seriesState.error && members.length === 0 ? /* @__PURE__ */ jsx7(Text7, { text: seriesState.error, size: "sm", tone: "danger" }) : /* @__PURE__ */ jsx7(Grid3, { k: "series-grid", cols: WORK_COLS, gap: "md", children: members.map(
          (w) => card(w, `series-${w.id}`, MEDIUM_LABEL[w.medium || ""] || "Galgame", w.id === work.id)
        ) }),
        otherSeries.length > 0 ? /* @__PURE__ */ jsx7(
          Text7,
          {
            text: `\u540C\u65F6\u5C5E\u4E8E\uFF1A${otherSeries.map((s) => s.display_name).join("\u3001")}`,
            size: "xs",
            tone: "muted"
          }
        ) : null
      ] }) : null,
      relations.length > 0 ? /* @__PURE__ */ jsxs7(Column7, { k: "relations-sec", gap: "md", width: "full", children: [
        /* @__PURE__ */ jsx7(SectionTitle, { k: "relations-title", title: "\u5173\u8054\u4F5C\u54C1" }),
        /* @__PURE__ */ jsx7(Grid3, { k: "relations-grid", cols: WORK_COLS, gap: "md", children: relations.map(
          (r, i) => card(
            r.work,
            `relation-${r.work.id}-${i}`,
            [r.phrase || r.relation_type, MEDIUM_LABEL[r.work.medium || ""] || ""].filter(Boolean).join(" \xB7 "),
            false
          )
        ) })
      ] }) : null,
      !firstSeries && relations.length === 0 ? /* @__PURE__ */ jsx7(Text7, { text: "\u9CB2 Galgame \u6682\u672A\u6536\u5F55\u8FD9\u90E8\u4F5C\u54C1\u7684\u7CFB\u5217\u4E0E\u5173\u8054\u4F5C\u54C1\u3002", size: "sm", tone: "muted" }) : null
    ] });
  };
}

// lunabox-plugins/examples/kungal-detail/src/components/WalkthroughTab.tsx
import { Badge as Badge3, Box as Box6, Button as Button4, Collapsible, Column as Column9, Empty as Empty2, Icon as Icon4, IconButton as IconButton3, Image as Image5, Row as Row7, Skeleton as Skeleton4, Switch, Text as Text9, useEffect as useEffect6, useState as useState6 } from "lunabox";

// lunabox-plugins/examples/kungal-detail/src/components/WalkthroughFlowchart.tsx
import { Badge as Badge2, Box as Box5, Button as Button3, Column as Column8, Divider as Divider3, Icon as Icon3, IconButton as IconButton2, Row as Row6, ScrollArea, Stack, Text as Text8, useEffect as useEffect5, useState as useState5 } from "lunabox";

// lunabox-plugins/examples/kungal-detail/src/components/walkthroughModel.ts
var COMMON_ROUTE_KEY = "__common__";
var ALL_SECTIONS_KEY = "__all__";
var ZH_ORDER = ["zh-Hans", "zh-Hant"];
var ROUTE_PALETTE = [
  "#3b82f6",
  "#ec4899",
  "#10b981",
  "#d97706",
  "#f43f5e",
  "#8b5cf6",
  "#06b6d4",
  "#f97316"
];
var COMMON_ROUTE_COLOR = "#64748b";
function resolveText(original, localized, mode) {
  const orig = String(original || "").trim();
  const zh = pickLocalized(localized, ZH_ORDER).trim();
  if (!orig && !zh) return { primary: "", secondary: "" };
  if (!zh || zh === orig || mode === "original") {
    return { primary: orig || zh, secondary: "" };
  }
  if (mode === "zh") {
    return { primary: zh, secondary: "" };
  }
  return { primary: zh, secondary: orig };
}
function formatInlineBilingual(t) {
  return t.secondary ? `${t.primary} (${t.secondary})` : t.primary;
}
function hasAnyLocalized(chart) {
  if (!chart) return false;
  const checkLoc = (loc) => Boolean(pickLocalized(loc, ZH_ORDER));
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
function buildChartIndex(wt, order) {
  const chart = wt.chart || {};
  const sectionMap = /* @__PURE__ */ new Map();
  const entryMap = /* @__PURE__ */ new Map();
  const saveMap = /* @__PURE__ */ new Map();
  const endingMap = /* @__PURE__ */ new Map();
  const saveOriginSection = /* @__PURE__ */ new Map();
  const segmentRouteMap = /* @__PURE__ */ new Map();
  for (const s of chart.sections || []) sectionMap.set(s.key, s);
  for (const e of chart.entries || []) entryMap.set(e.key, e);
  for (const sv of chart.saves || []) saveMap.set(sv.key, sv);
  for (const end of chart.endings || []) endingMap.set(end.key, end);
  const segments = chart.segments || [];
  for (const seg of segments) {
    for (const st of seg.steps || []) {
      if (st.step_type === "save" && st.save_key && !saveOriginSection.has(st.save_key)) {
        saveOriginSection.set(st.save_key, seg.section_key || "");
      }
    }
  }
  const chars = wt.characters || [];
  const charBuckets = /* @__PURE__ */ new Map();
  chars.forEach((c, idx) => {
    const label = pickLocalized(c.localized, order) || c.display_name || c.name;
    charBuckets.set(c.key, {
      key: c.key,
      name: label,
      originalName: c.display_name || c.name,
      characterId: String(c.character_id || ""),
      color: ROUTE_PALETTE[idx % ROUTE_PALETTE.length],
      isCommon: false,
      endings: [],
      segments: []
    });
  });
  const commonBucket = {
    key: COMMON_ROUTE_KEY,
    name: "\u5171\u901A / \u5176\u4ED6",
    originalName: "",
    characterId: "",
    color: COMMON_ROUTE_COLOR,
    isCommon: true,
    endings: [],
    segments: []
  };
  for (const end of chart.endings || []) {
    const keys = (end.character_keys || []).filter((k) => charBuckets.has(k));
    if (keys.length === 0) {
      commonBucket.endings.push(end);
    } else {
      for (const k of keys) charBuckets.get(k).endings.push(end);
    }
  }
  for (const seg of segments) {
    let owners = [];
    if (seg.to_node?.node_type === "ending" && seg.to_node.key) {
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
      for (const k of owners) charBuckets.get(k).segments.push(seg);
    }
  }
  const routes = [...charBuckets.values()];
  if (commonBucket.endings.length > 0 || commonBucket.segments.length > 0 || routes.length === 0) {
    routes.push(commonBucket);
  }
  const routeMap = /* @__PURE__ */ new Map();
  for (const r of routes) routeMap.set(r.key, r);
  return {
    sectionMap,
    entryMap,
    saveMap,
    endingMap,
    saveOriginSection,
    segmentRouteMap,
    routeMap,
    routes
  };
}
function formatNodeLabel(index, nodeType, key, langMode) {
  if (nodeType === "entry") {
    const entry = key ? index.entryMap.get(key) : void 0;
    if (entry) return resolveText(entry.label, entry.localized, langMode);
    return { primary: "\u4ECE\u5934\u5F00\u59CB", secondary: "" };
  }
  if (nodeType === "save") {
    const save = key ? index.saveMap.get(key) : void 0;
    if (save) return resolveText(save.label, save.localized, langMode);
    return { primary: key || "\u5B58\u6863\u70B9", secondary: "" };
  }
  if (nodeType === "ending") {
    const end = key ? index.endingMap.get(key) : void 0;
    if (end) return resolveText(end.name, end.localized, langMode);
    return { primary: key || "\u7ED3\u5C40", secondary: "" };
  }
  if (nodeType === "collect") return { primary: "CG / \u8981\u7D20\u56DE\u6536", secondary: "" };
  if (nodeType === "open") return { primary: "\u7EE7\u7EED\u540E\u7EED\u8DEF\u7EBF", secondary: "" };
  return { primary: key || nodeType || "\u8282\u70B9", secondary: "" };
}
function endingTone(end) {
  const outcome = String(end?.outcome || end?.ending_type || "").toLowerCase();
  if (outcome === "true") return "brand";
  if (outcome === "happy" || outcome === "good") return "success";
  if (outcome === "bad") return "danger";
  return "default";
}
function endingTagText(end) {
  if (!end) return "";
  const outcome = String(end.outcome || "").toLowerCase();
  const type = String(end.ending_type || "").toLowerCase();
  if (type === "true" || outcome === "true") return "TRUE";
  if (outcome === "bad" || type === "bad") return "BAD";
  if (end.after) return "AFTER";
  if (end.other && end.other_label) return end.other_label;
  return "";
}
function estimateTextPx(text) {
  let w = 0;
  for (const ch of text) {
    w += ch.charCodeAt(0) > 127 ? 12.5 : 7.2;
  }
  return w;
}
function makeNodeId(nodeType, key, segKey) {
  if (nodeType === "entry" || nodeType === "save" || nodeType === "ending") {
    return `${nodeType}:${key || segKey}`;
  }
  return `${nodeType}:${segKey}`;
}
function edgePillText(choiceCount, actionCount, stepCount) {
  if (choiceCount > 0) return `${choiceCount} \u4E2A\u9009\u9879`;
  if (actionCount > 0) return `${actionCount} \u9879\u884C\u52A8`;
  if (stepCount > 0) return `${stepCount} \u6761\u8BF4\u660E`;
  return "\u76F4\u63A5\u63A8\u8FDB";
}
function buildFlowGraph(wt, index, routeKey, langMode) {
  const segments = routeKey && index.routeMap.has(routeKey) ? index.routeMap.get(routeKey).segments : wt.chart?.segments || [];
  const nodeMap = /* @__PURE__ */ new Map();
  const edges = [];
  const ensureNode = (nodeType, rawKey, segKey, fallbackColor) => {
    const kind = nodeType === "entry" || nodeType === "save" || nodeType === "ending" || nodeType === "collect" || nodeType === "open" ? nodeType : "open";
    const id = makeNodeId(kind, rawKey, segKey);
    const existing = nodeMap.get(id);
    if (existing) return existing;
    const resolved = formatNodeLabel(index, kind, rawKey, langMode);
    const ending = kind === "ending" && rawKey ? index.endingMap.get(rawKey) : void 0;
    let color = fallbackColor;
    if (ending?.character_keys?.length) {
      const r = index.routeMap.get(ending.character_keys[0]);
      if (r) color = r.color;
    } else if (kind === "ending") {
      color = COMMON_ROUTE_COLOR;
    }
    const minW = kind === "ending" ? 148 : 112;
    const maxW = kind === "ending" ? 220 : 186;
    const w = Math.round(Math.max(minW, Math.min(maxW, estimateTextPx(resolved.primary) + 46)));
    const h = kind === "ending" ? 42 : 36;
    const node = {
      id,
      kind,
      rawKey: String(rawKey || ""),
      label: resolved.primary,
      sublabel: resolved.secondary,
      color,
      ending,
      level: 0,
      x: 0,
      y: 0,
      w,
      h
    };
    nodeMap.set(id, node);
    return node;
  };
  for (const seg of segments) {
    const ownerRouteKey = routeKey || index.segmentRouteMap.get(seg.key) || COMMON_ROUTE_KEY;
    const routeColor = index.routeMap.get(ownerRouteKey)?.color || COMMON_ROUTE_COLOR;
    const steps = seg.steps || [];
    let curFromType = seg.from_node?.node_type || "entry";
    let curFromKey = seg.from_node?.key || null;
    let chunk = [];
    let partIdx = 0;
    const pushEdge = (toType, toKey, edgeSteps) => {
      const fromNode = ensureNode(curFromType, curFromKey, seg.key, routeColor);
      const toNode = ensureNode(toType, toKey, seg.key, routeColor);
      const choiceCount = edgeSteps.filter((s) => s.step_type === "choice").length;
      const actionCount = edgeSteps.filter((s) => s.step_type === "action").length;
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
        conditionLocalized: partIdx === 0 ? seg.condition_localized : void 0,
        requiresEndingKeys: partIdx === 0 ? seg.requires_ending_keys || [] : [],
        pillX: 0,
        pillY: 0,
        pillW,
        pillH: 26,
        points: []
      });
      partIdx += 1;
    };
    for (const st of steps) {
      if (st.step_type === "save" && st.save_key) {
        pushEdge("save", st.save_key, chunk);
        curFromType = "save";
        curFromKey = st.save_key;
        chunk = [];
      } else {
        chunk.push(st);
      }
    }
    pushEdge(seg.to_node?.node_type || "open", seg.to_node?.key, chunk);
  }
  const nodes = [...nodeMap.values()];
  if (nodes.length === 0) {
    return { nodes: [], edges: [], nodeMap, edgeMap: /* @__PURE__ */ new Map(), width: 320, height: 200 };
  }
  const outEdges = /* @__PURE__ */ new Map();
  const inEdges = /* @__PURE__ */ new Map();
  for (const n of nodes) {
    outEdges.set(n.id, []);
    inEdges.set(n.id, []);
  }
  for (const e of edges) {
    outEdges.get(e.fromId).push(e);
    inEdges.get(e.toId).push(e);
  }
  const maxRelax = Math.min(nodes.length + 2, 48);
  for (let iter = 0; iter < maxRelax; iter++) {
    let changed = false;
    for (const e of edges) {
      if (e.fromId === e.toId) continue;
      const u = nodeMap.get(e.fromId);
      const v = nodeMap.get(e.toId);
      if (v.level < u.level + 1) {
        v.level = u.level + 1;
        changed = true;
      }
    }
    if (!changed) break;
  }
  const maxLevel = nodes.reduce((m, n) => Math.max(m, n.level), 0);
  const layers = Array.from({ length: maxLevel + 1 }, () => []);
  for (const n of nodes) layers[n.level].push(n);
  const indexInLayer = /* @__PURE__ */ new Map();
  const syncOrder = () => {
    for (const layer of layers) {
      layer.forEach((n, i) => indexInLayer.set(n.id, i));
    }
  };
  syncOrder();
  for (let pass = 0; pass < 2; pass++) {
    for (let lv = 1; lv <= maxLevel; lv++) {
      layers[lv].sort((a, b) => {
        const score = (node) => {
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
  const pairSeen = /* @__PURE__ */ new Map();
  for (const e of edges) {
    const from = nodeMap.get(e.fromId);
    const to = nodeMap.get(e.toId);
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
      from.level + 1 === to.level ? startY + Math.min(20, Math.max(10, (pillY - startY) * 0.5)) : startY + 14 + sibIdx % 3 * 6
    );
    if (Math.abs(startX - endX) <= 2 && endY > startY) {
      e.points = [
        { x: startX, y: startY },
        { x: startX, y: endY }
      ];
      e.pillX = Math.round(startX - e.pillW / 2);
      e.pillY = Math.round(startY + (endY - startY - pillH) / 2);
    } else if (endY > startY) {
      e.points = [
        { x: startX, y: startY },
        { x: startX, y: busY },
        { x: endX, y: busY },
        { x: endX, y: endY }
      ];
      e.pillX = Math.round(endX - e.pillW / 2);
      e.pillY = Math.max(busY + 4, pillY);
    } else {
      const sideX = Math.max(from.x + from.w, to.x + to.w) + 24;
      e.points = [
        { x: startX, y: startY },
        { x: startX, y: startY + 14 },
        { x: sideX, y: startY + 14 },
        { x: sideX, y: endY - 14 },
        { x: endX, y: endY - 14 },
        { x: endX, y: endY }
      ];
      e.pillX = Math.round(sideX - e.pillW / 2);
      e.pillY = Math.round((startY + endY - pillH) / 2);
    }
  }
  const edgeMap = /* @__PURE__ */ new Map();
  for (const e of edges) edgeMap.set(e.id, e);
  return { nodes, edges, nodeMap, edgeMap, width: totalW, height: totalH };
}

// lunabox-plugins/examples/kungal-detail/src/components/WalkthroughFlowchart.tsx
import { jsx as jsx8, jsxs as jsxs8 } from "lunabox/jsx-runtime";
var CANVAS_H = 480;
var DEFAULT_VIEW_W = 520;
var MIN_ZOOM = 0.45;
var MAX_ZOOM = 1.8;
var INSPECTOR_STEP_CHUNK = 40;
var MAX_FLOW_EDGES = 80;
function clampZoom(v) {
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Number(v.toFixed(3))));
}
function WalkthroughFlowchart({
  k,
  wt,
  index,
  routeKey,
  showAllRoutes,
  langMode,
  onJumpToSegment
}) {
  const effectiveRouteKey = showAllRoutes ? null : routeKey;
  const graph = buildFlowGraph(wt, index, effectiveRouteKey, langMode);
  const [selection, setSelection] = useState5(null);
  const [zoom, setZoom] = useState5(1);
  const [panX, setPanX] = useState5(0);
  const [panY, setPanY] = useState5(0);
  const [stepLimit, setStepLimit] = useState5(INSPECTOR_STEP_CHUNK);
  useEffect5(() => {
    const fitScale = graph.width > DEFAULT_VIEW_W ? Math.max(MIN_ZOOM, Math.min(1, Number((DEFAULT_VIEW_W / graph.width).toFixed(2)))) : 1;
    setZoom(fitScale);
    setPanX(0);
    setPanY(0);
    setSelection(null);
    setStepLimit(INSPECTOR_STEP_CHUNK);
  }, [wt.id, effectiveRouteKey, showAllRoutes]);
  useEffect5(() => {
    setStepLimit(INSPECTOR_STEP_CHUNK);
  }, [selection?.kind, selection?.id]);
  if (graph.nodes.length === 0) {
    return /* @__PURE__ */ jsx8(
      Column8,
      {
        k: `${k}-empty`,
        width: "full",
        padding: 24,
        radius: 14,
        background: "cardBg",
        border: 1,
        borderColor: "cardBorder",
        align: "center",
        children: /* @__PURE__ */ jsx8(Text8, { text: "\u5F53\u524D\u8DEF\u7EBF\u6682\u65E0\u53EF\u7ED8\u5236\u7684\u5206\u652F\u6D41\u7A0B\u3002", size: "sm", tone: "muted" })
      }
    );
  }
  const truncated = graph.edges.length > MAX_FLOW_EDGES;
  const renderEdges = truncated ? graph.edges.slice(0, MAX_FLOW_EDGES) : graph.edges;
  const visibleNodeIds = truncated ? new Set(renderEdges.flatMap((e) => [e.fromId, e.toId])) : null;
  const renderNodes = visibleNodeIds ? graph.nodes.filter((n) => visibleNodeIds.has(n.id)) : graph.nodes;
  const scaledW = Math.round(graph.width * zoom);
  const scaledH = Math.round(graph.height * zoom);
  const baseOffsetX = Math.max(0, Math.round((DEFAULT_VIEW_W - scaledW) / 2));
  const baseOffsetY = Math.max(0, Math.round((CANVAS_H - scaledH) / 2));
  const originX = baseOffsetX + panX;
  const originY = baseOffsetY + panY;
  const selectedEdge = selection?.kind === "edge" ? graph.edgeMap.get(selection.id) || null : null;
  const selectedNode = selection?.kind === "node" ? graph.nodeMap.get(selection.id) || null : null;
  const resetView = () => {
    const fitScale = graph.width > DEFAULT_VIEW_W ? Math.max(MIN_ZOOM, Math.min(1, Number((DEFAULT_VIEW_W / graph.width).toFixed(2)))) : 1;
    setZoom(fitScale);
    setPanX(0);
    setPanY(0);
  };
  const handleWheel = (ev) => {
    if (ev.scale && ev.scale > 0 && ev.scale !== 1) {
      setZoom((z) => clampZoom(z * ev.scale));
      return;
    }
    if (!ev.dy) return;
    setZoom((z) => {
      const delta = ev.precise ? -ev.dy * 25e-4 : ev.dy > 0 ? -0.12 : 0.12;
      return clampZoom(z + delta);
    });
  };
  const sx = (v) => Math.round(originX + v * zoom);
  const sy = (v) => Math.round(originY + v * zoom);
  const sw = (v) => Math.max(1, Math.round(v * zoom));
  const renderEdgeLines = (edge) => {
    const active = selectedEdge?.id === edge.id;
    const lineColor = active ? "primary" : `${edge.color}@0.75`;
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
        /* @__PURE__ */ jsx8(
          Box5,
          {
            position: "absolute",
            left,
            top,
            width,
            height,
            background: lineColor,
            zIndex: z,
            pointerEvents: "none"
          },
          `el-${edge.id}-${i}`
        )
      );
    }
    const last = pts[pts.length - 1];
    if (last) {
      segs.push(
        /* @__PURE__ */ jsx8(
          Box5,
          {
            position: "absolute",
            left: sx(last.x) - 6,
            top: sy(last.y) - 11,
            zIndex: z + 1,
            pointerEvents: "none",
            children: /* @__PURE__ */ jsx8(Icon3, { name: "chevron-down", size: 14, color: lineColor })
          },
          `ea-${edge.id}`
        )
      );
    }
    return segs;
  };
  const renderEdgePill = (edge) => {
    const active = selectedEdge?.id === edge.id;
    const pillW = Math.max(74, sw(edge.pillW));
    const pillH = Math.max(22, sw(edge.pillH));
    const left = Math.round(sx(edge.pillX + edge.pillW / 2) - pillW / 2);
    const top = Math.round(sy(edge.pillY + edge.pillH / 2) - pillH / 2);
    return /* @__PURE__ */ jsxs8(
      Row6,
      {
        position: "absolute",
        left,
        top,
        width: pillW,
        height: pillH,
        zIndex: active ? 12 : 6,
        radius: "full",
        gap: 4,
        paddingX: 8,
        align: "center",
        justify: "center",
        background: active ? "primary" : "cardBg",
        hoverBackground: active ? "primary" : "accentSoft",
        border: 1,
        borderColor: active ? "primary" : `${edge.color}@0.6`,
        shadow: "sm",
        label: edge.pillLabel,
        onPress: () => setSelection({ kind: "edge", id: edge.id }),
        children: [
          /* @__PURE__ */ jsx8(
            Icon3,
            {
              name: "format-list-bulleted",
              size: 12,
              color: active ? "white" : edge.color
            }
          ),
          /* @__PURE__ */ jsx8(
            Text8,
            {
              text: edge.pillLabel,
              size: "xs",
              weight: "medium",
              color: active ? "white" : edge.color,
              maxLines: 1,
              wrap: false
            }
          )
        ]
      },
      `ep-${edge.id}`
    );
  };
  const renderNode = (node) => {
    const active = selectedNode?.id === node.id;
    const w = Math.max(92, sw(node.w));
    const h = Math.max(30, sw(node.h));
    const left = Math.round(sx(node.x + node.w / 2) - w / 2);
    const top = Math.round(sy(node.y + node.h / 2) - h / 2);
    const isEnding = node.kind === "ending";
    const isSave = node.kind === "save";
    const isEntry = node.kind === "entry";
    const bg = isEnding ? { light: `${node.color}@0.13`, dark: `${node.color}@0.22` } : isSave || isEntry ? "cardBg" : "chipBg";
    const borderCol = active ? "primary" : isEnding ? `${node.color}@0.45` : "cardBorder";
    const iconName = isSave ? "content-save-outline" : isEnding ? "trophy-outline" : isEntry ? "play" : "file-tree-outline";
    const iconColor = isEnding ? node.color : active ? "accent" : "textMuted";
    const textColor = isEnding ? { light: node.color, dark: "textStrong" } : "textStrong";
    return /* @__PURE__ */ jsxs8(
      Row6,
      {
        position: "absolute",
        left,
        top,
        width: w,
        height: h,
        zIndex: active ? 14 : 8,
        radius: isEnding ? 14 : 999,
        gap: 6,
        paddingX: 12,
        align: "center",
        justify: "center",
        background: bg,
        hoverBackground: isEnding ? { light: `${node.color}@0.2`, dark: `${node.color}@0.3` } : "chipBg",
        border: active ? 2 : 1,
        borderColor: borderCol,
        shadow: "sm",
        label: node.label,
        onPress: () => setSelection({ kind: "node", id: node.id }),
        children: [
          /* @__PURE__ */ jsx8(Icon3, { name: iconName, size: 14, color: iconColor }),
          /* @__PURE__ */ jsx8(
            Text8,
            {
              text: node.label,
              size: "xs",
              weight: isEnding || isSave ? "semibold" : "medium",
              color: textColor,
              maxLines: 1,
              wrap: false
            }
          )
        ]
      },
      `fn-${node.id}`
    );
  };
  const renderInspectorStep = (step, idx, choiceNum) => {
    const key = `ins-st-${idx}`;
    if (step.step_type === "heading") {
      const t2 = resolveText(step.text, step.localized, langMode);
      if (!t2.primary) return null;
      return /* @__PURE__ */ jsxs8(Row6, { gap: 4, align: "center", width: "full", marginTop: idx > 0 ? 4 : 0, children: [
        /* @__PURE__ */ jsx8(Icon3, { name: "bookmark-outline", size: 12, tone: "muted" }),
        /* @__PURE__ */ jsx8(Text8, { text: formatInlineBilingual(t2), size: "xs", weight: "semibold", tone: "muted" })
      ] }, key);
    }
    if (step.step_type === "choice") {
      const t2 = resolveText(step.text, step.localized, langMode);
      return /* @__PURE__ */ jsxs8(Row6, { gap: 6, align: "start", width: "full", children: [
        /* @__PURE__ */ jsx8(
          Box5,
          {
            minWidth: 20,
            paddingX: 4,
            paddingY: 1,
            radius: "full",
            background: "chipBg",
            align: "center",
            shrink: 0,
            children: /* @__PURE__ */ jsx8(Text8, { text: String(choiceNum), size: "xs", weight: "medium", tone: "muted", wrap: false })
          }
        ),
        /* @__PURE__ */ jsxs8(Column8, { grow: 1, basis: 0, minWidth: 0, gap: 1, children: [
          /* @__PURE__ */ jsx8(Text8, { text: t2.primary, size: "xs", weight: "medium", tone: "strong", selectable: true }),
          t2.secondary ? /* @__PURE__ */ jsx8(Text8, { text: `(${t2.secondary})`, size: "xs", tone: "faint", selectable: true }) : null
        ] })
      ] }, key);
    }
    const t = resolveText(step.text, step.localized, langMode);
    if (!t.primary) return null;
    const isNote = step.step_type === "note";
    return /* @__PURE__ */ jsxs8(Row6, { gap: 6, align: "start", width: "full", children: [
      /* @__PURE__ */ jsx8(
        Icon3,
        {
          name: isNote ? "information-outline" : "gamepad-variant-outline",
          size: 13,
          tone: isNote ? "muted" : "warning"
        }
      ),
      /* @__PURE__ */ jsxs8(Column8, { grow: 1, basis: 0, minWidth: 0, gap: 1, children: [
        /* @__PURE__ */ jsx8(Text8, { text: t.primary, size: "xs", tone: isNote ? "muted" : "default", selectable: true }),
        t.secondary ? /* @__PURE__ */ jsx8(Text8, { text: `(${t.secondary})`, size: "xs", tone: "faint", selectable: true }) : null
      ] })
    ] }, key);
  };
  const renderInspector = () => {
    if (selectedEdge) {
      const fromNode = graph.nodeMap.get(selectedEdge.fromId);
      const toNode = graph.nodeMap.get(selectedEdge.toId);
      const steps = selectedEdge.steps || [];
      const shown = steps.slice(0, stepLimit);
      const remaining = steps.length - shown.length;
      const reqNames = selectedEdge.requiresEndingKeys.map((rk) => {
        const e = index.endingMap.get(rk);
        return e ? resolveText(e.name, e.localized, langMode).primary : rk;
      }).filter(Boolean);
      const condText = selectedEdge.condition ? formatInlineBilingual(resolveText(selectedEdge.condition, selectedEdge.conditionLocalized, langMode)) : "";
      let choiceSeq = 0;
      return /* @__PURE__ */ jsxs8(Column8, { k: `ins-edge-${selectedEdge.id}`, gap: 12, width: "full", children: [
        /* @__PURE__ */ jsx8(
          Text8,
          {
            text: `${fromNode?.label || ""} \u2192 ${toNode?.label || ""}`,
            size: "xs",
            weight: "semibold",
            tone: "muted"
          }
        ),
        condText || reqNames.length > 0 ? /* @__PURE__ */ jsxs8(
          Column8,
          {
            gap: 4,
            width: "full",
            padding: 10,
            radius: 10,
            background: { light: "#fef3c7", dark: "#78350f@0.32" },
            children: [
              /* @__PURE__ */ jsx8(Text8, { text: "\u524D\u7F6E\u6761\u4EF6", size: "xs", weight: "semibold", tone: "warning" }),
              condText ? /* @__PURE__ */ jsx8(Text8, { text: condText, size: "xs", tone: "default" }) : null,
              reqNames.length > 0 ? /* @__PURE__ */ jsx8(Text8, { text: `\u9700\u5148\u770B\u8FC7\uFF1A${reqNames.join("\u3001")}`, size: "xs", tone: "muted" }) : null
            ]
          }
        ) : null,
        shown.length === 0 ? /* @__PURE__ */ jsx8(Text8, { text: "\u8FD9\u4E00\u6BB5\u6CA1\u6709\u989D\u5916\u9009\u9879\uFF0C\u76F4\u63A5\u63A8\u8FDB\u5373\u53EF\u3002", size: "xs", tone: "muted" }) : /* @__PURE__ */ jsx8(Column8, { gap: 8, width: "full", children: shown.map((st, i) => {
          if (st.step_type === "heading") choiceSeq = 0;
          if (st.step_type === "choice") choiceSeq += 1;
          return renderInspectorStep(st, i, choiceSeq);
        }) }),
        remaining > 0 ? /* @__PURE__ */ jsx8(
          TextLink,
          {
            k: "ins-more",
            text: `\u5C55\u5F00\u66F4\u591A\uFF08\u8FD8\u6709 ${remaining} \u9879\uFF09`,
            onPress: () => setStepLimit((n) => n + INSPECTOR_STEP_CHUNK)
          }
        ) : null,
        /* @__PURE__ */ jsx8(Box5, { marginTop: 4, width: "full", children: /* @__PURE__ */ jsx8(
          Button3,
          {
            k: "ins-jump",
            label: "\u5728\u8DEF\u7EBF\u5217\u8868\u4E2D\u67E5\u770B",
            icon: "format-list-bulleted",
            variant: "secondary",
            size: "sm",
            onPress: () => onJumpToSegment(selectedEdge.routeKey, selectedEdge.segmentKey)
          }
        ) })
      ] });
    }
    if (selectedNode) {
      const incoming = renderEdges.filter((e) => e.toId === selectedNode.id);
      const outgoing = renderEdges.filter((e) => e.fromId === selectedNode.id);
      const endTag = endingTagText(selectedNode.ending);
      return /* @__PURE__ */ jsxs8(Column8, { k: `ins-node-${selectedNode.id}`, gap: 12, width: "full", children: [
        /* @__PURE__ */ jsxs8(Column8, { gap: 4, width: "full", children: [
          /* @__PURE__ */ jsxs8(Row6, { gap: 6, align: "center", wrap: true, children: [
            /* @__PURE__ */ jsx8(Text8, { text: selectedNode.label, size: "sm", weight: "bold", tone: "strong" }),
            endTag ? /* @__PURE__ */ jsx8(Badge2, { label: endTag, tone: endingTone(selectedNode.ending) }) : null
          ] }),
          selectedNode.sublabel ? /* @__PURE__ */ jsx8(Text8, { text: selectedNode.sublabel, size: "xs", tone: "faint" }) : null
        ] }),
        /* @__PURE__ */ jsx8(Divider3, { subtle: true }),
        incoming.length > 0 ? /* @__PURE__ */ jsxs8(Column8, { gap: 8, width: "full", children: [
          /* @__PURE__ */ jsx8(Text8, { text: `\u5230\u8FBE\u6B64\u8282\u70B9\uFF08${incoming.length}\uFF09`, size: "xs", weight: "semibold", tone: "muted" }),
          incoming.map((e) => {
            const from = graph.nodeMap.get(e.fromId);
            return /* @__PURE__ */ jsxs8(
              Row6,
              {
                width: "full",
                justify: "between",
                align: "center",
                gap: 6,
                paddingX: 10,
                paddingY: 8,
                radius: 8,
                background: "chipBg",
                hoverBackground: "accentSoft",
                onPress: () => setSelection({ kind: "edge", id: e.id }),
                children: [
                  /* @__PURE__ */ jsx8(Text8, { text: `\u6765\u81EA ${from?.label || ""}`, size: "xs", tone: "default", maxLines: 1 }),
                  /* @__PURE__ */ jsx8(Text8, { text: e.pillLabel, size: "xs", tone: "accent", wrap: false })
                ]
              },
              `in-${e.id}`
            );
          })
        ] }) : null,
        outgoing.length > 0 ? /* @__PURE__ */ jsxs8(Column8, { gap: 8, width: "full", children: [
          /* @__PURE__ */ jsx8(Text8, { text: `\u63A5\u4E0B\u6765\u7684\u53BB\u5411\uFF08${outgoing.length}\uFF09`, size: "xs", weight: "semibold", tone: "muted" }),
          outgoing.map((e) => {
            const to = graph.nodeMap.get(e.toId);
            return /* @__PURE__ */ jsxs8(
              Row6,
              {
                width: "full",
                justify: "between",
                align: "center",
                gap: 6,
                paddingX: 10,
                paddingY: 8,
                radius: 8,
                background: "chipBg",
                hoverBackground: "accentSoft",
                onPress: () => setSelection({ kind: "edge", id: e.id }),
                children: [
                  /* @__PURE__ */ jsx8(Text8, { text: `\u524D\u5F80 ${to?.label || ""}`, size: "xs", tone: "default", maxLines: 1 }),
                  /* @__PURE__ */ jsx8(Text8, { text: e.pillLabel, size: "xs", tone: "accent", wrap: false })
                ]
              },
              `out-${e.id}`
            );
          })
        ] }) : null
      ] });
    }
    return /* @__PURE__ */ jsxs8(
      Column8,
      {
        k: "ins-placeholder",
        width: "full",
        height: CANVAS_H - 32,
        justify: "center",
        align: "center",
        gap: 10,
        paddingX: 8,
        children: [
          /* @__PURE__ */ jsx8(Icon3, { name: "file-tree-outline", size: 28, tone: "faint" }),
          /* @__PURE__ */ jsx8(Text8, { text: "\u9009\u62E9\u8FDE\u7EBF\u6216\u8282\u70B9", size: "sm", weight: "medium", tone: "muted" }),
          /* @__PURE__ */ jsx8(
            Text8,
            {
              text: "\u70B9\u51FB\u8FDE\u7EBF\u4E0A\u7684\u300CN \u4E2A\u9009\u9879\u300D\u67E5\u770B\u8BE5\u6BB5\u8981\u9009\u7684\u9009\u9879\uFF1B\u70B9\u51FB\u5B58\u6863\u6216\u7ED3\u5C40\uFF0C\u67E5\u770B\u5230\u8FBE\u65B9\u5F0F\u4E0E\u540E\u7EED\u53BB\u5411\u3002",
              size: "xs",
              tone: "faint"
            }
          ),
          truncated ? /* @__PURE__ */ jsx8(
            Text8,
            {
              text: `\u63D0\u793A\uFF1A\u5168\u8DEF\u7EBF\u56FE\u5206\u652F\u8F83\u591A\uFF0C\u5F53\u524D\u4EC5\u5C55\u793A\u524D ${MAX_FLOW_EDGES} \u6761\u5206\u652F\uFF1B\u5173\u95ED\u300C\u663E\u793A\u5168\u90E8\u8DEF\u7EBF\u300D\u53EF\u67E5\u770B\u5355\u89D2\u8272\u5B8C\u6574\u6D41\u7A0B\u3002`,
              size: "xs",
              tone: "warning"
            }
          ) : null
        ]
      }
    );
  };
  return /* @__PURE__ */ jsxs8(
    Row6,
    {
      k,
      width: "full",
      radius: 14,
      background: "cardBg",
      border: 1,
      borderColor: "cardBorder",
      clip: true,
      align: "stretch",
      children: [
        /* @__PURE__ */ jsxs8(
          Stack,
          {
            k: `${k}-canvas`,
            grow: 1,
            basis: 0,
            minWidth: 0,
            height: CANVAS_H,
            background: { light: "#f8f9fc", dark: "#13141a" },
            clip: true,
            onWheel: handleWheel,
            children: [
              /* @__PURE__ */ jsx8(
                Box5,
                {
                  k: `${k}-pan-bg`,
                  position: "absolute",
                  inset: 0,
                  zIndex: 0,
                  onPan: (ev) => {
                    setPanX((x) => Math.round(x + ev.dx));
                    setPanY((y) => Math.round(y + ev.dy));
                  }
                }
              ),
              renderEdges.flatMap(renderEdgeLines),
              renderEdges.map(renderEdgePill),
              renderNodes.map(renderNode),
              /* @__PURE__ */ jsxs8(
                Column8,
                {
                  k: `${k}-controls`,
                  position: "absolute",
                  top: 10,
                  right: 10,
                  zIndex: 20,
                  gap: 4,
                  padding: 4,
                  radius: 12,
                  background: "cardBg",
                  border: 1,
                  borderColor: "cardBorder",
                  shadow: "sm",
                  align: "center",
                  children: [
                    /* @__PURE__ */ jsx8(
                      IconButton2,
                      {
                        k: `${k}-zoom-in`,
                        icon: "magnify-plus-outline",
                        size: "sm",
                        label: "\u653E\u5927",
                        disabled: zoom >= MAX_ZOOM,
                        onPress: () => setZoom((z) => clampZoom(z + 0.15))
                      }
                    ),
                    /* @__PURE__ */ jsx8(
                      IconButton2,
                      {
                        k: `${k}-zoom-out`,
                        icon: "magnify-minus-outline",
                        size: "sm",
                        label: "\u7F29\u5C0F",
                        disabled: zoom <= MIN_ZOOM,
                        onPress: () => setZoom((z) => clampZoom(z - 0.15))
                      }
                    ),
                    /* @__PURE__ */ jsx8(
                      IconButton2,
                      {
                        k: `${k}-reset`,
                        icon: "refresh",
                        size: "sm",
                        label: "\u91CD\u7F6E\u89C6\u56FE",
                        onPress: resetView
                      }
                    )
                  ]
                }
              ),
              /* @__PURE__ */ jsx8(
                Box5,
                {
                  k: `${k}-hint`,
                  position: "absolute",
                  bottom: 10,
                  left: 12,
                  zIndex: 18,
                  pointerEvents: "none",
                  children: /* @__PURE__ */ jsx8(
                    Text8,
                    {
                      text: "\u6EDA\u8F6E\u7F29\u653E \xB7 \u62D6\u62FD\u7A7A\u767D\u5E73\u79FB \xB7 \u70B9\u51FB\u300CN \u4E2A\u9009\u9879\u300D\u6216\u5B58\u6863\u3001\u7ED3\u5C40\u67E5\u770B\u8BE6\u60C5",
                      size: "xs",
                      tone: "faint"
                    }
                  )
                }
              )
            ]
          }
        ),
        /* @__PURE__ */ jsx8(
          Column8,
          {
            k: `${k}-inspector`,
            width: 252,
            shrink: 0,
            height: CANVAS_H,
            borderLeft: true,
            borderColor: "divider",
            background: "cardBg",
            children: /* @__PURE__ */ jsx8(ScrollArea, { k: `${k}-ins-scroll`, height: CANVAS_H, padding: "lg", gap: "md", children: renderInspector() })
          }
        )
      ]
    }
  );
}

// lunabox-plugins/examples/kungal-detail/src/components/WalkthroughTab.tsx
import { jsx as jsx9, jsxs as jsxs9 } from "lunabox/jsx-runtime";
var STEP_PAGE_SIZE = 60;
var FLOW_CHAR_CARD_W = 108;
var FLOW_CHAR_AVATAR_H = 96;
function walkthroughOptionLabel(item, idx) {
  const parts = [];
  if (item.release?.display_name) parts.push(item.release.display_name);
  else parts.push(walkthroughSourceLabel(item.source, item.source_url));
  if (item.lang) parts.push(languageLabel(item.lang));
  if (Number(item.ending_count) > 0) parts.push(`${item.ending_count} \u7ED3\u5C40`);
  return parts.length > 0 ? parts.join(" \xB7 ") : `\u653B\u7565 ${idx + 1}`;
}
function segmentCountLabel(steps) {
  const choiceCount = steps.filter((s) => s.step_type === "choice").length;
  const actionCount = steps.filter((s) => s.step_type === "action").length;
  if (choiceCount > 0) return `${choiceCount} \u4E2A\u9009\u9879`;
  if (actionCount > 0) return `${actionCount} \u9879\u884C\u52A8`;
  return `${steps.length} \u6B65`;
}
function createWalkthroughTab(ctx, store) {
  return function WalkthroughTab({ game, blurNsfw }) {
    const state = store.useGameDetail(game);
    const work = state.detail;
    const gameId = game?.id ? String(game.id) : "";
    const workId = work?.id || state.workId || "";
    const order = langOrder(ctx.i18n.getLanguage());
    const cfg = store.getConfig();
    const listState = store.useWalkthroughList(workId);
    const [selectedWtId, setSelectedWtId] = useState6("");
    const activeWtSummary = listState.items.find((it) => it.id === selectedWtId) || listState.items[0] || null;
    const activeWtId = activeWtSummary?.id || "";
    const wtState = store.useWalkthrough(activeWtId);
    const [viewMode, setViewMode] = useState6("character");
    const [langMode, setLangMode] = useState6("bilingual");
    const [selectedRoute, setSelectedRoute] = useState6("");
    const [selectedSegKey, setSelectedSegKey] = useState6("");
    const [selectedSection, setSelectedSection] = useState6(ALL_SECTIONS_KEY);
    const [showAllRoutes, setShowAllRoutes] = useState6(false);
    const [choicesOnly, setChoicesOnly] = useState6(false);
    const [focusedOrderSeg, setFocusedOrderSeg] = useState6("");
    const [stepLimits, setStepLimits] = useState6({});
    const [revealedChars, setRevealedChars] = useState6({});
    useEffect6(() => {
      setSelectedWtId("");
      setSelectedRoute("");
      setSelectedSegKey("");
      setSelectedSection(ALL_SECTIONS_KEY);
      setShowAllRoutes(false);
      setFocusedOrderSeg("");
      setStepLimits({});
      setRevealedChars({});
    }, [gameId, workId]);
    useEffect6(() => {
      setSelectedRoute("");
      setSelectedSegKey("");
      setSelectedSection(ALL_SECTIONS_KEY);
      setShowAllRoutes(false);
      setFocusedOrderSeg("");
      setStepLimits({});
    }, [activeWtId]);
    if (!work) {
      return /* @__PURE__ */ jsx9(StatusView, { k: "wt", state, store, game, what: "\u653B\u7565" });
    }
    const handleRefresh = () => {
      if (!workId) return;
      void store.loadWalkthroughList(workId, { force: true });
      if (activeWtId) void store.loadWalkthrough(activeWtId, { force: true });
    };
    if (listState.status === "loading" || listState.status === "idle") {
      return /* @__PURE__ */ jsxs9(Column9, { k: `wt-loading-${workId}`, gap: "md", width: "full", children: [
        /* @__PURE__ */ jsx9(SectionTitle, { k: "wt-title-loading", title: "\u6E38\u620F\u653B\u7565" }),
        /* @__PURE__ */ jsx9(Text9, { text: "\u6B63\u5728\u4ECE\u9CB2 Galgame \u52A0\u8F7D\u653B\u7565\u2026", size: "sm", tone: "muted" }),
        /* @__PURE__ */ jsx9(Skeleton4, { lines: 6, height: 16 })
      ] });
    }
    if (listState.status === "error" && listState.items.length === 0) {
      return /* @__PURE__ */ jsxs9(Column9, { k: `wt-err-${workId}`, gap: "md", width: "full", align: "center", children: [
        /* @__PURE__ */ jsx9(
          Empty2,
          {
            icon: "cloud-alert-outline",
            title: "\u83B7\u53D6\u9CB2 Galgame \u653B\u7565\u5931\u8D25",
            description: listState.error
          }
        ),
        /* @__PURE__ */ jsx9(
          Button4,
          {
            k: "wt-list-retry",
            label: "\u91CD\u8BD5",
            icon: "refresh",
            variant: "secondary",
            size: "sm",
            onPress: handleRefresh
          }
        )
      ] });
    }
    if (listState.items.length === 0) {
      return /* @__PURE__ */ jsxs9(Column9, { k: `wt-empty-${workId}`, gap: "md", width: "full", children: [
        /* @__PURE__ */ jsx9(
          SectionTitle,
          {
            k: "wt-title-empty",
            title: "\u6E38\u620F\u653B\u7565",
            extra: /* @__PURE__ */ jsx9(
              IconButton3,
              {
                k: "wt-empty-refresh",
                icon: "refresh",
                size: "sm",
                label: "\u91CD\u65B0\u68C0\u67E5\u653B\u7565",
                disabled: listState.refreshing,
                onPress: handleRefresh
              }
            )
          }
        ),
        /* @__PURE__ */ jsx9(
          Empty2,
          {
            icon: "text-box-search-outline",
            title: "\u6682\u65E0\u653B\u7565",
            description: "\u9CB2 Galgame \u6682\u672A\u6536\u5F55\u8FD9\u90E8\u4F5C\u54C1\u7684\u5206\u652F\u653B\u7565\u3002"
          }
        )
      ] });
    }
    const wt = wtState.detail;
    if (!wt) {
      if (wtState.status === "error") {
        return /* @__PURE__ */ jsxs9(Column9, { k: `wt-detail-err-${activeWtId}`, gap: "md", width: "full", align: "center", children: [
          /* @__PURE__ */ jsx9(
            Empty2,
            {
              icon: "cloud-alert-outline",
              title: "\u83B7\u53D6\u653B\u7565\u8BE6\u60C5\u5931\u8D25",
              description: wtState.error
            }
          ),
          /* @__PURE__ */ jsx9(
            Button4,
            {
              k: "wt-detail-retry",
              label: "\u91CD\u8BD5",
              icon: "refresh",
              variant: "secondary",
              size: "sm",
              onPress: () => store.loadWalkthrough(activeWtId, { force: true })
            }
          )
        ] });
      }
      return /* @__PURE__ */ jsxs9(Column9, { k: `wt-detail-loading-${activeWtId}`, gap: "md", width: "full", children: [
        /* @__PURE__ */ jsx9(SectionTitle, { k: "wt-title-detail-loading", title: "\u6E38\u620F\u653B\u7565" }),
        /* @__PURE__ */ jsx9(Text9, { text: "\u6B63\u5728\u52A0\u8F7D\u9009\u9879\u4E0E\u8DEF\u7EBF\u7ED3\u6784\u2026", size: "sm", tone: "muted" }),
        /* @__PURE__ */ jsx9(Skeleton4, { lines: 8, height: 16 })
      ] });
    }
    const chart = wt.chart || {};
    const index = buildChartIndex(wt, order);
    const hasChars = (wt.characters || []).length > 0;
    const effectiveView = !hasChars && viewMode === "character" ? "order" : viewMode;
    const hasTranslations = hasAnyLocalized(chart);
    const effectiveLang = hasTranslations ? langMode : "original";
    const workCharMap = /* @__PURE__ */ new Map();
    for (const wc of work.characters || []) {
      if (wc?.id) workCharMap.set(String(wc.id), wc);
    }
    const activeRoute = index.routes.find((r) => r.key === selectedRoute) || index.routes[0];
    const sections = chart.sections || [];
    const allSegments = chart.segments || [];
    const activeSectionKey = selectedSection === ALL_SECTIONS_KEY || sections.some((s) => s.key === selectedSection) ? selectedSection : sections[0]?.key || ALL_SECTIONS_KEY;
    const effectiveSectionKey = effectiveView === "order" && activeSectionKey === ALL_SECTIONS_KEY && sections.length > 1 && allSegments.length > 8 ? sections[0].key : activeSectionKey;
    const orderSegments = effectiveSectionKey === ALL_SECTIONS_KEY ? allSegments : allSegments.filter((s) => s.section_key === effectiveSectionKey);
    const handleJumpFromFlowchart = (routeKey, segmentKey) => {
      if (hasChars && index.routeMap.has(routeKey)) {
        setViewMode("character");
        setSelectedRoute(routeKey);
        setSelectedSegKey(segmentKey);
      } else {
        setViewMode("order");
        const seg = allSegments.find((s) => s.key === segmentKey);
        if (seg?.section_key) setSelectedSection(seg.section_key);
        setFocusedOrderSeg(segmentKey);
      }
    };
    const renderStep = (step, idx, choiceNum, segKey) => {
      const k = `st-${segKey}-${idx}`;
      if (step.step_type === "heading") {
        const t2 = resolveText(step.text, step.localized, effectiveLang);
        if (!t2.primary) return null;
        return /* @__PURE__ */ jsxs9(Row7, { gap: 6, align: "center", width: "full", marginTop: idx > 0 ? 8 : 0, children: [
          /* @__PURE__ */ jsx9(Icon4, { name: "bookmark-outline", size: 14, tone: "muted" }),
          /* @__PURE__ */ jsxs9(Row7, { gap: 6, align: "center", wrap: true, grow: 1, basis: 0, minWidth: 0, children: [
            /* @__PURE__ */ jsx9(Text9, { text: t2.primary, size: "xs", weight: "semibold", tone: "strong", selectable: true }),
            t2.secondary ? /* @__PURE__ */ jsx9(Text9, { text: `(${t2.secondary})`, size: "xs", tone: "faint", selectable: true }) : null
          ] })
        ] }, k);
      }
      if (step.step_type === "save") {
        const sv = step.save_key ? index.saveMap.get(step.save_key) : void 0;
        const t2 = sv ? resolveText(sv.label, sv.localized, effectiveLang) : resolveText(step.text || step.save_key || "\u5B58\u6863\u70B9", step.localized, effectiveLang);
        return /* @__PURE__ */ jsxs9(
          Row7,
          {
            gap: 8,
            align: "center",
            width: "full",
            paddingX: 10,
            paddingY: 6,
            radius: 8,
            background: "accentSoft",
            children: [
              /* @__PURE__ */ jsx9(Icon4, { name: "content-save-outline", size: 14, color: "accentSoftText" }),
              /* @__PURE__ */ jsxs9(Row7, { gap: 6, align: "center", wrap: true, grow: 1, basis: 0, minWidth: 0, children: [
                /* @__PURE__ */ jsx9(
                  Text9,
                  {
                    text: `\u5728\u6B64\u5B58\u6863\uFF1A${t2.primary}`,
                    size: "xs",
                    weight: "semibold",
                    color: "accentSoftText",
                    selectable: true
                  }
                ),
                t2.secondary ? /* @__PURE__ */ jsx9(Text9, { text: `(${t2.secondary})`, size: "xs", tone: "muted", selectable: true }) : null
              ] })
            ]
          },
          k
        );
      }
      if (step.step_type === "choice") {
        const t2 = resolveText(step.text, step.localized, effectiveLang);
        const remark = step.remark ? resolveText(step.remark, step.remark_localized, effectiveLang) : null;
        const alts = (step.alternatives || []).map((a) => formatInlineBilingual(resolveText(a.text, a.localized, effectiveLang))).filter(Boolean);
        const extraLine = [
          alts.length > 0 ? `\u53EF\u9009\u66FF\u4EE3\uFF1A${alts.join(" / ")}` : "",
          remark?.primary ? `\u5907\u6CE8\uFF1A${formatInlineBilingual(remark)}` : ""
        ].filter(Boolean).join(" \xB7 ");
        return /* @__PURE__ */ jsxs9(Row7, { gap: 8, align: "start", width: "full", paddingY: 2, children: [
          /* @__PURE__ */ jsx9(
            Box6,
            {
              minWidth: 22,
              height: 22,
              paddingX: 5,
              radius: "full",
              background: "chipBg",
              align: "center",
              justify: "center",
              shrink: 0,
              children: /* @__PURE__ */ jsx9(Text9, { text: String(choiceNum), size: "xs", weight: "medium", tone: "muted", wrap: false })
            }
          ),
          /* @__PURE__ */ jsxs9(Column9, { grow: 1, basis: 0, minWidth: 0, gap: 2, children: [
            /* @__PURE__ */ jsxs9(Row7, { gap: 6, align: "center", wrap: true, children: [
              /* @__PURE__ */ jsx9(Text9, { text: t2.primary, size: "sm", weight: "medium", tone: "strong", selectable: true }),
              t2.secondary ? /* @__PURE__ */ jsx9(Text9, { text: `(${t2.secondary})`, size: "xs", tone: "muted", selectable: true }) : null,
              step.achievement ? /* @__PURE__ */ jsx9(Badge3, { label: "\u6210\u5C31", tone: "warning", icon: "trophy" }) : null
            ] }),
            extraLine ? /* @__PURE__ */ jsx9(Text9, { text: extraLine, size: "xs", tone: "faint", selectable: true }) : null
          ] })
        ] }, k);
      }
      if (step.step_type === "note") {
        const t2 = resolveText(step.text, step.localized, effectiveLang);
        if (!t2.primary) return null;
        return /* @__PURE__ */ jsxs9(Row7, { gap: 6, align: "start", width: "full", paddingY: 2, children: [
          /* @__PURE__ */ jsx9(Icon4, { name: "information-outline", size: 14, tone: "muted" }),
          /* @__PURE__ */ jsxs9(Row7, { gap: 6, align: "center", wrap: true, grow: 1, basis: 0, minWidth: 0, children: [
            /* @__PURE__ */ jsx9(Text9, { text: t2.primary, size: "xs", tone: "muted", selectable: true }),
            t2.secondary ? /* @__PURE__ */ jsx9(Text9, { text: `(${t2.secondary})`, size: "xs", tone: "faint", selectable: true }) : null
          ] })
        ] }, k);
      }
      const t = resolveText(step.text, step.localized, effectiveLang);
      if (!t.primary) return null;
      return /* @__PURE__ */ jsxs9(Row7, { gap: 8, align: "start", width: "full", paddingY: 2, children: [
        /* @__PURE__ */ jsx9(
          Box6,
          {
            width: 22,
            height: 22,
            radius: "full",
            background: { light: "#fef3c7", dark: "#78350f@0.38" },
            align: "center",
            justify: "center",
            shrink: 0,
            children: /* @__PURE__ */ jsx9(Icon4, { name: "gamepad-variant-outline", size: 13, tone: "warning" })
          }
        ),
        /* @__PURE__ */ jsxs9(Row7, { gap: 6, align: "center", wrap: true, grow: 1, basis: 0, minWidth: 0, children: [
          /* @__PURE__ */ jsx9(Text9, { text: t.primary, size: "sm", tone: "default", selectable: true }),
          t.secondary ? /* @__PURE__ */ jsx9(Text9, { text: `(${t.secondary})`, size: "xs", tone: "muted", selectable: true }) : null
        ] })
      ] }, k);
    };
    const renderSegmentDetail = (seg, routeColor, showSectionName) => {
      const fromType = seg.from_node?.node_type || "entry";
      const fromText = formatNodeLabel(index, fromType, seg.from_node?.key, effectiveLang);
      const toType = seg.to_node?.node_type || "open";
      const toText = formatNodeLabel(index, toType, seg.to_node?.key, effectiveLang);
      const targetEnding = toType === "ending" && seg.to_node?.key ? index.endingMap.get(seg.to_node.key) : void 0;
      const endTag = endingTagText(targetEnding);
      const sec = seg.section_key ? index.sectionMap.get(seg.section_key) : void 0;
      const secTitle = sec ? resolveText(sec.title, sec.localized, effectiveLang).primary : "";
      const rawSteps = seg.steps || [];
      const filteredSteps = choicesOnly ? rawSteps.filter((s) => s.step_type === "choice" || s.step_type === "save" || s.step_type === "heading") : rawSteps;
      const hiddenCount = rawSteps.length - filteredSteps.length;
      const limit = stepLimits[seg.key] || STEP_PAGE_SIZE;
      const shownSteps = filteredSteps.slice(0, limit);
      const remainingSteps = filteredSteps.length - shownSteps.length;
      const reqEndings = (seg.requires_ending_keys || []).map((rk) => {
        const e = index.endingMap.get(rk);
        return { key: rk, label: e ? resolveText(e.name, e.localized, effectiveLang).primary : rk };
      }).filter((r) => r.label);
      const condResolved = seg.condition ? resolveText(seg.condition, seg.condition_localized, effectiveLang) : null;
      const saveOriginKey = fromType === "save" && seg.from_node?.key ? index.saveOriginSection.get(seg.from_node.key) || "" : "";
      const saveOriginSec = saveOriginKey ? index.sectionMap.get(saveOriginKey) : void 0;
      const saveOriginTitle = saveOriginSec ? resolveText(saveOriginSec.title, saveOriginSec.localized, effectiveLang).primary : "";
      const fromLabel = fromType === "save" ? `\u8BFB\u53D6\u300C${fromText.primary}\u300D` : fromText.primary;
      let choiceSeq = 0;
      return /* @__PURE__ */ jsxs9(Row7, { gap: 14, align: "stretch", width: "full", children: [
        /* @__PURE__ */ jsx9(Box6, { width: 3, radius: "full", background: routeColor, shrink: 0 }),
        /* @__PURE__ */ jsxs9(Column9, { grow: 1, basis: 0, minWidth: 0, gap: 12, children: [
          /* @__PURE__ */ jsxs9(Row7, { gap: 8, align: "center", wrap: true, width: "full", children: [
            /* @__PURE__ */ jsxs9(
              Row7,
              {
                gap: 5,
                align: "center",
                paddingX: 10,
                paddingY: 4,
                radius: 8,
                background: fromType === "save" ? "accentSoft" : "chipBg",
                children: [
                  /* @__PURE__ */ jsx9(
                    Icon4,
                    {
                      name: fromType === "save" ? "content-save-outline" : "play",
                      size: 13,
                      color: fromType === "save" ? "accentSoftText" : "textMuted"
                    }
                  ),
                  /* @__PURE__ */ jsx9(
                    Text9,
                    {
                      text: fromLabel,
                      size: "xs",
                      weight: "semibold",
                      color: fromType === "save" ? "accentSoftText" : "textMuted",
                      wrap: false
                    }
                  )
                ]
              }
            ),
            /* @__PURE__ */ jsx9(Icon4, { name: "arrow-right", size: 14, tone: "faint" }),
            /* @__PURE__ */ jsxs9(
              Row7,
              {
                gap: 5,
                align: "center",
                paddingX: 10,
                paddingY: 4,
                radius: 8,
                background: targetEnding ? { light: `${routeColor}@0.13`, dark: `${routeColor}@0.24` } : "chipBg",
                children: [
                  /* @__PURE__ */ jsx9(
                    Icon4,
                    {
                      name: targetEnding ? "trophy-outline" : "file-tree-outline",
                      size: 13,
                      color: targetEnding ? routeColor : "textMuted"
                    }
                  ),
                  /* @__PURE__ */ jsx9(
                    Text9,
                    {
                      text: toText.primary,
                      size: "xs",
                      weight: "semibold",
                      color: targetEnding ? { light: routeColor, dark: "textStrong" } : "textStrong",
                      wrap: false
                    }
                  )
                ]
              }
            ),
            endTag ? /* @__PURE__ */ jsx9(Badge3, { label: endTag, tone: endingTone(targetEnding) }) : null,
            /* @__PURE__ */ jsx9(Text9, { text: segmentCountLabel(rawSteps), size: "xs", tone: "faint", wrap: false }),
            showSectionName && secTitle ? /* @__PURE__ */ jsx9(Text9, { text: `\xB7 ${secTitle}`, size: "xs", tone: "faint" }) : null
          ] }),
          condResolved?.primary || reqEndings.length > 0 ? /* @__PURE__ */ jsxs9(
            Column9,
            {
              gap: 6,
              width: "full",
              paddingX: 14,
              paddingY: 10,
              radius: 12,
              background: { light: "#fef6e0", dark: "#78350f@0.28" },
              border: 1,
              borderColor: { light: "#f59e0b@0.25", dark: "#f59e0b@0.3" },
              children: [
                /* @__PURE__ */ jsx9(Text9, { text: "\u524D\u7F6E\u6761\u4EF6", size: "xs", weight: "bold", tone: "warning" }),
                condResolved?.primary ? /* @__PURE__ */ jsxs9(Row7, { gap: 6, align: "center", wrap: true, children: [
                  /* @__PURE__ */ jsx9(Text9, { text: condResolved.primary, size: "xs", tone: "strong", selectable: true }),
                  condResolved.secondary ? /* @__PURE__ */ jsx9(Text9, { text: `(${condResolved.secondary})`, size: "xs", tone: "muted", selectable: true }) : null
                ] }) : null,
                reqEndings.length > 0 ? /* @__PURE__ */ jsxs9(Row7, { gap: 6, align: "center", wrap: true, children: [
                  /* @__PURE__ */ jsx9(Text9, { text: "\u9700\u5148\u770B\u8FC7", size: "xs", tone: "muted", wrap: false }),
                  reqEndings.map((re) => /* @__PURE__ */ jsx9(Badge3, { label: re.label, tone: "warning" }, `req-${re.key}`))
                ] }) : null
              ]
            }
          ) : null,
          saveOriginTitle && saveOriginKey !== seg.section_key ? /* @__PURE__ */ jsx9(
            Text9,
            {
              text: `\u5B58\u6863\u6765\u6E90\uFF1A\u300C${fromText.primary}\u300D\u4F4D\u4E8E\u300C${saveOriginTitle}\u300D\u5206\u652F\u4E2D`,
              size: "xs",
              tone: "faint"
            }
          ) : null,
          shownSteps.length === 0 ? /* @__PURE__ */ jsx9(
            Text9,
            {
              text: hiddenCount > 0 ? `\u672C\u6BB5\u6CA1\u6709\u9009\u9879\u6216\u5B58\u6863\u70B9\uFF08\u5DF2\u9690\u85CF ${hiddenCount} \u6761\u884C\u52A8/\u5907\u6CE8\uFF09\u3002` : "\u672C\u6BB5\u65E0\u989D\u5916\u9009\u9879\uFF0C\u76F4\u63A5\u63A8\u8FDB\u5373\u53EF\u3002",
              size: "xs",
              tone: "muted"
            }
          ) : /* @__PURE__ */ jsx9(Column9, { gap: 6, width: "full", children: shownSteps.map((st, i) => {
            if (st.step_type === "heading") choiceSeq = 0;
            if (st.step_type === "choice") choiceSeq += 1;
            return renderStep(st, i, choiceSeq, seg.key);
          }) }),
          remainingSteps > 0 ? /* @__PURE__ */ jsx9(
            TextLink,
            {
              k: `seg-more-${seg.key}`,
              text: `\u5C55\u5F00\u540E\u7EED\u6B65\u9AA4\uFF08\u8FD8\u6709 ${remainingSteps} \u9879\uFF09`,
              onPress: () => setStepLimits((prev) => ({
                ...prev,
                [seg.key]: (prev[seg.key] || STEP_PAGE_SIZE) + STEP_PAGE_SIZE
              }))
            }
          ) : null
        ] })
      ] }, `seg-detail-${seg.key}`);
    };
    const renderCharAvatar = (route, size, radius, fullWidth = false) => {
      const wc = route.characterId ? workCharMap.get(route.characterId) : void 0;
      const img = wc?.image || wc?.figure || null;
      const blurred = Boolean(blurNsfw) && isSensitive(img, Boolean(cfg.blurSuggestive)) && !revealedChars[route.key];
      if (img?.url) {
        return /* @__PURE__ */ jsx9(
          Image5,
          {
            k: `wt-av-${route.key}-${size}`,
            src: img.url,
            width: fullWidth ? "full" : size,
            height: size,
            radius,
            fit: "cover",
            blur: blurred,
            onPress: blurred ? () => setRevealedChars((prev) => ({ ...prev, [route.key]: true })) : void 0
          }
        );
      }
      return /* @__PURE__ */ jsx9(
        Column9,
        {
          k: `wt-avph-${route.key}-${size}`,
          width: fullWidth ? "full" : size,
          height: size,
          radius,
          background: "chipBg",
          align: "center",
          justify: "center",
          shrink: 0,
          children: /* @__PURE__ */ jsx9(
            Icon4,
            {
              name: route.isCommon ? "file-tree-outline" : "account",
              size: size > 40 ? 24 : 15,
              tone: "muted"
            }
          )
        }
      );
    };
    const sourceName2 = walkthroughSourceLabel(wt.source, wt.source_url);
    const metaNotice = [
      `\u6574\u7406\u81EA ${sourceName2}`,
      wt.source_author ? `\u4F5C\u8005 ${wt.source_author}` : "",
      wt.source_updated_on ? `\u539F\u9875\u66F4\u65B0\u4E8E ${wt.source_updated_on}` : "",
      wt.lang ? `\u539F\u6587\u8BED\u8A00\uFF1A${languageLabel(wt.lang)}` : "",
      hasTranslations ? "\u4E2D\u6587\u9009\u9879\u4E3A\u673A\u5668\u7FFB\u8BD1\uFF0C\u6E38\u620F\u5185\u4EE5\u539F\u6587\u4E3A\u51C6" : ""
    ].filter(Boolean).join(" \xB7 ");
    const legend = chart.legend || [];
    const viewItems = hasChars ? [
      { key: "character", label: "\u6309\u89D2\u8272" },
      { key: "order", label: "\u6309\u987A\u5E8F" },
      { key: "flowchart", label: "\u6D41\u7A0B\u56FE" }
    ] : [
      { key: "order", label: "\u6309\u987A\u5E8F" },
      { key: "flowchart", label: "\u6D41\u7A0B\u56FE" }
    ];
    const routeSegments = activeRoute?.segments || [];
    const activeCharSeg = routeSegments.find((s) => s.key === selectedSegKey) || routeSegments[0] || null;
    const orderTotalSteps = orderSegments.reduce((s, seg) => s + (seg.steps?.length || 0), 0);
    const orderAutoExpand = orderSegments.length <= 3 && orderTotalSteps <= 80;
    return /* @__PURE__ */ jsxs9(Column9, { k: `wt-${gameId}-${activeWtId}`, gap: 18, width: "full", children: [
      /* @__PURE__ */ jsx9(
        SectionTitle,
        {
          k: "wt-title",
          title: "\u6E38\u620F\u653B\u7565",
          extra: /* @__PURE__ */ jsxs9(Row7, { gap: 8, align: "center", children: [
            hasTranslations ? /* @__PURE__ */ jsx9(
              Segmented,
              {
                k: "wt-lang",
                value: effectiveLang,
                items: [
                  { key: "bilingual", label: "\u53CC\u8BED" },
                  { key: "original", label: "\u539F\u6587" },
                  { key: "zh", label: "\u4E2D\u6587" }
                ],
                onChange: setLangMode
              }
            ) : null,
            /* @__PURE__ */ jsx9(
              IconButton3,
              {
                k: "wt-refresh",
                icon: "refresh",
                size: "sm",
                label: wtState.refreshing ? "\u540C\u6B65\u4E2D\u2026" : "\u5237\u65B0\u653B\u7565",
                disabled: wtState.refreshing,
                onPress: handleRefresh
              }
            )
          ] })
        }
      ),
      listState.items.length > 1 ? /* @__PURE__ */ jsxs9(Row7, { k: "wt-picker", gap: 6, wrap: true, align: "center", width: "full", children: [
        /* @__PURE__ */ jsx9(Text9, { text: "\u5207\u6362\u653B\u7565", size: "xs", tone: "muted", wrap: false }),
        listState.items.map((it, i) => /* @__PURE__ */ jsx9(
          Chip,
          {
            k: `wt-pick-${it.id}`,
            text: walkthroughOptionLabel(it, i),
            tone: it.id === activeWtId ? "accent" : "neutral",
            onPress: () => setSelectedWtId(it.id)
          }
        ))
      ] }) : null,
      /* @__PURE__ */ jsxs9(
        Column9,
        {
          k: "wt-meta-card",
          gap: 10,
          width: "full",
          padding: 14,
          radius: 14,
          background: "cardBg",
          border: 1,
          borderColor: "cardBorder",
          children: [
            /* @__PURE__ */ jsxs9(Row7, { justify: "between", align: "center", wrap: true, gap: "sm", width: "full", children: [
              /* @__PURE__ */ jsxs9(Row7, { gap: 12, align: "center", wrap: true, children: [
                /* @__PURE__ */ jsxs9(Row7, { gap: 4, align: "center", children: [
                  /* @__PURE__ */ jsx9(Icon4, { name: "trophy-outline", size: 14, tone: "muted" }),
                  /* @__PURE__ */ jsx9(Text9, { text: `${wt.ending_count ?? (chart.endings?.length || 0)} \u4E2A\u7ED3\u5C40`, size: "xs", tone: "muted", wrap: false })
                ] }),
                /* @__PURE__ */ jsxs9(Row7, { gap: 4, align: "center", children: [
                  /* @__PURE__ */ jsx9(Icon4, { name: "content-save-outline", size: 14, tone: "muted" }),
                  /* @__PURE__ */ jsx9(Text9, { text: `${wt.save_count ?? (chart.saves?.length || 0)} \u4E2A\u5B58\u6863\u70B9`, size: "xs", tone: "muted", wrap: false })
                ] }),
                hasChars ? /* @__PURE__ */ jsxs9(Row7, { gap: 4, align: "center", children: [
                  /* @__PURE__ */ jsx9(Icon4, { name: "account", size: 14, tone: "muted" }),
                  /* @__PURE__ */ jsx9(Text9, { text: `${wt.characters.length} \u540D\u89D2\u8272`, size: "xs", tone: "muted", wrap: false })
                ] }) : null,
                /* @__PURE__ */ jsxs9(Row7, { gap: 4, align: "center", children: [
                  /* @__PURE__ */ jsx9(Icon4, { name: "file-tree-outline", size: 14, tone: "muted" }),
                  /* @__PURE__ */ jsx9(Text9, { text: `${wt.segment_count ?? allSegments.length} \u6BB5\u5206\u652F`, size: "xs", tone: "muted", wrap: false })
                ] })
              ] }),
              wt.source_url ? /* @__PURE__ */ jsx9(
                Button4,
                {
                  k: "wt-open-source",
                  label: "\u67E5\u770B\u539F\u653B\u7565\u9875\u9762",
                  icon: "open-in-new",
                  variant: "ghost",
                  size: "sm",
                  onPress: () => ctx.shell.openURL(wt.source_url)
                }
              ) : null
            ] }),
            metaNotice ? /* @__PURE__ */ jsx9(Text9, { text: metaNotice, size: "xs", tone: "faint" }) : null,
            legend.length > 0 ? /* @__PURE__ */ jsx9(Column9, { gap: 4, width: "full", padding: 10, radius: 10, background: "chipBg", children: legend.map((lg, i) => {
              const t = resolveText(lg.text, lg.localized, effectiveLang);
              return /* @__PURE__ */ jsxs9(Row7, { gap: 6, align: "start", width: "full", children: [
                /* @__PURE__ */ jsx9(Icon4, { name: "information-outline", size: 14, tone: "accent" }),
                /* @__PURE__ */ jsxs9(Column9, { grow: 1, basis: 0, minWidth: 0, gap: 1, children: [
                  /* @__PURE__ */ jsx9(Text9, { text: t.primary, size: "xs", tone: "default", selectable: true }),
                  t.secondary ? /* @__PURE__ */ jsx9(Text9, { text: t.secondary, size: "xs", tone: "muted", selectable: true }) : null
                ] })
              ] }, `lg-${i}`);
            }) }) : null
          ]
        }
      ),
      /* @__PURE__ */ jsxs9(Row7, { k: "wt-controls", justify: "between", align: "center", wrap: true, gap: "sm", width: "full", children: [
        /* @__PURE__ */ jsx9(
          Segmented,
          {
            k: "wt-view-mode",
            value: effectiveView,
            items: viewItems,
            onChange: setViewMode
          }
        ),
        /* @__PURE__ */ jsx9(Row7, { gap: 10, align: "center", children: effectiveView === "flowchart" && hasChars ? /* @__PURE__ */ jsxs9(Row7, { gap: 6, align: "center", children: [
          /* @__PURE__ */ jsx9(Switch, { checked: showAllRoutes, onChange: setShowAllRoutes }),
          /* @__PURE__ */ jsx9(Text9, { text: "\u663E\u793A\u5168\u90E8\u8DEF\u7EBF", size: "xs", tone: "muted", wrap: false })
        ] }) : effectiveView !== "flowchart" ? /* @__PURE__ */ jsx9(
          Chip,
          {
            k: "wt-choices-only",
            text: choicesOnly ? "\u4EC5\u770B\u9009\u9879\u4E0E\u5B58\u6863\uFF08\u5DF2\u5F00\u542F\uFF09" : "\u4EC5\u770B\u9009\u9879\u4E0E\u5B58\u6863",
            tone: choicesOnly ? "accent" : "neutral",
            onPress: () => setChoicesOnly(!choicesOnly)
          }
        ) : null })
      ] }),
      effectiveView === "character" ? /* @__PURE__ */ jsxs9(Row7, { k: "wt-char-view", gap: 16, align: "start", width: "full", children: [
        /* @__PURE__ */ jsx9(Column9, { k: "wt-char-sidebar", width: 168, shrink: 0, gap: 4, children: index.routes.map((route) => {
          const active = route.key === activeRoute?.key;
          return /* @__PURE__ */ jsxs9(
            Row7,
            {
              width: "full",
              gap: 8,
              align: "center",
              paddingX: 10,
              paddingY: 7,
              radius: 10,
              background: active ? "accentSoft" : "transparent",
              hoverBackground: active ? "accentSoft" : "chipBg",
              label: route.name,
              onPress: () => {
                setSelectedRoute(route.key);
                setSelectedSegKey("");
              },
              children: [
                renderCharAvatar(route, 28, "full"),
                /* @__PURE__ */ jsx9(Column9, { grow: 1, basis: 0, minWidth: 0, children: /* @__PURE__ */ jsx9(
                  Text9,
                  {
                    text: route.name,
                    size: "xs",
                    weight: active ? "semibold" : "medium",
                    color: active ? "accentSoftText" : "textStrong",
                    maxLines: 1
                  }
                ) }),
                /* @__PURE__ */ jsx9(Box6, { width: 7, height: 7, radius: "full", background: route.color, shrink: 0 })
              ]
            },
            `cnav-${route.key}`
          );
        }) }),
        /* @__PURE__ */ jsxs9(Column9, { k: "wt-char-content", grow: 1, basis: 0, minWidth: 0, gap: 16, children: [
          routeSegments.length > 1 ? /* @__PURE__ */ jsxs9(
            Column9,
            {
              k: "wt-seg-index",
              width: "full",
              gap: 4,
              padding: 12,
              radius: 12,
              background: "cardBg",
              border: 1,
              borderColor: "cardBorder",
              children: [
                /* @__PURE__ */ jsx9(
                  Text9,
                  {
                    text: `\u672C\u8DEF\u7EBF\u5206 ${routeSegments.length} \u6BB5\uFF0C\u70B9\u51FB\u5207\u6362\u5230\u5BF9\u5E94\u6BB5\u843D`,
                    size: "xs",
                    tone: "muted",
                    marginBottom: 4
                  }
                ),
                routeSegments.map((seg, i) => {
                  const active = seg.key === activeCharSeg?.key;
                  const fromT = formatNodeLabel(index, seg.from_node?.node_type || "entry", seg.from_node?.key, effectiveLang);
                  const toT = formatNodeLabel(index, seg.to_node?.node_type || "open", seg.to_node?.key, effectiveLang);
                  return /* @__PURE__ */ jsxs9(
                    Row7,
                    {
                      width: "full",
                      justify: "between",
                      align: "center",
                      gap: 8,
                      paddingX: 10,
                      paddingY: 6,
                      radius: 8,
                      background: active ? "accentSoft" : "transparent",
                      hoverBackground: active ? "accentSoft" : "chipBg",
                      label: `${fromT.primary} \u2192 ${toT.primary}`,
                      onPress: () => setSelectedSegKey(seg.key),
                      children: [
                        /* @__PURE__ */ jsxs9(Row7, { gap: 8, align: "center", grow: 1, basis: 0, minWidth: 0, children: [
                          /* @__PURE__ */ jsx9(
                            Text9,
                            {
                              text: String(i + 1),
                              size: "xs",
                              weight: "semibold",
                              color: active ? "accentSoftText" : "textFaint",
                              wrap: false
                            }
                          ),
                          /* @__PURE__ */ jsx9(
                            Text9,
                            {
                              text: `${fromT.primary} \u2192 ${toT.primary}`,
                              size: "xs",
                              weight: active ? "semibold" : "medium",
                              color: active ? "accentSoftText" : "textStrong",
                              maxLines: 1
                            }
                          )
                        ] }),
                        /* @__PURE__ */ jsx9(
                          Text9,
                          {
                            text: segmentCountLabel(seg.steps || []),
                            size: "xs",
                            color: active ? "accentSoftText" : "textFaint",
                            wrap: false
                          }
                        )
                      ]
                    },
                    `sidx-${seg.key}`
                  );
                })
              ]
            }
          ) : null,
          activeCharSeg ? renderSegmentDetail(activeCharSeg, activeRoute?.color || "#64748b", true) : /* @__PURE__ */ jsx9(Text9, { text: "\u8BE5\u89D2\u8272\u8DEF\u7EBF\u4E0B\u6682\u65E0\u653B\u7565\u5206\u652F\u3002", size: "sm", tone: "muted" })
        ] })
      ] }) : null,
      effectiveView === "order" ? /* @__PURE__ */ jsxs9(Column9, { k: "wt-order-view", gap: 14, width: "full", children: [
        sections.length > 1 ? /* @__PURE__ */ jsxs9(Row7, { k: "wt-sections", gap: 6, wrap: true, width: "full", children: [
          allSegments.length <= 8 ? /* @__PURE__ */ jsx9(
            Chip,
            {
              k: "wt-sec-all",
              text: "\u5168\u90E8\u7AE0\u8282",
              count: String(allSegments.length),
              tone: effectiveSectionKey === ALL_SECTIONS_KEY ? "accent" : "neutral",
              onPress: () => setSelectedSection(ALL_SECTIONS_KEY)
            }
          ) : null,
          sections.map((sec) => {
            const segCount = allSegments.filter((s) => s.section_key === sec.key).length;
            const title = resolveText(sec.title, sec.localized, effectiveLang).primary || sec.key;
            return /* @__PURE__ */ jsx9(
              Chip,
              {
                k: `wt-sec-${sec.key}`,
                text: title,
                count: String(segCount),
                tone: effectiveSectionKey === sec.key ? "accent" : "neutral",
                onPress: () => setSelectedSection(sec.key)
              }
            );
          })
        ] }) : null,
        orderSegments.length === 0 ? /* @__PURE__ */ jsx9(Text9, { text: "\u8BE5\u7AE0\u8282\u4E0B\u6682\u65E0\u653B\u7565\u5206\u652F\u3002", size: "sm", tone: "muted" }) : /* @__PURE__ */ jsx9(Column9, { k: "wt-order-segs", gap: 12, width: "full", children: orderSegments.map((seg, i) => {
          const rKey = index.segmentRouteMap.get(seg.key) || "";
          const rColor = index.routeMap.get(rKey)?.color || "#64748b";
          const fromT = formatNodeLabel(index, seg.from_node?.node_type || "entry", seg.from_node?.key, effectiveLang);
          const toT = formatNodeLabel(index, seg.to_node?.node_type || "open", seg.to_node?.key, effectiveLang);
          const isEnding = seg.to_node?.node_type === "ending";
          const focused = seg.key === focusedOrderSeg;
          const segKey = `oseg-${wt.id}-${seg.key}${focused ? "-focus" : ""}`;
          return /* @__PURE__ */ jsx9(
            Collapsible,
            {
              k: segKey,
              title: `${fromT.primary} \u2192 ${toT.primary}  \xB7  ${segmentCountLabel(seg.steps || [])}`,
              icon: isEnding ? "trophy-outline" : "file-tree-outline",
              defaultOpen: focused || orderAutoExpand || i === 0,
              children: renderSegmentDetail(seg, rColor, false)
            },
            segKey
          );
        }) })
      ] }) : null,
      effectiveView === "flowchart" ? /* @__PURE__ */ jsxs9(Column9, { k: "wt-flow-view", gap: 14, width: "full", children: [
        hasChars && !showAllRoutes ? /* @__PURE__ */ jsx9(Row7, { k: "wt-flow-chars", gap: 10, wrap: true, width: "full", children: index.routes.map((route) => {
          const active = route.key === activeRoute?.key;
          return /* @__PURE__ */ jsxs9(
            Column9,
            {
              width: FLOW_CHAR_CARD_W,
              gap: 5,
              padding: 7,
              radius: 14,
              background: active ? "accentSoft" : "cardBg",
              border: active ? 2 : 1,
              borderColor: active ? "accent" : "cardBorder",
              hoverBackground: active ? "accentSoft" : "chipBg",
              label: route.name,
              onPress: () => setSelectedRoute(route.key),
              children: [
                renderCharAvatar(route, FLOW_CHAR_AVATAR_H, 10, true),
                /* @__PURE__ */ jsxs9(Row7, { gap: 5, align: "center", width: "full", children: [
                  /* @__PURE__ */ jsx9(Box6, { width: 6, height: 6, radius: "full", background: route.color, shrink: 0 }),
                  /* @__PURE__ */ jsx9(Column9, { grow: 1, basis: 0, minWidth: 0, children: /* @__PURE__ */ jsx9(
                    Text9,
                    {
                      text: route.name,
                      size: "xs",
                      weight: "semibold",
                      color: active ? "accentSoftText" : "textStrong",
                      maxLines: 1
                    }
                  ) })
                ] }),
                /* @__PURE__ */ jsx9(
                  Text9,
                  {
                    text: `${route.endings.length} \u4E2A\u7ED3\u5C40 \xB7 ${route.segments.length} \u6BB5`,
                    size: "xs",
                    tone: "muted",
                    maxLines: 1
                  }
                )
              ]
            },
            `froute-${route.key}`
          );
        }) }) : null,
        /* @__PURE__ */ jsx9(
          WalkthroughFlowchart,
          {
            k: `wt-fc-${activeWtId}-${showAllRoutes ? "all" : activeRoute?.key || ""}`,
            wt,
            index,
            routeKey: activeRoute?.key || null,
            showAllRoutes,
            langMode: effectiveLang,
            onJumpToSegment: handleJumpFromFlowchart
          }
        )
      ] }) : null
    ] });
  };
}

// lunabox-plugins/examples/kungal-detail/src/db.ts
function createCacheDB(ctx) {
  let ready = null;
  function ensure() {
    if (!ready) {
      ready = ctx.db.transaction([
        {
          sql: `CREATE TABLE IF NOT EXISTS api_cache (
              cache_key TEXT PRIMARY KEY,
              payload TEXT NOT NULL,
              fetched_at INTEGER NOT NULL
            )`
        },
        {
          sql: `CREATE TABLE IF NOT EXISTS game_bindings (
              local_game_id TEXT PRIMARY KEY,
              work_id TEXT NOT NULL,
              manual INTEGER NOT NULL DEFAULT 0,
              matched_title TEXT NOT NULL DEFAULT '',
              updated_at INTEGER NOT NULL
            )`
        }
      ]).catch((err) => {
        ready = null;
        ctx.logger.error("\u521D\u59CB\u5316\u9CB2 Galgame \u7F13\u5B58\u6570\u636E\u5E93\u5931\u8D25:", err);
        throw err;
      });
    }
    return ready;
  }
  async function readCache(key) {
    await ensure();
    const row = await ctx.db.queryOne(
      "SELECT payload, fetched_at FROM api_cache WHERE cache_key = ?",
      [key]
    );
    if (!row?.payload) return null;
    try {
      return { value: JSON.parse(String(row.payload)), fetchedAt: Number(row.fetched_at || 0) };
    } catch {
      return null;
    }
  }
  async function writeCache(key, value) {
    await ensure();
    const now = Date.now();
    await ctx.db.exec(
      `INSERT INTO api_cache (cache_key, payload, fetched_at) VALUES (?, ?, ?)
       ON CONFLICT(cache_key) DO UPDATE SET payload = excluded.payload, fetched_at = excluded.fetched_at`,
      [key, JSON.stringify(value), now]
    );
    return now;
  }
  async function readBinding(localGameId) {
    await ensure();
    const row = await ctx.db.queryOne("SELECT work_id, manual, matched_title, updated_at FROM game_bindings WHERE local_game_id = ?", [
      localGameId
    ]);
    if (!row) return null;
    return {
      workId: String(row.work_id || ""),
      manual: Number(row.manual || 0) === 1,
      matchedTitle: String(row.matched_title || ""),
      updatedAt: Number(row.updated_at || 0)
    };
  }
  async function writeBinding(localGameId, workId, manual, title) {
    await ensure();
    await ctx.db.exec(
      `INSERT INTO game_bindings (local_game_id, work_id, manual, matched_title, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(local_game_id) DO UPDATE SET
         work_id = excluded.work_id,
         manual = excluded.manual,
         matched_title = excluded.matched_title,
         updated_at = excluded.updated_at`,
      [localGameId, workId || "", manual ? 1 : 0, title || "", Date.now()]
    );
  }
  async function deleteBinding(localGameId) {
    await ensure();
    await ctx.db.exec("DELETE FROM game_bindings WHERE local_game_id = ?", [localGameId]);
  }
  return { readCache, writeCache, readBinding, writeBinding, deleteBinding };
}

// lunabox-plugins/examples/kungal-detail/src/store.ts
import { useEffect as useEffect7, useState as useState7 } from "lunabox";
var NEGATIVE_CACHE_MS = 6 * 60 * 60 * 1e3;
function emptyEntry() {
  return {
    status: "idle",
    workId: "",
    sourceSig: "",
    detail: null,
    fetchedAt: 0,
    refreshing: false,
    error: ""
  };
}
function emptyWalkthroughList() {
  return {
    status: "idle",
    items: [],
    fetchedAt: 0,
    refreshing: false,
    error: ""
  };
}
function emptyWalkthroughDetail() {
  return {
    status: "idle",
    detail: null,
    fetchedAt: 0,
    refreshing: false,
    error: ""
  };
}
function createDetailStore(ctx, db, api) {
  const entries = /* @__PURE__ */ new Map();
  const inflight = /* @__PURE__ */ new Map();
  const series = /* @__PURE__ */ new Map();
  const wtLists = /* @__PURE__ */ new Map();
  const wtListInflight = /* @__PURE__ */ new Map();
  const wtDetails = /* @__PURE__ */ new Map();
  const wtDetailInflight = /* @__PURE__ */ new Map();
  const listeners = /* @__PURE__ */ new Set();
  const getConfig = () => ctx.config.get() || {};
  function ttlMs() {
    const h = Number(getConfig().cacheTtlHours);
    return (Number.isFinite(h) && h >= 1 ? h : 24) * 60 * 60 * 1e3;
  }
  function spoiler() {
    const s = getConfig().spoiler;
    return s === "minor" || s === "major" ? s : "none";
  }
  function notify() {
    listeners.forEach((fn) => {
      try {
        fn();
      } catch (e) {
        ctx.logger.error(e);
      }
    });
  }
  function getEntry(gameId) {
    return gameId && entries.get(gameId) || emptyEntry();
  }
  function setEntry(gameId, patch) {
    entries.set(gameId, { ...getEntry(gameId), ...patch });
    notify();
  }
  function getWtList(workId) {
    return workId && wtLists.get(workId) || emptyWalkthroughList();
  }
  function setWtList(workId, patch) {
    wtLists.set(workId, { ...getWtList(workId), ...patch });
    notify();
  }
  function getWtDetail(wtId) {
    return wtId && wtDetails.get(wtId) || emptyWalkthroughDetail();
  }
  function setWtDetail(wtId, patch) {
    wtDetails.set(wtId, { ...getWtDetail(wtId), ...patch });
    notify();
  }
  ctx.config.onChange(() => {
    entries.clear();
    notify();
  });
  async function resolveWorkId(game, force) {
    const direct = directWorkId(game);
    if (direct) return direct;
    const localId = String(game.id);
    const binding = await db.readBinding(localId);
    if (binding && !force) {
      if (binding.workId) return binding.workId;
      if (Date.now() - binding.updatedAt < NEGATIVE_CACHE_MS) return "";
    }
    const found = await api.matchGame(game, force || getConfig().autoSearch !== false);
    await db.writeBinding(localId, found?.workId || "", false, found?.title || "");
    return found?.workId || "";
  }
  function loadGame(game, opts) {
    if (!game?.id) return Promise.resolve();
    const gameId = String(game.id);
    const force = Boolean(opts?.force);
    const sig = sourceSignature(game);
    const cur = getEntry(gameId);
    const sourceChanged = cur.status !== "idle" && cur.sourceSig !== sig;
    if (!force && !sourceChanged) {
      const running = inflight.get(gameId);
      if (running) return running;
      if (cur.status === "unmatched") return Promise.resolve();
      if (cur.status === "ready" && Date.now() - cur.fetchedAt < ttlMs()) return Promise.resolve();
    }
    const reResolve = force || sourceChanged;
    let task;
    task = (async () => {
      const current = getEntry(gameId);
      try {
        setEntry(gameId, {
          status: current.detail && !sourceChanged ? current.status : "loading",
          sourceSig: sig,
          refreshing: Boolean(current.detail && !sourceChanged),
          error: ""
        });
        const workId = await resolveWorkId(game, reResolve);
        if (!workId) {
          entries.set(gameId, { ...emptyEntry(), status: "unmatched", sourceSig: sig });
          notify();
          return;
        }
        const cacheKey = `work:${workId}:${spoiler()}`;
        const cached = await db.readCache(cacheKey);
        const fresh = Boolean(cached && Date.now() - cached.fetchedAt < ttlMs());
        if (cached) {
          setEntry(gameId, {
            status: "ready",
            workId,
            sourceSig: sig,
            detail: cached.value,
            fetchedAt: cached.fetchedAt,
            refreshing: force || !fresh,
            error: ""
          });
          if (fresh && !force) return;
        }
        const work = await api.fetchWork(workId, spoiler());
        const finalId = String(work.id || workId);
        const fetchedAt = await db.writeCache(`work:${finalId}:${spoiler()}`, work);
        if (!directWorkId(game) && finalId !== workId) {
          await db.writeBinding(gameId, finalId, false, work.display_name);
        }
        setEntry(gameId, {
          status: "ready",
          workId: finalId,
          sourceSig: sig,
          detail: work,
          fetchedAt,
          refreshing: false,
          error: ""
        });
        if (force) ctx.ui.toast("\u5DF2\u4ECE\u9CB2 Galgame \u540C\u6B65\u6700\u65B0\u6E38\u620F\u8BE6\u60C5", "success");
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        ctx.logger.warn("\u62C9\u53D6\u9CB2 Galgame \u8BE6\u60C5\u5931\u8D25:", msg);
        if (getEntry(gameId).detail && !sourceChanged) {
          setEntry(gameId, { refreshing: false, error: msg });
        } else {
          setEntry(gameId, { status: "error", sourceSig: sig, refreshing: false, error: msg });
        }
        if (force) ctx.ui.toast(msg, "error");
      } finally {
        if (inflight.get(gameId) === task) inflight.delete(gameId);
      }
    })();
    inflight.set(gameId, task);
    return task;
  }
  function loadSeries(seriesId) {
    if (!seriesId || series.get(seriesId)?.loading) return;
    const cur = series.get(seriesId);
    if (cur && !cur.error) return;
    series.set(seriesId, { loading: true, works: cur?.works || [], error: "" });
    notify();
    void (async () => {
      try {
        const key = `series:${seriesId}`;
        const cached = await db.readCache(key);
        let works = cached?.value || [];
        if (!cached || Date.now() - cached.fetchedAt >= ttlMs()) {
          works = await api.listSeriesWorks(seriesId);
          await db.writeCache(key, works);
        }
        series.set(seriesId, { loading: false, works, error: "" });
      } catch (err) {
        series.set(seriesId, {
          loading: false,
          works: cur?.works || [],
          error: err instanceof Error ? err.message : String(err)
        });
      }
      notify();
    })();
  }
  function loadWalkthroughList(workId, opts) {
    if (!workId) return Promise.resolve();
    const force = Boolean(opts?.force);
    const cur = getWtList(workId);
    if (!force) {
      const running = wtListInflight.get(workId);
      if (running) return running;
      if (cur.status === "ready" && Date.now() - cur.fetchedAt < ttlMs()) return Promise.resolve();
    }
    let task;
    task = (async () => {
      const current = getWtList(workId);
      try {
        setWtList(workId, {
          status: current.status === "ready" ? "ready" : "loading",
          refreshing: current.status === "ready",
          error: ""
        });
        const key = `wt-list:${workId}`;
        const cached = await db.readCache(key);
        const fresh = Boolean(cached && Date.now() - cached.fetchedAt < ttlMs());
        if (cached) {
          setWtList(workId, {
            status: "ready",
            items: cached.value,
            fetchedAt: cached.fetchedAt,
            refreshing: force || !fresh,
            error: ""
          });
          if (fresh && !force) return;
        }
        const items = await api.listWalkthroughs(workId);
        const fetchedAt = await db.writeCache(key, items);
        setWtList(workId, {
          status: "ready",
          items,
          fetchedAt,
          refreshing: false,
          error: ""
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        ctx.logger.warn("\u62C9\u53D6\u9CB2 Galgame \u653B\u7565\u5217\u8868\u5931\u8D25:", msg);
        if (getWtList(workId).status === "ready") {
          setWtList(workId, { refreshing: false, error: msg });
        } else {
          setWtList(workId, { status: "error", refreshing: false, error: msg });
        }
        if (force) ctx.ui.toast(msg, "error");
      } finally {
        if (wtListInflight.get(workId) === task) wtListInflight.delete(workId);
      }
    })();
    wtListInflight.set(workId, task);
    return task;
  }
  function loadWalkthrough(wtId, opts) {
    if (!wtId) return Promise.resolve();
    const force = Boolean(opts?.force);
    const cur = getWtDetail(wtId);
    if (!force) {
      const running = wtDetailInflight.get(wtId);
      if (running) return running;
      if (cur.status === "ready" && cur.detail && Date.now() - cur.fetchedAt < ttlMs()) return Promise.resolve();
    }
    let task;
    task = (async () => {
      const current = getWtDetail(wtId);
      try {
        setWtDetail(wtId, {
          status: current.detail ? "ready" : "loading",
          refreshing: Boolean(current.detail),
          error: ""
        });
        const key = `wt:${wtId}`;
        const cached = await db.readCache(key);
        const fresh = Boolean(cached && Date.now() - cached.fetchedAt < ttlMs());
        if (cached) {
          setWtDetail(wtId, {
            status: "ready",
            detail: cached.value,
            fetchedAt: cached.fetchedAt,
            refreshing: force || !fresh,
            error: ""
          });
          if (fresh && !force) return;
        }
        const detail = await api.fetchWalkthrough(wtId);
        const fetchedAt = await db.writeCache(key, detail);
        setWtDetail(wtId, {
          status: "ready",
          detail,
          fetchedAt,
          refreshing: false,
          error: ""
        });
        if (force) ctx.ui.toast("\u5DF2\u4ECE\u9CB2 Galgame \u540C\u6B65\u6700\u65B0\u653B\u7565", "success");
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        ctx.logger.warn("\u62C9\u53D6\u9CB2 Galgame \u653B\u7565\u8BE6\u60C5\u5931\u8D25:", msg);
        if (getWtDetail(wtId).detail) {
          setWtDetail(wtId, { refreshing: false, error: msg });
        } else {
          setWtDetail(wtId, { status: "error", refreshing: false, error: msg });
        }
        if (force) ctx.ui.toast(msg, "error");
      } finally {
        if (wtDetailInflight.get(wtId) === task) wtDetailInflight.delete(wtId);
      }
    })();
    wtDetailInflight.set(wtId, task);
    return task;
  }
  function useSubscription() {
    const [, setTick] = useState7(0);
    useEffect7(() => {
      const fn = () => setTick((n) => n + 1);
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    }, []);
  }
  function useGameDetail(game) {
    useSubscription();
    const gameId = game?.id ? String(game.id) : "";
    const sig = sourceSignature(game);
    useEffect7(() => {
      if (gameId) void loadGame(game);
    }, [gameId, sig]);
    return getEntry(gameId);
  }
  function useSeries(seriesId) {
    useSubscription();
    useEffect7(() => {
      if (seriesId) loadSeries(seriesId);
    }, [seriesId]);
    return series.get(seriesId) || { loading: Boolean(seriesId), works: [], error: "" };
  }
  function useWalkthroughList(workId) {
    useSubscription();
    useEffect7(() => {
      if (workId) void loadWalkthroughList(workId);
    }, [workId]);
    return getWtList(workId);
  }
  function useWalkthrough(wtId) {
    useSubscription();
    useEffect7(() => {
      if (wtId) void loadWalkthrough(wtId);
    }, [wtId]);
    return getWtDetail(wtId);
  }
  return {
    getConfig,
    loadGame,
    loadWalkthroughList,
    loadWalkthrough,
    useGameDetail,
    useSeries,
    useWalkthroughList,
    useWalkthrough
  };
}

// lunabox-plugins/examples/kungal-detail/src/index.tsx
function apply(ctx) {
  ctx.config.define({
    title: "\u9CB2 Galgame \u8BE6\u60C5\u9875",
    description: "\u7528\u9CB2 Galgame\uFF08NextMoe \u5F00\u653E API\uFF09\u7684\u6570\u636E\u91CD\u505A\u6E38\u620F\u8BE6\u60C5\u9875\uFF0C\u63A5\u53E3\u6570\u636E\u7F13\u5B58\u5728\u63D2\u4EF6\u81EA\u5DF1\u7684 SQLite \u91CC\u3002",
    icon: "information-outline",
    fields: [
      {
        key: "cacheTtlHours",
        type: "number",
        label: "\u7F13\u5B58\u6709\u6548\u671F\uFF08\u5C0F\u65F6\uFF09",
        description: "\u8D85\u8FC7\u8FD9\u4E2A\u65F6\u957F\u540E\u6253\u5F00\u8BE6\u60C5\u9875\uFF0C\u4F1A\u5148\u663E\u793A\u7F13\u5B58\uFF0C\u518D\u5728\u540E\u53F0\u9759\u9ED8\u66F4\u65B0\u3002",
        default: 24,
        min: 1,
        max: 720,
        step: 1
      },
      {
        key: "autoSearch",
        type: "boolean",
        label: "\u6CA1\u6709\u5916\u90E8 id \u65F6\u6309\u540D\u79F0\u5339\u914D",
        description: "\u5148\u7528\u6E38\u620F\u5DF2\u6709\u7684 VNDB / Bangumi / Steam / DLsite / \u6279\u8BC4\u7A7A\u95F4 id \u7CBE\u786E\u53CD\u67E5\uFF1B\u90FD\u6CA1\u6709\u65F6\u518D\u6309\u540D\u79F0\u641C\u7D22\uFF0C\u4E14\u8981\u6C42\u6807\u9898\u5B8C\u5168\u4E00\u81F4\u3002",
        default: true
      },
      {
        key: "spoiler",
        type: "enum",
        label: "\u5267\u900F",
        description: "\u6807\u7B7E\u4E0E\u89D2\u8272\u7684\u5267\u900F\u4E0A\u9650\u3002",
        default: "none",
        options: [
          { value: "none", label: "\u4E0D\u663E\u793A\u5267\u900F" },
          { value: "minor", label: "\u663E\u793A\u8F7B\u5FAE\u5267\u900F" },
          { value: "major", label: "\u663E\u793A\u5168\u90E8\u5267\u900F" }
        ]
      },
      {
        key: "blurSuggestive",
        type: "boolean",
        label: "\u8F7B\u5EA6\u64E6\u8FB9\u56FE\u4E5F\u6A21\u7CCA",
        description: "\u5F00\u542F NSFW \u6A21\u7CCA\u65F6\uFF0C\u9732\u9AA8\u56FE\u7247\u603B\u4F1A\u6A21\u7CCA\uFF1B\u5F00\u542F\u8FD9\u9879\u540E\uFF0C\u6807\u4E3A\u300C\u64E6\u8FB9\u300D\u7684\u622A\u56FE\u3001\u89D2\u8272\u56FE\u548C\u5C01\u9762\u4E5F\u4E00\u5E76\u6A21\u7CCA\u3002",
        default: false
      },
      {
        key: "apiKey",
        type: "secret",
        label: "NextMoe \u5E94\u7528\u5BC6\u94A5\uFF08\u53EF\u9009\uFF09",
        description: "\u7559\u7A7A\u65F6\uFF1A\u5DF2\u5728 LunaBox \u767B\u5F55\u9CB2 Galgame \u5219\u6309\u8D26\u53F7\u8BA1\u989D\u5EA6\uFF0C\u5426\u5219\u533F\u540D\u8C03\u7528\uFF08\u6BCF\u4E2A IP \u6BCF\u5206\u949F 30 \u6B21\u3001\u6BCF\u5929 1000 \u6B21\uFF09\u3002\u5BC6\u94A5\u4EE5 nmk_ \u5F00\u5934\uFF0C\u53EF\u5728 developer.nextmoe.dev \u81EA\u52A9\u521B\u5EFA\u3002",
        default: ""
      }
    ]
  });
  const db = createCacheDB(ctx);
  const api = createNextMoeApi(ctx);
  const store = createDetailStore(ctx, db, api);
  ctx.ui.slot("game.detail.hero", {
    id: "kungal-header",
    // 游玩进度与页头的评分 / 时长信息重复，和 hikarinagi-detail 一样隐藏
    hideTabs: ["progress"],
    render: createHeaderCard(ctx, store)
  });
  ctx.ui.slot("game.detail.tab", {
    id: "intro",
    title: "\u4ECB\u7ECD",
    icon: "file-document-outline",
    order: -40,
    render: createIntroTab(ctx, store)
  });
  ctx.ui.slot("game.detail.tab", {
    id: "characters",
    title: "\u89D2\u8272",
    icon: "account",
    order: -30,
    render: createCharactersTab(ctx, store)
  });
  ctx.ui.slot("game.detail.tab", {
    id: "gallery",
    title: "\u753B\u5ECA",
    icon: "image-multiple-outline",
    order: -20,
    render: createGalleryTab(store)
  });
  ctx.ui.slot("game.detail.tab", {
    id: "relations",
    title: "\u5173\u8054",
    icon: "file-tree-outline",
    order: -10,
    render: createRelationsTab(ctx, store)
  });
  ctx.ui.slot("game.detail.tab", {
    id: "walkthrough",
    title: "\u653B\u7565",
    icon: "format-list-numbered",
    order: -5,
    render: createWalkthroughTab(ctx, store)
  });
  ctx.ui.slot("game.detail.aside", {
    id: "kungal-info",
    render: createDetailAside(ctx, store)
  });
}
export {
  apply
};
