// LunaBox-plugins/examples/hikarinagi-detail/src/format.ts
var SITE_GALGAME_BASE = "https://www.hikarinagi.org/galgames/";
function normalizeHikarinagiId(input) {
  if (input == null) return "";
  const raw = String(input).trim();
  if (!raw) return "";
  const urlMatch = raw.match(/hikarinagi\.org\/galgames?\/(\d+)/i);
  const candidate = urlMatch ? urlMatch[1] : raw.replace(/^#/, "");
  if (!/^\d+$/.test(candidate)) return "";
  const num = Number(candidate);
  if (!Number.isFinite(num) || num <= 0) return "";
  return String(Math.floor(num));
}
function normalizeText(s) {
  return String(s || "").toLowerCase().replace(/[\s　\-_~～·•・:：!！?？.,，。'"`「」『』【】()（）\[\]]+/g, "");
}
function directHikarinagiId(game) {
  if (!game) return "";
  if (String(game.source_type || "").toLowerCase() === "hikarinagi") {
    const id = normalizeHikarinagiId(game.source_id);
    if (id) return id;
  }
  for (const s of game.metadata_sources || []) {
    if (String(s?.source_type || "").toLowerCase() === "hikarinagi") {
      const id = normalizeHikarinagiId(s.source_id);
      if (id) return id;
    }
  }
  return "";
}
function sourceSignature(game) {
  return directHikarinagiId(game);
}
function formatReleaseDate(detail) {
  if (!detail) return "";
  if (detail.release_date_tbd) {
    return detail.release_date_tbd_note ? `\u5F85\u5B9A\uFF08${detail.release_date_tbd_note}\uFF09` : "\u53D1\u552E\u65E5\u5F85\u5B9A";
  }
  const raw = String(detail.release_date || "").trim();
  if (!raw) return "";
  const datePart = raw.slice(0, 10);
  const precision = String(detail.release_date_precision || "DAY").toUpperCase();
  if (precision === "YEAR" && datePart.length >= 4) {
    return `${datePart.slice(0, 4)} \u5E74`;
  }
  if (precision === "MONTH" && datePart.length >= 7) {
    return `${datePart.slice(0, 4)} \u5E74 ${Number(datePart.slice(5, 7))} \u6708`;
  }
  if (datePart.length === 10 && datePart[4] === "-" && datePart[7] === "-") {
    return `${datePart.slice(0, 4)} \u5E74 ${Number(datePart.slice(5, 7))} \u6708 ${Number(datePart.slice(8, 10))} \u65E5`;
  }
  return datePart;
}
function formatStatusLabel(detail) {
  if (!detail) return "";
  const st = String(detail.release_status || detail.dev_status || "").toUpperCase();
  switch (st) {
    case "RELEASED":
      return "\u5DF2\u53D1\u552E";
    case "PLANNED":
    case "IN_DEVELOPMENT":
      return "\u5F00\u53D1\u4E2D / \u9884\u5B9A\u53D1\u552E";
    case "CANCELLED":
      return "\u5DF2\u53D6\u6D88";
    default:
      return st || "";
  }
}
function formatLangLabel(lang) {
  const code = String(lang || "").trim().toLowerCase();
  if (!code) return "";
  const map = {
    ja: "\u65E5\u8BED",
    jp: "\u65E5\u8BED",
    "ja-jp": "\u65E5\u8BED",
    zh: "\u4E2D\u6587",
    "zh-cn": "\u7B80\u4F53\u4E2D\u6587",
    "zh-hans": "\u7B80\u4F53\u4E2D\u6587",
    "zh-tw": "\u7E41\u4F53\u4E2D\u6587",
    "zh-hant": "\u7E41\u4F53\u4E2D\u6587",
    en: "\u82F1\u8BED",
    "en-us": "\u82F1\u8BED",
    ko: "\u97E9\u8BED",
    "ko-kr": "\u97E9\u8BED"
  };
  return map[code] || String(lang || "");
}
function formatPrice(p) {
  if (!p) return "";
  const parts = [];
  if (p.version) parts.push(String(p.version));
  const amount = p.amount != null ? Number(p.amount).toLocaleString() : "";
  const currency = p.currency ? String(p.currency) : "";
  const money = [amount, currency].filter(Boolean).join(" ");
  if (money) parts.push(money);
  if (p.tax_included === true) parts.push("\u542B\u7A0E");
  else if (p.tax_included === false) parts.push("\u4E0D\u542B\u7A0E");
  return parts.join(" \xB7 ");
}
function isMediaSensitive(item) {
  if (!item) return false;
  return Number(item.sexual || 0) > 0 || Number(item.violence || 0) > 0;
}
function pickBestLogo(logos, appLang) {
  if (!Array.isArray(logos) || logos.length === 0) return null;
  const valid = logos.filter((l) => l && l.url);
  if (valid.length === 0) return null;
  let order;
  const langLower = String(appLang || "zh-CN").toLowerCase();
  if (langLower.startsWith("ja")) {
    order = ["ja", "jp", "zh-hans", "zh-cn", "zh", "en"];
  } else if (langLower.startsWith("en")) {
    order = ["en", "en-us", "ja", "zh-hans", "zh"];
  } else {
    order = ["zh-hans", "zh-cn", "zh", "zh-hant", "zh-tw", "ja", "en"];
  }
  for (const target of order) {
    const hit = valid.find((l) => {
      const code = String(l.language || "").toLowerCase();
      return code === target || code.startsWith(`${target}-`);
    });
    if (hit) return hit;
  }
  return valid[0];
}
function sortHeroImages(images, blurNsfw) {
  if (!Array.isArray(images)) return [];
  const valid = images.filter((img) => img && img.url);
  const scoreImage = (img) => {
    const w = Number(img.width || 0);
    const h = Number(img.height || 0);
    const ratio = w > 0 && h > 0 ? w / h : 1.77;
    const isLandscape = ratio >= 1.25;
    const sensitive = isMediaSensitive(img);
    let score = 0;
    if (isLandscape) score += 1e4;
    if (!sensitive) score += blurNsfw ? 5e4 : 5e3;
    else if (blurNsfw) score -= 2e4;
    score -= Math.abs(ratio - 1.78) * 1200;
    score += Math.min(w * h, 2560 * 1440) / 1e3;
    return score;
  };
  return valid.slice().sort((a, b) => scoreImage(b) - scoreImage(a));
}
function pickBestBanner(detail, game, blurNsfw) {
  const sorted = sortHeroImages(detail?.images, blurNsfw);
  if (sorted.length > 0) {
    const best = sorted[0];
    return {
      url: best.url,
      sensitive: isMediaSensitive(best),
      fromCover: false
    };
  }
  const covers = Array.isArray(detail?.covers) ? detail.covers.filter((c) => c && c.url) : [];
  if (covers.length > 0) {
    const safeCover = blurNsfw ? covers.find((c) => !isMediaSensitive(c)) : void 0;
    const picked = safeCover || covers[0];
    return {
      url: picked.url,
      sensitive: isMediaSensitive(picked) || Boolean(detail?.nsfw),
      fromCover: true
    };
  }
  const fallback = game?.cover_url || game?.cover_source_url || "";
  return {
    url: fallback,
    sensitive: Boolean(game?.is_nsfw),
    fromCover: true
  };
}
function pickBestSearchHit(items, game) {
  const hits = (Array.isArray(items) ? items : []).filter(
    (item) => item && item.type === "galgame" && Number(item.id) > 0
  );
  if (hits.length === 0) return null;
  const targetNames = new Set(
    [game?.name, ...Array.isArray(game?.aliases) ? game.aliases : []].map(normalizeText).filter(Boolean)
  );
  if (targetNames.size === 0) return null;
  const exactHits = hits.filter((h) => {
    const titleNorm = normalizeText(h.title);
    const subNorm = normalizeText(h.subtitle);
    return titleNorm && targetNames.has(titleNorm) || subNorm && targetNames.has(subNorm);
  });
  if (exactHits.length === 0) return null;
  if (exactHits.length > 1) {
    const companyNorm = normalizeText(game?.company);
    if (companyNorm) {
      const byCompany = exactHits.find((h) => {
        const devNorm = normalizeText(h.developer);
        return Boolean(devNorm) && (devNorm === companyNorm || devNorm.includes(companyNorm) || companyNorm.includes(devNorm));
      });
      if (byCompany) return byCompany;
    }
  }
  return exactHits[0];
}
function buildBangumiUrl(raw) {
  const v = String(raw ?? "").trim();
  if (!v) return "";
  if (/^https?:\/\//i.test(v)) return v;
  const digits = v.replace(/[^\d]/g, "");
  return digits ? `https://bgm.tv/subject/${digits}` : "";
}
function buildVndbUrl(raw) {
  const v = String(raw ?? "").trim();
  if (!v) return "";
  if (/^https?:\/\//i.test(v)) return v;
  const normalized = /^v\d+$/i.test(v) ? v.toLowerCase() : /^\d+$/.test(v) ? `v${v}` : "";
  return normalized ? `https://vndb.org/${normalized}` : "";
}
function getPrimaryAndSubTitle(detail, game) {
  const localName = String(game?.name || "").trim();
  const trans = String(detail?.trans_title || "").trim();
  const origin = String(detail?.origin_title || "").trim();
  const en = String(detail?.en_title || "").trim();
  const title = trans || localName || origin || en || "";
  let subtitle = "";
  if (origin && origin !== title) {
    subtitle = origin;
  } else if (en && en !== title) {
    subtitle = en;
  } else if (localName && localName !== title) {
    subtitle = localName;
  }
  return { title, subtitle };
}

// LunaBox-plugins/examples/hikarinagi-detail/src/api.ts
var API_BASE = "https://api.hikarinagi.org/v3";
function createHikarinagiApi(ctx) {
  async function resolveToken() {
    const token = await ctx.metadata.getAuthToken("hikarinagi");
    return String(token || "").trim();
  }
  async function apiGet(path) {
    const token = await resolveToken();
    if (!token) {
      throw new Error("\u672A\u83B7\u53D6\u5230 Hikarinagi \u8BBF\u95EE\u4EE4\u724C\uFF0C\u8BF7\u5148\u5728\u8BBE\u7F6E\u4E2D\u767B\u5F55 Hikarinagi");
    }
    const resp = await fetch(`${API_BASE}${path}`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json"
      }
    });
    const text = await resp.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    if (!resp.ok) {
      const msg = json?.message || json?.error?.message || `HTTP ${resp.status}`;
      throw new Error(`Hikarinagi API \u8BF7\u6C42\u5931\u8D25\uFF1A${msg}`);
    }
    if (!json || json.success === false) {
      const msg = json?.message || "\u63A5\u53E3\u8FD4\u56DE\u5F02\u5E38";
      throw new Error(`Hikarinagi API \u9519\u8BEF\uFF1A${msg}`);
    }
    return json.data;
  }
  async function fetchGalgameDetail(hikarinagiId) {
    const data = await apiGet(
      `/galgames/${encodeURIComponent(hikarinagiId)}`
    );
    if (!data || !data.id) {
      throw new Error(`\u672A\u627E\u5230 Hikarinagi \u6761\u76EE #${hikarinagiId}`);
    }
    return data;
  }
  async function searchGalgameId(game) {
    const queries = [];
    if (game?.name && String(game.name).trim()) {
      queries.push(String(game.name).trim());
    }
    if (Array.isArray(game?.aliases)) {
      for (const raw of game.aliases) {
        if (queries.length >= 3) break;
        const alias = String(raw || "").trim();
        if (alias && !queries.includes(alias)) {
          queries.push(alias);
        }
      }
    }
    for (const q of queries) {
      const data = await apiGet(
        `/search?q=${encodeURIComponent(q)}&types=galgame&page=1&page_size=5`
      );
      const hit = pickBestSearchHit(data?.items, game);
      if (hit && Number(hit.id) > 0) {
        return {
          hikarinagiId: String(hit.id),
          matchedTitle: String(hit.title || "")
        };
      }
    }
    return null;
  }
  return {
    fetchGalgameDetail,
    searchGalgameId
  };
}

// LunaBox-plugins/examples/hikarinagi-detail/src/components/DetailAside.tsx
import {
  Badge,
  Box,
  Column,
  Divider,
  Icon,
  IconButton,
  Row,
  Skeleton,
  Text,
  useEffect,
  useState
} from "lunabox";
import { Fragment, jsx, jsxs } from "lunabox/jsx-runtime";
var ALIAS_PREVIEW = 3;
function InfoRow({
  label,
  value,
  children
}) {
  const v = String(value || "").trim();
  if (!v && !children) return null;
  return /* @__PURE__ */ jsxs(Row, { gap: "md", align: "start", width: "full", children: [
    /* @__PURE__ */ jsx(Box, { width: 44, shrink: 0, children: /* @__PURE__ */ jsx(Text, { text: label, size: "sm", tone: "muted" }) }),
    /* @__PURE__ */ jsx(Column, { grow: 1, basis: 0, minWidth: 0, gap: 4, children: children ? children : /* @__PURE__ */ jsx(Text, { text: v, size: "sm", tone: "default", selectable: true }) })
  ] });
}
function AccentLink({ k, text, onPress }) {
  return /* @__PURE__ */ jsx(Box, { k, alignSelf: "start", onPress, label: text, children: /* @__PURE__ */ jsx(Text, { text, size: "sm", tone: "accent" }) });
}
function createDetailAside(ctx, store) {
  return function DetailAside({ game }) {
    const state = store.useGameDetail(game);
    const detail = state.detail;
    const gameId = game?.id ? String(game.id) : "";
    const [aliasesOpen, setAliasesOpen] = useState(false);
    useEffect(() => {
      setAliasesOpen(false);
    }, [gameId]);
    if (state.status === "loading" && !detail) {
      return /* @__PURE__ */ jsxs(Column, { k: "aside-loading", gap: "md", width: "full", children: [
        /* @__PURE__ */ jsxs(Row, { justify: "between", align: "center", width: "full", children: [
          /* @__PURE__ */ jsx(Text, { text: ctx.i18n.t("details.title"), size: "base", weight: "semibold", tone: "strong" }),
          /* @__PURE__ */ jsx(Text, { text: ctx.i18n.t("sync.busy"), size: "xs", tone: "muted" })
        ] }),
        /* @__PURE__ */ jsx(Skeleton, { lines: 7, height: 14 })
      ] });
    }
    const links = [];
    if (detail?.id) {
      links.push({
        label: "Hikarinagi",
        url: `${SITE_GALGAME_BASE}${detail.id}`,
        icon: "open-in-new"
      });
    }
    if (Array.isArray(detail?.steam_apps)) {
      detail.steam_apps.forEach((sa, idx) => {
        if (sa && Number(sa.app_id) > 0) {
          links.push({
            label: idx === 0 ? "Steam" : `Steam #${idx + 1}`,
            url: `https://store.steampowered.com/app/${sa.app_id}/`,
            icon: "steam"
          });
        }
      });
    }
    if (detail?.external_source) {
      const bgmUrl = buildBangumiUrl(detail.external_source.bangumi);
      if (bgmUrl) links.push({ label: "Bangumi", url: bgmUrl, icon: "open-in-new" });
      const vndbUrl = buildVndbUrl(detail.external_source.vndb);
      if (vndbUrl) links.push({ label: "VNDB", url: vndbUrl, icon: "open-in-new" });
    }
    if (Array.isArray(detail?.external_links)) {
      detail.external_links.forEach((el) => {
        if (el?.url) {
          links.push({
            label: String(el.label || el.name || ctx.i18n.t("details.external")),
            url: String(el.url),
            icon: "link-variant"
          });
        }
      });
    }
    const platforms = Array.isArray(detail?.platforms) ? detail.platforms.map((p) => String(p || "").trim()).filter(Boolean) : [];
    const prices = Array.isArray(detail?.prices) ? detail.prices.map(formatPrice).filter(Boolean) : [];
    const langs = [];
    if (Array.isArray(detail?.languages) && detail.languages.length > 0) {
      for (const l of detail.languages) {
        const lbl = formatLangLabel(l);
        if (lbl && !langs.includes(lbl)) langs.push(lbl);
      }
    } else if (detail?.origin_lang) {
      const lbl = formatLangLabel(detail.origin_lang);
      if (lbl) langs.push(lbl);
    }
    const homepage = String(detail?.homepage || "").trim();
    const aliases = Array.isArray(detail?.aliases) ? detail.aliases.map((a) => String(a || "").trim()).filter(Boolean) : [];
    const shownAliases = aliasesOpen ? aliases : aliases.slice(0, ALIAS_PREVIEW);
    return /* @__PURE__ */ jsxs(Column, { k: `aside-root-${gameId}`, gap: 20, width: "full", children: [
      /* @__PURE__ */ jsxs(Column, { k: "aside-info-sec", gap: "md", width: "full", children: [
        /* @__PURE__ */ jsxs(Row, { justify: "between", align: "center", width: "full", children: [
          /* @__PURE__ */ jsxs(Row, { gap: "xs", align: "center", children: [
            /* @__PURE__ */ jsx(Text, { text: ctx.i18n.t("details.info"), size: "sm", weight: "semibold", tone: "strong" }),
            detail?.nsfw ? /* @__PURE__ */ jsx(Badge, { label: ctx.i18n.t("details.adult"), tone: "danger" }) : null
          ] }),
          detail ? /* @__PURE__ */ jsxs(Row, { gap: "xs", align: "center", children: [
            /* @__PURE__ */ jsx(
              IconButton,
              {
                k: "aside-refresh-btn",
                icon: "refresh",
                size: "sm",
                label: ctx.i18n.t("sync.refresh"),
                disabled: state.refreshing,
                onPress: () => store.loadGame(game, { force: true })
              }
            ),
            /* @__PURE__ */ jsx(
              IconButton,
              {
                k: "aside-open-hn",
                icon: "open-in-new",
                size: "sm",
                label: ctx.i18n.t("details.open"),
                onPress: () => ctx.shell.openURL(`${SITE_GALGAME_BASE}${detail.id}`)
              }
            )
          ] }) : /* @__PURE__ */ jsxs(Row, { gap: "xs", align: "center", children: [
            /* @__PURE__ */ jsx(
              Text,
              {
                text: state.status === "error" ? ctx.i18n.t("sync.failed") : ctx.i18n.t("sync.unmatched"),
                size: "xs",
                tone: "warning"
              }
            ),
            /* @__PURE__ */ jsx(
              IconButton,
              {
                k: "aside-retry-btn",
                icon: "refresh",
                size: "sm",
                label: ctx.i18n.t("sync.retry"),
                disabled: state.refreshing,
                onPress: () => store.loadGame(game, { force: true })
              }
            )
          ] })
        ] }),
        detail ? /* @__PURE__ */ jsxs(Column, { k: "aside-kv-list", gap: 12, width: "full", children: [
          /* @__PURE__ */ jsx(InfoRow, { label: ctx.i18n.t("details.developer"), value: detail.developer }),
          /* @__PURE__ */ jsx(InfoRow, { label: ctx.i18n.t("details.publisher"), value: detail.publisher }),
          /* @__PURE__ */ jsx(InfoRow, { label: ctx.i18n.t("details.release"), value: formatReleaseDate(detail) }),
          /* @__PURE__ */ jsx(InfoRow, { label: ctx.i18n.t("details.type"), value: detail.adv_type }),
          /* @__PURE__ */ jsx(InfoRow, { label: ctx.i18n.t("details.platform"), value: platforms.join("\u3001") }),
          /* @__PURE__ */ jsx(InfoRow, { label: ctx.i18n.t("details.language"), value: langs.join("\u3001") }),
          /* @__PURE__ */ jsx(InfoRow, { label: ctx.i18n.t("details.engine"), value: detail.engine }),
          /* @__PURE__ */ jsx(InfoRow, { label: ctx.i18n.t("details.status"), value: formatStatusLabel(detail) }),
          /* @__PURE__ */ jsx(InfoRow, { label: ctx.i18n.t("details.rating"), value: detail.nsfw ? ctx.i18n.t("details.restricted") : ctx.i18n.t("details.everyone") }),
          prices.length > 0 ? /* @__PURE__ */ jsx(InfoRow, { label: ctx.i18n.t("details.price"), value: prices.slice(0, 3).join("\n") }) : null,
          homepage ? /* @__PURE__ */ jsx(InfoRow, { label: ctx.i18n.t("details.website"), children: /* @__PURE__ */ jsx(
            AccentLink,
            {
              k: "aside-homepage",
              text: homepage,
              onPress: () => ctx.shell.openURL(homepage)
            }
          ) }) : null,
          /* @__PURE__ */ jsx(InfoRow, { label: ctx.i18n.t("details.original"), value: detail.origin_title }),
          /* @__PURE__ */ jsx(InfoRow, { label: ctx.i18n.t("details.translation"), value: detail.trans_title }),
          /* @__PURE__ */ jsx(InfoRow, { label: ctx.i18n.t("details.english"), value: detail.en_title }),
          aliases.length > 0 ? /* @__PURE__ */ jsxs(InfoRow, { label: ctx.i18n.t("details.aliases"), children: [
            shownAliases.map((al, idx) => /* @__PURE__ */ jsx(
              Text,
              {
                text: al,
                size: "sm",
                tone: "default",
                selectable: true
              },
              `aside-alias-${idx}`
            )),
            aliases.length > ALIAS_PREVIEW ? /* @__PURE__ */ jsx(
              AccentLink,
              {
                k: "aside-alias-toggle",
                text: aliasesOpen ? ctx.i18n.t("overview.collapse") : ctx.i18n.t("details.expand", { count: aliases.length }),
                onPress: () => setAliasesOpen(!aliasesOpen)
              }
            ) : null
          ] }) : null
        ] }) : /* @__PURE__ */ jsxs(Column, { gap: "sm", width: "full", children: [
          /* @__PURE__ */ jsx(
            Text,
            {
              text: state.error || ctx.i18n.t("sync.addId"),
              size: "xs",
              tone: state.status === "error" ? "danger" : "muted"
            }
          ),
          game?.company ? /* @__PURE__ */ jsx(InfoRow, { label: ctx.i18n.t("details.developer"), value: game.company }) : null,
          game?.release_date ? /* @__PURE__ */ jsx(InfoRow, { label: ctx.i18n.t("details.release"), value: game.release_date }) : null
        ] })
      ] }),
      links.length > 0 ? /* @__PURE__ */ jsxs(Fragment, { children: [
        /* @__PURE__ */ jsx(Divider, { subtle: true }),
        /* @__PURE__ */ jsxs(Column, { k: "aside-links-sec", gap: "sm", width: "full", children: [
          /* @__PURE__ */ jsx(Text, { text: ctx.i18n.t("details.links"), size: "sm", weight: "semibold", tone: "strong" }),
          /* @__PURE__ */ jsx(Row, { gap: 6, wrap: true, width: "full", children: links.map((lk, idx) => /* @__PURE__ */ jsxs(
            Row,
            {
              gap: 6,
              align: "center",
              paddingX: 10,
              paddingY: 5,
              radius: "md",
              background: "cardBg",
              border: 1,
              borderColor: "cardBorder",
              hoverBackground: "accentSoft",
              label: lk.label,
              onPress: () => ctx.shell.openURL(lk.url),
              children: [
                /* @__PURE__ */ jsx(Icon, { name: lk.icon, size: 14, tone: "accent" }),
                /* @__PURE__ */ jsx(Text, { text: lk.label, size: "xs", weight: "medium", tone: "default", wrap: false })
              ]
            },
            `ext-link-${idx}`
          )) })
        ] })
      ] }) : null
    ] });
  };
}

// LunaBox-plugins/examples/hikarinagi-detail/src/components/HeroSection.tsx
import {
  Box as Box2,
  Column as Column2,
  Icon as Icon2,
  Image,
  NativeSlot,
  Row as Row2,
  Text as Text2,
  useEffect as useEffect2,
  useRef,
  useState as useState2
} from "lunabox";
import { Fragment as Fragment2, jsx as jsx2, jsxs as jsxs2 } from "lunabox/jsx-runtime";
var TOPBAR_HEIGHT = 28;
var DEFAULT_HERO_HEIGHT = 560;
var MIN_CONFIG_HERO_HEIGHT = 360;
var MAX_CONFIG_HERO_HEIGHT = 760;
var MIN_VIEWPORT_HERO_HEIGHT = 280;
var MIN_BELOW_HERO_SPACE = 160;
var COVER_WIDTH = 196;
var HERO_PAD_X = 32;
function ad(light, dark) {
  return { light, dark };
}
function readMainWindowMetrics(ctx) {
  const main = ctx.window?.main;
  if (!main || typeof main.getSize !== "function") {
    return { contentHeight: 0, mainWidth: 0 };
  }
  const size = main.getSize();
  const h = Number(size?.contentHeight || size?.height || 0);
  const w = Number(size?.mainWidth || size?.contentWidth || size?.width || 0);
  return {
    contentHeight: Number.isFinite(h) && h > 0 ? h : 0,
    mainWidth: Number.isFinite(w) && w > 0 ? w : 0
  };
}
function useMainWindowMetrics(ctx) {
  const [metrics, setMetrics] = useState2(() => readMainWindowMetrics(ctx));
  useEffect2(() => {
    const apply2 = (next) => {
      if (next.contentHeight <= 0 && next.mainWidth <= 0) return;
      setMetrics(
        (prev) => prev.contentHeight === next.contentHeight && prev.mainWidth === next.mainWidth ? prev : {
          contentHeight: next.contentHeight > 0 ? next.contentHeight : prev.contentHeight,
          mainWidth: next.mainWidth > 0 ? next.mainWidth : prev.mainWidth
        }
      );
    };
    apply2(readMainWindowMetrics(ctx));
    const main = ctx.window?.main;
    if (!main || typeof main.onResize !== "function") return void 0;
    return main.onResize((size) => {
      const h = Number(size?.contentHeight || size?.height || 0);
      const w = Number(size?.mainWidth || size?.contentWidth || size?.width || 0);
      apply2({
        contentHeight: Number.isFinite(h) && h > 0 ? h : 0,
        mainWidth: Number.isFinite(w) && w > 0 ? w : 0
      });
    });
  }, []);
  return metrics;
}
function resolveHeroHeight(preferredHeight, windowContentHeight, safeTop) {
  const base = Number.isFinite(preferredHeight) && preferredHeight >= MIN_CONFIG_HERO_HEIGHT ? Math.min(MAX_CONFIG_HERO_HEIGHT, preferredHeight) : DEFAULT_HERO_HEIGHT;
  if (!Number.isFinite(windowContentHeight) || windowContentHeight <= 0) {
    return { height: base, fullViewport: false };
  }
  const clampedSafeTop = Math.min(TOPBAR_HEIGHT, Math.max(0, Number(safeTop) || 0));
  const viewportHeight = Math.round(windowContentHeight - (TOPBAR_HEIGHT - clampedSafeTop));
  if (viewportHeight <= 0) {
    return { height: base, fullViewport: false };
  }
  if (viewportHeight <= base + MIN_BELOW_HERO_SPACE) {
    return {
      height: Math.max(MIN_VIEWPORT_HERO_HEIGHT, viewportHeight),
      fullViewport: true
    };
  }
  return { height: base, fullViewport: false };
}
function createHeroSection(ctx, store) {
  return function HeroSection({ game, blurNsfw, contentMaxWidth, safeTop }) {
    const state = store.useGameDetail(game);
    const cfg = store.getConfig();
    const detail = state.detail;
    const shouldBlurNsfw = Boolean(blurNsfw);
    const { contentHeight, mainWidth } = useMainWindowMetrics(ctx);
    const gameId = game?.id ? String(game.id) : "";
    const keyPrefix = `hero-${gameId}`;
    const [selectedIdx, setSelectedIdx] = useState2(0);
    const [loadedLogo, setLoadedLogo] = useState2("");
    const prevBannerRef = useRef("");
    useEffect2(() => {
      setSelectedIdx(0);
      setLoadedLogo("");
      prevBannerRef.current = "";
    }, [gameId]);
    const sortedImages = sortHeroImages(detail?.images, shouldBlurNsfw);
    const defaultBanner = pickBestBanner(detail, game, shouldBlurNsfw);
    const totalImages = sortedImages.length;
    const safeIdx = totalImages > 0 ? (selectedIdx % totalImages + totalImages) % totalImages : 0;
    const activeImg = totalImages > 0 ? sortedImages[safeIdx] : null;
    const activeBannerUrl = (activeImg ? activeImg.url : defaultBanner.url).trim();
    const activeBannerSensitive = activeImg ? isMediaSensitive(activeImg) : defaultBanner.sensitive;
    const rawFallbackBanner = prevBannerRef.current && prevBannerRef.current !== activeBannerUrl ? prevBannerRef.current : game?.cover_url || game?.cover_source_url || "";
    const bannerSrc = activeBannerUrl || rawFallbackBanner;
    const fallbackBannerSrc = activeBannerUrl ? rawFallbackBanner : "";
    useEffect2(() => {
      if (activeBannerUrl) {
        prevBannerRef.current = activeBannerUrl;
      }
    }, [activeBannerUrl]);
    const logo = detail ? pickBestLogo(detail.logos, ctx.i18n.getLanguage()) : null;
    const logoSrc = logo?.url ? String(logo.url).trim() : "";
    const hasLogo = Boolean(logoSrc && loadedLogo === logoSrc);
    const { title, subtitle } = getPrimaryAndSubTitle(detail, game);
    const meta = [];
    const dev = detail?.developer || game?.company || "";
    if (dev) {
      meta.push({ icon: "palette", text: dev });
    }
    const relDate = detail ? formatReleaseDate(detail) : game?.release_date || "";
    if (relDate) {
      meta.push({ icon: "calendar-month-outline", text: relDate });
    }
    const platforms = Array.isArray(detail?.platforms) ? detail.platforms.map((p) => String(p || "").trim()).filter(Boolean) : [];
    if (platforms.length > 0) {
      meta.push({ icon: "gamepad-variant-outline", text: platforms.slice(0, 3).join("\u3001") });
    }
    const rawLangs = [];
    if (Array.isArray(detail?.languages) && detail.languages.length > 0) {
      for (const l of detail.languages) {
        const lbl = formatLangLabel(l);
        if (lbl && !rawLangs.includes(lbl)) rawLangs.push(lbl);
      }
    } else if (detail?.origin_lang) {
      const lbl = formatLangLabel(detail.origin_lang);
      if (lbl) rawLangs.push(lbl);
    }
    if (rawLangs.length > 0) {
      meta.push({ icon: "earth", text: rawLangs.slice(0, 4).join("\u3001") });
    } else if (detail?.adv_type) {
      meta.push({ icon: "tag-outline", text: String(detail.adv_type) });
    }
    const hnScore = Number(detail?.rating?.score || 0);
    const localScore = Number(game?.rating || 0);
    const ratingScore = hnScore > 0 ? hnScore : localScore > 0 ? localScore : 0;
    const ratingTotal = hnScore > 0 ? Number(detail?.rating?.total || 0) : 0;
    const ratingPlayed = hnScore > 0 ? Number(detail?.rating?.played || 0) : 0;
    const { height: heroHeight, fullViewport } = resolveHeroHeight(
      Number(cfg.heroHeight),
      contentHeight,
      safeTop || 0
    );
    const safeTopInset = Number.isFinite(Number(safeTop)) && Number(safeTop) > 0 ? Number(safeTop) : 0;
    const padTop = 20 + safeTopInset;
    const padBottom = fullViewport ? 36 : 28;
    const innerMinH = Math.max(0, heroHeight - padTop - padBottom);
    const maxW = contentMaxWidth && contentMaxWidth > 0 ? contentMaxWidth : 1200;
    const effectiveContentW = mainWidth > 0 ? Math.min(Math.max(360, mainWidth - HERO_PAD_X * 2), maxW) : maxW;
    const toolbarMaxW = Math.max(320, effectiveContentW - COVER_WIDTH - 32);
    const shouldBlurHero = Boolean(cfg.blurHeroBanner) || shouldBlurNsfw && activeBannerSensitive;
    const canPage = totalImages > 1;
    const subLineWithLogo = subtitle && subtitle !== title ? title ? `${title}  \xB7  ${subtitle}` : subtitle : title;
    const ratingStats = [];
    if (ratingTotal > 0) ratingStats.push(ctx.i18n.t("hero.ratings", { count: ratingTotal }));
    if (ratingPlayed > 0) ratingStats.push(ctx.i18n.t("hero.played", { count: ratingPlayed }));
    const stars = ratingScore / 2;
    return /* @__PURE__ */ jsxs2(
      Box2,
      {
        k: keyPrefix,
        width: "full",
        minHeight: heroHeight,
        overflow: "hidden",
        gradient: {
          angle: 135,
          stops: [
            { color: ad("chipBg", "brand800"), at: 0 },
            { color: "fadeBg", at: 1 }
          ]
        },
        children: [
          bannerSrc ? /* @__PURE__ */ jsx2(
            Image,
            {
              k: `${keyPrefix}-bg`,
              src: bannerSrc,
              fallbackSrc: fallbackBannerSrc,
              position: "absolute",
              inset: 0,
              zIndex: -3,
              pointerEvents: "none",
              fit: "cover",
              objectPosition: { x: 0.5, y: 0.34 },
              transparent: true,
              blur: shouldBlurHero ? 20 : 0
            }
          ) : null,
          /* @__PURE__ */ jsx2(
            Box2,
            {
              k: `${keyPrefix}-scrim-h`,
              position: "absolute",
              inset: 0,
              zIndex: -2,
              pointerEvents: "none",
              gradient: {
                angle: 90,
                stops: [
                  { color: ad("fadeBg@0.82", "scrim@0.68"), at: 0 },
                  { color: ad("fadeBg@0.48", "scrim@0.32"), at: 0.36 },
                  { color: ad("fadeBg@0.08", "scrim@0.06"), at: 0.66 },
                  { color: ad("fadeBg@0", "scrim@0"), at: 1 }
                ]
              }
            }
          ),
          /* @__PURE__ */ jsx2(
            Box2,
            {
              k: `${keyPrefix}-scrim-v`,
              position: "absolute",
              inset: 0,
              zIndex: -1,
              pointerEvents: "none",
              gradient: {
                angle: 180,
                stops: [
                  { color: ad("fadeBg@0.22", "black@0.22"), at: 0 },
                  { color: ad("fadeBg@0", "black@0"), at: 0.2 },
                  { color: ad("fadeBg@0.04", "black@0.04"), at: 0.48 },
                  { color: ad("fadeBg@0.52", "fadeBg@0.46"), at: 0.72 },
                  { color: ad("fadeBg@0.90", "fadeBg@0.90"), at: 0.92 },
                  { color: "fadeBg", at: 1 }
                ]
              }
            }
          ),
          /* @__PURE__ */ jsx2(
            Column2,
            {
              k: `${keyPrefix}-fg`,
              width: "full",
              minHeight: heroHeight,
              paddingTop: padTop,
              paddingRight: HERO_PAD_X,
              paddingBottom: padBottom,
              paddingLeft: HERO_PAD_X,
              children: /* @__PURE__ */ jsxs2(
                Column2,
                {
                  k: `${keyPrefix}-inner`,
                  width: "full",
                  maxWidth: maxW,
                  centerX: true,
                  minHeight: innerMinH,
                  gap: 24,
                  justify: "space-between",
                  children: [
                    /* @__PURE__ */ jsx2(
                      Box2,
                      {
                        k: `${keyPrefix}-back-pill`,
                        alignSelf: "start",
                        paddingTop: 4,
                        paddingRight: 12,
                        paddingBottom: 4,
                        paddingLeft: 8,
                        radius: "full",
                        background: ad("white@0.76", "black@0.38"),
                        border: true,
                        borderColor: ad("black@0.08", "white@0.16"),
                        hover: {
                          background: ad("white@0.90", "black@0.54"),
                          borderColor: ad("black@0.14", "white@0.26"),
                          duration: 150
                        },
                        children: /* @__PURE__ */ jsx2(NativeSlot, { name: "back" })
                      }
                    ),
                    /* @__PURE__ */ jsxs2(Row2, { width: "full", gap: 32, align: "end", children: [
                      /* @__PURE__ */ jsxs2(Column2, { grow: 1, basis: 0, minWidth: 0, gap: 10, children: [
                        logoSrc ? /* @__PURE__ */ jsx2(
                          Image,
                          {
                            k: `${keyPrefix}-logo`,
                            src: logoSrc,
                            maxWidth: 460,
                            maxHeight: 132,
                            fit: "contain",
                            transparent: true,
                            hideWhenEmpty: true,
                            onLoad: () => setLoadedLogo(logoSrc),
                            onError: () => {
                              if (loadedLogo === logoSrc) setLoadedLogo("");
                            }
                          }
                        ) : null,
                        hasLogo ? subLineWithLogo ? /* @__PURE__ */ jsx2(
                          Text2,
                          {
                            text: subLineWithLogo,
                            size: "base",
                            weight: "medium",
                            color: ad("text", "white@0.88"),
                            selectable: true
                          }
                        ) : null : /* @__PURE__ */ jsxs2(Fragment2, { children: [
                          title ? /* @__PURE__ */ jsx2(
                            Text2,
                            {
                              text: title,
                              size: 36,
                              lineHeight: 44,
                              weight: "bold",
                              color: ad("textStrong", "white"),
                              selectable: true
                            }
                          ) : null,
                          subtitle && subtitle !== title ? /* @__PURE__ */ jsx2(
                            Text2,
                            {
                              text: subtitle,
                              size: "sm",
                              weight: "normal",
                              color: ad("textMuted", "white@0.82"),
                              selectable: true
                            }
                          ) : null
                        ] }),
                        meta.length > 0 ? /* @__PURE__ */ jsx2(Row2, { wrap: true, gap: 16, align: "center", children: meta.map((item, idx) => /* @__PURE__ */ jsxs2(Row2, { gap: 5, align: "center", children: [
                          /* @__PURE__ */ jsx2(
                            Icon2,
                            {
                              name: item.icon,
                              fallback: "",
                              size: 14,
                              color: ad("textMuted", "white@0.74")
                            }
                          ),
                          /* @__PURE__ */ jsx2(
                            Text2,
                            {
                              text: item.text,
                              size: "xs",
                              weight: "normal",
                              color: ad("text", "white@0.92"),
                              wrap: false
                            }
                          )
                        ] }, `${keyPrefix}-meta-${idx}`)) }) : null,
                        ratingScore > 0 ? /* @__PURE__ */ jsxs2(Row2, { k: `${keyPrefix}-rating`, gap: 12, align: "center", marginY: 2, children: [
                          /* @__PURE__ */ jsx2(
                            Text2,
                            {
                              text: ratingScore.toFixed(1),
                              size: 34,
                              lineHeight: 38,
                              weight: "bold",
                              color: ad("textStrong", "white"),
                              wrap: false
                            }
                          ),
                          /* @__PURE__ */ jsxs2(Column2, { gap: 2, children: [
                            /* @__PURE__ */ jsx2(Row2, { gap: 2, align: "center", children: [1, 2, 3, 4, 5].map((i) => {
                              const iconName = stars >= i - 0.25 ? "star" : stars >= i - 0.75 ? "star-half-full" : "star-outline";
                              const color = iconName === "star-outline" ? ad("textFaint", "white@0.35") : "warning400";
                              return /* @__PURE__ */ jsx2(
                                Icon2,
                                {
                                  name: iconName,
                                  fallback: "star-outline",
                                  size: 16,
                                  color
                                },
                                `${keyPrefix}-star-${i}`
                              );
                            }) }),
                            ratingStats.length > 0 ? /* @__PURE__ */ jsx2(
                              Text2,
                              {
                                text: ratingStats.join("   "),
                                size: "xs",
                                weight: "normal",
                                color: ad("textMuted", "white@0.78"),
                                wrap: false
                              }
                            ) : null
                          ] })
                        ] }) : null,
                        /* @__PURE__ */ jsx2(Box2, { k: `${keyPrefix}-toolbar-inline`, width: "full", marginTop: 6, children: /* @__PURE__ */ jsx2(NativeSlot, { name: "toolbar", maxWidth: toolbarMaxW }) })
                      ] }),
                      /* @__PURE__ */ jsxs2(Column2, { k: `${keyPrefix}-right-col`, shrink: 0, align: "end", gap: 12, children: [
                        /* @__PURE__ */ jsx2(
                          Box2,
                          {
                            k: `${keyPrefix}-cover-frame`,
                            shrink: 0,
                            radius: 10,
                            overflow: "hidden",
                            shadow: {
                              x: 0,
                              y: 14,
                              blur: 32,
                              spread: 0,
                              color: ad("black@0.18", "black@0.48")
                            },
                            border: true,
                            borderColor: ad("black@0.06", "white@0.18"),
                            hover: { scale: 1.02, duration: 180 },
                            children: /* @__PURE__ */ jsx2(NativeSlot, { name: "cover", width: COVER_WIDTH })
                          }
                        ),
                        canPage ? /* @__PURE__ */ jsxs2(
                          Row2,
                          {
                            k: `${keyPrefix}-pager`,
                            shrink: 0,
                            align: "center",
                            gap: 2,
                            padding: 3,
                            radius: "full",
                            background: ad("white@0.76", "black@0.44"),
                            border: true,
                            borderColor: ad("black@0.08", "white@0.18"),
                            children: [
                              /* @__PURE__ */ jsx2(
                                Box2,
                                {
                                  k: `${keyPrefix}-pager-prev`,
                                  width: 28,
                                  height: 28,
                                  radius: "full",
                                  align: "center",
                                  justify: "center",
                                  hover: { background: ad("black@0.08", "white@0.20"), duration: 120 },
                                  label: ctx.i18n.t("hero.prevBanner"),
                                  onPress: () => {
                                    setSelectedIdx((prev) => (prev - 1 + totalImages) % totalImages);
                                  },
                                  children: /* @__PURE__ */ jsx2(
                                    Icon2,
                                    {
                                      name: "chevron-left",
                                      fallback: "",
                                      size: 18,
                                      color: ad("textStrong", "white@0.92")
                                    }
                                  )
                                }
                              ),
                              /* @__PURE__ */ jsx2(
                                Text2,
                                {
                                  text: `${safeIdx + 1} / ${totalImages}`,
                                  size: "xs",
                                  weight: "medium",
                                  color: ad("text", "white@0.86"),
                                  wrap: false,
                                  marginX: 6
                                }
                              ),
                              /* @__PURE__ */ jsx2(
                                Box2,
                                {
                                  k: `${keyPrefix}-pager-next`,
                                  width: 28,
                                  height: 28,
                                  radius: "full",
                                  align: "center",
                                  justify: "center",
                                  hover: { background: ad("black@0.08", "white@0.20"), duration: 120 },
                                  label: ctx.i18n.t("hero.nextBanner"),
                                  onPress: () => {
                                    setSelectedIdx((prev) => (prev + 1) % totalImages);
                                  },
                                  children: /* @__PURE__ */ jsx2(
                                    Icon2,
                                    {
                                      name: "chevron-right",
                                      fallback: "",
                                      size: 18,
                                      color: ad("textStrong", "white@0.92")
                                    }
                                  )
                                }
                              )
                            ]
                          }
                        ) : null
                      ] })
                    ] })
                  ]
                }
              )
            }
          )
        ]
      }
    );
  };
}

// LunaBox-plugins/examples/hikarinagi-detail/src/components/OverviewTab.tsx
import { Box as Box3, Column as Column3, Divider as Divider2, NativeSlot as NativeSlot2, Row as Row3, Skeleton as Skeleton2, Text as Text3, useEffect as useEffect3, useState as useState3 } from "lunabox";
import { jsx as jsx3, jsxs as jsxs3 } from "lunabox/jsx-runtime";
var INTRO_PREVIEW = 220;
function Segmented({
  k,
  value,
  items,
  onChange
}) {
  return /* @__PURE__ */ jsx3(Row3, { k, gap: 2, padding: 2, radius: "md", background: "chipBg", align: "center", children: items.map((it) => {
    const active = it.key === value;
    return /* @__PURE__ */ jsx3(
      Box3,
      {
        paddingX: 10,
        paddingY: 3,
        radius: 6,
        background: active ? "cardBg" : "transparent",
        border: active ? 1 : 0,
        borderColor: "cardBorder",
        label: it.label,
        onPress: () => onChange(it.key),
        children: /* @__PURE__ */ jsx3(
          Text3,
          {
            text: it.label,
            size: "xs",
            weight: active ? "semibold" : "medium",
            tone: active ? "accent" : "muted"
          }
        )
      },
      `${k}-${it.key}`
    );
  }) });
}
function createOverviewTab(ctx, store) {
  return function OverviewTab({ game }) {
    const state = store.useGameDetail(game);
    const detail = state.detail;
    const gameId = game?.id ? String(game.id) : "";
    const [introLang, setIntroLang] = useState3("zh");
    const [introOpen, setIntroOpen] = useState3(false);
    useEffect3(() => {
      setIntroLang("zh");
      setIntroOpen(false);
    }, [gameId]);
    const transIntro = String(detail?.trans_intro || "").trim();
    const originIntro = String(detail?.origin_intro || "").trim();
    const hasBothIntros = Boolean(transIntro && originIntro && transIntro !== originIntro);
    const activeIntro = introLang === "origin" ? originIntro || transIntro : transIntro || originIntro;
    const introChars = Array.from(activeIntro);
    const collapsible = introChars.length > INTRO_PREVIEW;
    const shownIntro = collapsible && !introOpen ? `${introChars.slice(0, INTRO_PREVIEW).join("").trimEnd()}\u2026` : activeIntro;
    const loading = state.status === "loading" && !detail && !game?.summary;
    return /* @__PURE__ */ jsxs3(Column3, { k: `overview-${gameId}`, gap: 24, width: "full", children: [
      loading || activeIntro ? /* @__PURE__ */ jsxs3(Column3, { k: "ov-intro-sec", gap: "md", width: "full", children: [
        /* @__PURE__ */ jsxs3(Row3, { justify: "between", align: "center", width: "full", children: [
          /* @__PURE__ */ jsx3(Text3, { text: ctx.i18n.t("overview.intro"), size: "lg", weight: "semibold", tone: "strong" }),
          hasBothIntros ? /* @__PURE__ */ jsx3(
            Segmented,
            {
              k: "ov-lang",
              value: introLang,
              items: [
                { key: "zh", label: ctx.i18n.t("overview.chinese") },
                { key: "origin", label: ctx.i18n.t("overview.original") }
              ],
              onChange: (v) => {
                setIntroLang(v);
                setIntroOpen(false);
              }
            }
          ) : null
        ] }),
        loading ? /* @__PURE__ */ jsx3(Skeleton2, { lines: 4, height: 14 }) : /* @__PURE__ */ jsxs3(Column3, { gap: "sm", width: "full", children: [
          /* @__PURE__ */ jsx3(Text3, { text: shownIntro, size: "sm", tone: "default", selectable: true }),
          collapsible ? /* @__PURE__ */ jsx3(
            Box3,
            {
              k: "ov-intro-toggle",
              alignSelf: "start",
              label: introOpen ? ctx.i18n.t("overview.collapse") : ctx.i18n.t("overview.expand"),
              onPress: () => setIntroOpen(!introOpen),
              children: /* @__PURE__ */ jsx3(Text3, { text: introOpen ? ctx.i18n.t("overview.collapse") : ctx.i18n.t("overview.expand"), size: "sm", tone: "accent" })
            }
          ) : null
        ] })
      ] }) : /* @__PURE__ */ jsx3(NativeSlot2, { k: "ov-native-summary", name: "summary" }),
      /* @__PURE__ */ jsx3(Divider2, { subtle: true }),
      /* @__PURE__ */ jsxs3(Column3, { k: "ov-tags-sec", gap: "md", width: "full", children: [
        /* @__PURE__ */ jsx3(Text3, { text: ctx.i18n.t("overview.tags"), size: "lg", weight: "semibold", tone: "strong" }),
        /* @__PURE__ */ jsx3(NativeSlot2, { k: "ov-native-tags", name: "tags" })
      ] })
    ] });
  };
}

// LunaBox-plugins/examples/hikarinagi-detail/src/components/ScreenshotsTab.tsx
import {
  Button,
  Column as Column4,
  Empty,
  Grid,
  Image as Image2,
  Row as Row4,
  Skeleton as Skeleton3,
  Text as Text4,
  useEffect as useEffect4,
  useState as useState4
} from "lunabox";
import { jsx as jsx4, jsxs as jsxs4 } from "lunabox/jsx-runtime";
function createScreenshotsTab(ctx, store) {
  return function ScreenshotsTab({ game, blurNsfw }) {
    const state = store.useGameDetail(game);
    const detail = state.detail;
    const shouldBlurNsfw = Boolean(blurNsfw);
    const gameId = game?.id ? String(game.id) : "";
    const [revealNsfw, setRevealNsfw] = useState4(false);
    const [revealedMap, setRevealedMap] = useState4({});
    useEffect4(() => {
      setRevealNsfw(false);
      setRevealedMap({});
    }, [gameId]);
    if (state.status === "loading" && !detail) {
      return /* @__PURE__ */ jsxs4(Column4, { k: "ss-loading", gap: "md", width: "full", children: [
        /* @__PURE__ */ jsx4(Text4, { text: ctx.i18n.t("shots.loading"), size: "sm", tone: "muted" }),
        /* @__PURE__ */ jsx4(Skeleton3, { lines: 5, height: 18 })
      ] });
    }
    if (!detail) {
      return /* @__PURE__ */ jsxs4(Column4, { k: "ss-unmatched", width: "full", align: "center", gap: "sm", children: [
        /* @__PURE__ */ jsx4(
          Empty,
          {
            icon: "image-off",
            title: state.status === "error" ? ctx.i18n.t("shots.failed") : ctx.i18n.t("shots.unmatched"),
            description: state.error || ctx.i18n.t("sync.noResult")
          }
        ),
        /* @__PURE__ */ jsx4(
          Button,
          {
            k: "ss-retry",
            label: ctx.i18n.t("shots.rematch"),
            icon: "refresh",
            variant: "secondary",
            size: "sm",
            onPress: () => store.loadGame(game, { force: true })
          }
        )
      ] });
    }
    const images = Array.isArray(detail.images) ? detail.images.filter((i) => i && i.url) : [];
    const sensitiveCount = images.filter(isMediaSensitive).length;
    return /* @__PURE__ */ jsxs4(Column4, { k: `ss-root-${gameId}`, gap: 24, width: "full", children: [
      /* @__PURE__ */ jsxs4(Row4, { justify: "between", align: "center", width: "full", children: [
        /* @__PURE__ */ jsxs4(Row4, { gap: "sm", align: "center", children: [
          /* @__PURE__ */ jsx4(Text4, { text: ctx.i18n.t("shots.title"), size: "lg", weight: "semibold", tone: "strong" }),
          /* @__PURE__ */ jsx4(Text4, { text: ctx.i18n.t("shots.count", { count: images.length }), size: "xs", tone: "muted" })
        ] }),
        /* @__PURE__ */ jsxs4(Row4, { gap: "xs", align: "center", children: [
          shouldBlurNsfw && sensitiveCount > 0 ? /* @__PURE__ */ jsx4(
            Button,
            {
              k: "ss-toggle-nsfw",
              label: revealNsfw ? ctx.i18n.t("shots.hide") : ctx.i18n.t("shots.show"),
              icon: "eye-outline",
              variant: "ghost",
              size: "sm",
              onPress: () => setRevealNsfw((v) => !v)
            }
          ) : null,
          /* @__PURE__ */ jsx4(
            Button,
            {
              k: "ss-refresh",
              label: state.refreshing ? ctx.i18n.t("shots.refreshing") : ctx.i18n.t("shots.refresh"),
              icon: "refresh",
              variant: "ghost",
              size: "sm",
              loading: state.refreshing,
              onPress: () => store.loadGame(game, { force: true })
            }
          )
        ] })
      ] }),
      images.length === 0 ? /* @__PURE__ */ jsx4(
        Empty,
        {
          icon: "image-off",
          title: ctx.i18n.t("shots.empty"),
          description: ctx.i18n.t("shots.emptyHint")
        }
      ) : /* @__PURE__ */ jsx4(Grid, { k: "ss-grid", cols: 2, gap: "md", children: images.map((img, idx) => {
        const sensitive = isMediaSensitive(img);
        const blurred = shouldBlurNsfw && sensitive && !revealNsfw && !revealedMap[idx];
        const dimLabel = img.width && img.height ? `${img.width} \xD7 ${img.height}` : `#${idx + 1}`;
        return /* @__PURE__ */ jsxs4(Column4, { gap: "xs", children: [
          /* @__PURE__ */ jsx4(
            Image2,
            {
              k: `ss-img-${idx}`,
              src: img.url,
              height: 216,
              radius: 10,
              fit: "cover",
              blur: blurred,
              previewable: !blurred,
              onPress: blurred ? () => setRevealedMap((prev) => ({ ...prev, [idx]: true })) : void 0
            }
          ),
          /* @__PURE__ */ jsxs4(Row4, { justify: "between", align: "center", width: "full", children: [
            /* @__PURE__ */ jsx4(
              Text4,
              {
                text: blurred ? ctx.i18n.t("shots.reveal") : ctx.i18n.t("shots.image", { index: idx + 1 }),
                size: "xs",
                tone: blurred ? "warning" : "faint"
              }
            ),
            /* @__PURE__ */ jsx4(Text4, { text: dimLabel, size: "xs", tone: "faint" })
          ] })
        ] }, `ss-item-${idx}`);
      }) })
    ] });
  };
}

// LunaBox-plugins/examples/hikarinagi-detail/src/db.ts
function createCacheDB(ctx) {
  let dbInitPromise = null;
  function ensureDB() {
    if (!dbInitPromise) {
      dbInitPromise = ctx.db.transaction([
        {
          sql: `CREATE TABLE IF NOT EXISTS galgame_cache (
              hikarinagi_id TEXT PRIMARY KEY,
              payload TEXT NOT NULL,
              fetched_at INTEGER NOT NULL,
              updated_at INTEGER NOT NULL
            )`
        },
        {
          sql: `CREATE TABLE IF NOT EXISTS game_bindings (
              local_game_id TEXT PRIMARY KEY,
              hikarinagi_id TEXT NOT NULL,
              manual INTEGER NOT NULL DEFAULT 0,
              matched_title TEXT NOT NULL DEFAULT '',
              updated_at INTEGER NOT NULL
            )`
        },
        {
          sql: `CREATE INDEX IF NOT EXISTS idx_galgame_cache_fetched ON galgame_cache(fetched_at)`
        }
      ]).catch((err) => {
        dbInitPromise = null;
        ctx.logger.error("\u521D\u59CB\u5316 Hikarinagi \u7F13\u5B58\u6570\u636E\u5E93\u5931\u8D25:", err);
        throw err;
      });
    }
    return dbInitPromise;
  }
  async function readCachedDetail(hikarinagiId) {
    await ensureDB();
    const row = await ctx.db.queryOne("SELECT hikarinagi_id, payload, fetched_at FROM galgame_cache WHERE hikarinagi_id = ?", [
      hikarinagiId
    ]);
    if (!row || !row.payload) return null;
    try {
      const detail = JSON.parse(String(row.payload));
      return {
        detail,
        fetchedAt: Number(row.fetched_at || 0)
      };
    } catch {
      return null;
    }
  }
  async function writeCachedDetail(hikarinagiId, detail) {
    await ensureDB();
    const now = Date.now();
    await ctx.db.exec(
      `INSERT INTO galgame_cache (hikarinagi_id, payload, fetched_at, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(hikarinagi_id) DO UPDATE SET
         payload = excluded.payload,
         fetched_at = excluded.fetched_at,
         updated_at = excluded.updated_at`,
      [hikarinagiId, JSON.stringify(detail), now, now]
    );
    return now;
  }
  async function readBinding(localGameId) {
    await ensureDB();
    const row = await ctx.db.queryOne(
      "SELECT local_game_id, hikarinagi_id, manual, matched_title, updated_at FROM game_bindings WHERE local_game_id = ?",
      [localGameId]
    );
    if (!row) return null;
    return {
      hikarinagiId: String(row.hikarinagi_id || ""),
      manual: Number(row.manual || 0) === 1,
      matchedTitle: String(row.matched_title || ""),
      updatedAt: Number(row.updated_at || 0)
    };
  }
  async function writeBinding(localGameId, hikarinagiId, manual, matchedTitle) {
    await ensureDB();
    const now = Date.now();
    await ctx.db.exec(
      `INSERT INTO game_bindings (local_game_id, hikarinagi_id, manual, matched_title, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(local_game_id) DO UPDATE SET
         hikarinagi_id = excluded.hikarinagi_id,
         manual = excluded.manual,
         matched_title = excluded.matched_title,
         updated_at = excluded.updated_at`,
      [localGameId, hikarinagiId || "", manual ? 1 : 0, matchedTitle || "", now]
    );
  }
  async function deleteBinding(localGameId) {
    await ensureDB();
    await ctx.db.exec("DELETE FROM game_bindings WHERE local_game_id = ?", [localGameId]);
  }
  return {
    readCachedDetail,
    writeCachedDetail,
    readBinding,
    writeBinding,
    deleteBinding
  };
}

// LunaBox-plugins/examples/hikarinagi-detail/src/store.ts
import { useEffect as useEffect5, useState as useState5 } from "lunabox";
var NEGATIVE_CACHE_MS = 6 * 60 * 60 * 1e3;
function createEmptyEntry() {
  return {
    status: "idle",
    hikarinagiId: "",
    sourceSig: "",
    detail: null,
    fetchedAt: 0,
    fromCache: false,
    refreshing: false,
    error: ""
  };
}
function createDetailStore(ctx, db, api) {
  const entries = /* @__PURE__ */ new Map();
  const inflight = /* @__PURE__ */ new Map();
  const listeners = /* @__PURE__ */ new Map();
  const globalListeners = /* @__PURE__ */ new Set();
  let configVersion = 0;
  function getConfig() {
    return ctx.config.get() || {};
  }
  function getCacheTtlMs() {
    const hours = Number(getConfig().cacheTtlHours);
    const clamped = Number.isFinite(hours) && hours >= 1 ? hours : 24;
    return clamped * 60 * 60 * 1e3;
  }
  function getEntry(gameId) {
    if (!gameId) return createEmptyEntry();
    return entries.get(gameId) || createEmptyEntry();
  }
  function setEntry(gameId, patch) {
    const next = { ...getEntry(gameId), ...patch };
    entries.set(gameId, next);
    const set = listeners.get(gameId);
    if (set) {
      set.forEach((fn) => {
        try {
          fn();
        } catch (e) {
          ctx.logger.error(e);
        }
      });
    }
    return next;
  }
  function subscribeGame(gameId, fn) {
    let set = listeners.get(gameId);
    if (!set) {
      set = /* @__PURE__ */ new Set();
      listeners.set(gameId, set);
    }
    set.add(fn);
    globalListeners.add(fn);
    return () => {
      set.delete(fn);
      if (set.size === 0) listeners.delete(gameId);
      globalListeners.delete(fn);
    };
  }
  ctx.config.onChange(() => {
    configVersion++;
    globalListeners.forEach((fn) => {
      try {
        fn();
      } catch (e) {
        ctx.logger.error(e);
      }
    });
  });
  async function resolveHikarinagiIdForGame(game, opts) {
    const direct = directHikarinagiId(game);
    if (direct) return direct;
    const localId = String(game.id);
    const binding = await db.readBinding(localId);
    if (binding && !opts.skipCache) {
      if (binding.hikarinagiId) return binding.hikarinagiId;
      if (Date.now() - binding.updatedAt < NEGATIVE_CACHE_MS) return "";
    }
    if (!opts.allowSearch) return "";
    const found = await api.searchGalgameId(game);
    await db.writeBinding(localId, found?.hikarinagiId || "", false, found?.matchedTitle || "");
    return found?.hikarinagiId || "";
  }
  function loadGame(game, opts) {
    if (!game || !game.id) return Promise.resolve();
    const gameId = String(game.id);
    const force = Boolean(opts?.force);
    const sig = sourceSignature(game);
    const current = getEntry(gameId);
    const sourceChanged = current.status !== "idle" && current.sourceSig !== sig;
    if (!force && !sourceChanged) {
      const running = inflight.get(gameId);
      if (running) return running;
      if (current.status === "unmatched") return Promise.resolve();
      if (current.status === "ready" && current.detail) {
        const age = Date.now() - Number(current.fetchedAt || 0);
        if (age < getCacheTtlMs()) {
          return Promise.resolve();
        }
      }
    }
    const skipCache = force || sourceChanged;
    const allowSearch = force || getConfig().autoSearch !== false;
    let task;
    task = (async () => {
      const latestBefore = getEntry(gameId);
      try {
        setEntry(gameId, {
          status: latestBefore.detail && !sourceChanged ? latestBefore.status : "loading",
          sourceSig: sig,
          refreshing: Boolean(latestBefore.detail && !sourceChanged),
          error: ""
        });
        const hikarinagiId = await resolveHikarinagiIdForGame(game, { skipCache, allowSearch });
        if (!hikarinagiId) {
          setEntry(gameId, {
            ...createEmptyEntry(),
            status: "unmatched",
            sourceSig: sig
          });
          return;
        }
        const cached = await db.readCachedDetail(hikarinagiId);
        const ttlMs = getCacheTtlMs();
        const cacheFresh = Boolean(cached?.detail && Date.now() - cached.fetchedAt < ttlMs);
        if (cached?.detail) {
          setEntry(gameId, {
            status: "ready",
            hikarinagiId,
            sourceSig: sig,
            detail: cached.detail,
            fetchedAt: cached.fetchedAt,
            fromCache: true,
            refreshing: force || !cacheFresh,
            error: ""
          });
          if (!force && cacheFresh) {
            return;
          }
        }
        const fresh = await api.fetchGalgameDetail(hikarinagiId);
        const fetchedAt = await db.writeCachedDetail(hikarinagiId, fresh);
        setEntry(gameId, {
          status: "ready",
          hikarinagiId,
          sourceSig: sig,
          detail: fresh,
          fetchedAt,
          fromCache: false,
          refreshing: false,
          error: ""
        });
        if (force) {
          ctx.ui.toast(ctx.i18n.t("sync.updated"), "success");
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        ctx.logger.warn("\u62C9\u53D6 Hikarinagi \u8BE6\u60C5\u5931\u8D25:", msg);
        const latest = getEntry(gameId);
        if (latest.detail && !sourceChanged) {
          setEntry(gameId, { refreshing: false, error: msg });
        } else {
          setEntry(gameId, {
            status: "error",
            sourceSig: sig,
            detail: null,
            refreshing: false,
            error: msg
          });
        }
        if (force) {
          ctx.ui.toast(msg, "error");
        }
      } finally {
        if (inflight.get(gameId) === task) {
          inflight.delete(gameId);
        }
      }
    })();
    inflight.set(gameId, task);
    return task;
  }
  function useGameDetail(game) {
    const gameId = game?.id ? String(game.id) : "";
    const sig = sourceSignature(game);
    const [, setTick] = useState5(0);
    useEffect5(() => {
      if (!gameId) return void 0;
      const unsub = subscribeGame(gameId, () => setTick((n) => n + 1));
      void loadGame(game, { force: false });
      return unsub;
    }, [gameId, sig]);
    void configVersion;
    return getEntry(gameId);
  }
  return {
    getConfig,
    loadGame,
    useGameDetail
  };
}

// LunaBox-plugins/examples/hikarinagi-detail/src/index.tsx
function apply(ctx) {
  ctx.config.define({
    title: ctx.i18n.t("settings.title"),
    icon: "image-search-outline",
    fields: [
      {
        key: "cacheTtlHours",
        type: "number",
        label: ctx.i18n.t("settings.cache"),
        description: ctx.i18n.t("settings.cacheHint"),
        default: 24,
        min: 1,
        max: 720,
        step: 1
      },
      {
        key: "autoSearch",
        type: "boolean",
        label: ctx.i18n.t("settings.search"),
        description: ctx.i18n.t("settings.searchHint"),
        default: true
      },
      {
        key: "heroHeight",
        type: "number",
        label: ctx.i18n.t("settings.height"),
        description: ctx.i18n.t("settings.heightHint"),
        default: 560,
        min: 360,
        max: 760,
        step: 10
      },
      {
        key: "blurHeroBanner",
        type: "boolean",
        label: ctx.i18n.t("settings.blur"),
        description: ctx.i18n.t("settings.blurHint"),
        default: false
      }
    ]
  });
  const db = createCacheDB(ctx);
  const api = createHikarinagiApi(ctx);
  const store = createDetailStore(ctx, db, api);
  ctx.ui.slot("game.detail.hero", {
    id: "hikarinagi-hero",
    hideTabs: ["progress"],
    render: createHeroSection(ctx, store)
  });
  ctx.ui.slot("game.detail.tab", {
    id: "overview",
    title: ctx.i18n.t("overview.title"),
    icon: "file-document-outline",
    order: -10,
    render: createOverviewTab(ctx, store)
  });
  ctx.ui.slot("game.detail.tab", {
    id: "screenshots",
    title: ctx.i18n.t("shots.title"),
    icon: "image-multiple-outline",
    order: 1,
    render: createScreenshotsTab(ctx, store)
  });
  ctx.ui.slot("game.detail.aside", {
    id: "detail-info",
    render: createDetailAside(ctx, store)
  });
}
export {
  apply
};
