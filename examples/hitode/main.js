// src/index.tsx
import {
  Badge,
  Button,
  Column,
  Divider,
  Input,
  Row,
  Select,
  Text,
  useEffect,
  useRef,
  useState
} from "lunabox";

// src/runtime.ts
var defaultManifestUrl = "https://github.com/Saramanda9988/hitode/releases/download/player-latest/manifest.json";
function applyMirror(url, mirror) {
  const prefix = mirror.trim().replace(/\/+$/, "");
  return prefix && url.startsWith("https://github.com/") && !url.startsWith(prefix + "/") ? prefix + "/" + url : url;
}
function validName(name) {
  return typeof name === "string" && !!name.trim() && name !== "." && name !== ".." && !/[\/\\\x00]/.test(name);
}
function validArchivePath(path) {
  return path === void 0 || path === "" || typeof path === "string" && path.split("/").every(validName);
}
function validManifest(value) {
  const m = value;
  const validAsset = (asset) => typeof asset?.url === "string" && /^https?:\/\//i.test(asset.url) && typeof asset.sha256 === "string" && /^[a-f\d]{64}$/i.test(asset.sha256);
  return !!m?.player && !!m.wine && typeof m.player.version === "string" && !!m.player.version.trim() && validAsset(m.player) && validAsset(m.wine) && validName(m.wine.id) && validArchivePath(m.player.binary) && validArchivePath(m.wine.directory);
}
function createRuntime(ctx) {
  const t = ctx.i18n.t;
  const root = `${ctx.paths.data}/runtime`;
  const playerPath = `${root}/player/hitode-player`;
  const wineRoot = `${root}/wine`;
  const receipt = `${root}/installed.json`;
  let homePromise;
  function home() {
    homePromise ??= (async () => {
      const fallback = ctx.paths.data.match(/^\/Users\/[^/]+/)?.[0] ?? "";
      try {
        const result = await ctx.process.exec("sh", ["-c", 'printf %s "$HOME"'], { timeout: 2e3 });
        if (result.code === 0 && result.stdout.startsWith("/")) return result.stdout;
      } catch {
      }
      return fallback;
    })();
    return homePromise;
  }
  async function absolutePath(value) {
    const path = value.trim();
    if (path.startsWith("~/")) {
      const base = await home();
      return base ? base + path.slice(1) : "";
    }
    return path.startsWith("/") ? path : "";
  }
  async function readInstalled() {
    if (!await ctx.fs.exists(receipt)) return {};
    try {
      const saved = JSON.parse(await ctx.fs.readFile(receipt));
      if (!saved || typeof saved !== "object") return {};
      return Object.fromEntries(Object.entries(saved).filter(([, value]) => typeof value === "string"));
    } catch (err) {
      ctx.logger.warn(String(err));
      return {};
    }
  }
  async function resolvePlayerPath(cfg) {
    const custom = await absolutePath(cfg.playerPath);
    if (custom && await ctx.fs.exists(custom)) return custom;
    if (await ctx.fs.exists(playerPath)) return playerPath;
    const bundled = `${ctx.paths.plugin}/bin/hitode-player`;
    return await ctx.fs.exists(bundled) ? bundled : "";
  }
  async function isReadyWineDir(dir) {
    return await ctx.fs.exists(dir + "/.ready") || await ctx.fs.exists(dir + "/lib/wine");
  }
  async function scanWine(parent) {
    if (!await ctx.fs.exists(parent)) return "";
    const entries = await ctx.fs.readDir(parent).catch((err) => {
      ctx.logger.warn(String(err));
      return [];
    });
    for (const entry of entries) {
      const path = `${parent}/${entry.name}`;
      if (entry.is_dir && await isReadyWineDir(path)) return path;
    }
    return "";
  }
  async function resolveWineDistPath(cfg) {
    const custom = await absolutePath(cfg.wineDistPath);
    if (custom && await ctx.fs.exists(custom)) return custom;
    const { wineId } = await readInstalled();
    if (validName(wineId) && await isReadyWineDir(`${wineRoot}/${wineId}`)) return `${wineRoot}/${wineId}`;
    const managed = await scanWine(wineRoot);
    if (managed) return managed;
    const base = await home();
    return base ? scanWine(`${base}/Library/Application Support/org.hitode.launcher/runtime`) : "";
  }
  let activeInstall;
  let stage = null;
  const listeners = /* @__PURE__ */ new Set();
  function subscribeStage(fn) {
    listeners.add(fn);
    if (stage) fn(stage);
    return () => {
      listeners.delete(fn);
    };
  }
  function report(next) {
    stage = next;
    for (const listener of listeners) listener(next);
  }
  async function exec(command, args, timeout = 6e4) {
    const result = await ctx.process.exec(command, args, { timeout });
    if (result.code !== 0 || result.timedOut) {
      throw new Error(t("commandError", { command, code: result.code, detail: result.stderr.trim() }));
    }
    return result.stdout;
  }
  async function download(asset, mirror, archive, name) {
    const url = applyMirror(asset.url, mirror);
    if (!/^https?:\/\//i.test(url)) throw new Error(t("invalidManifest"));
    await exec("curl", ["-fSL", "--retry", "3", "-o", archive, url], 3e5);
    const output = await exec("shasum", ["-a", "256", archive]);
    const actual = output.trim().split(/\s+/, 1)[0];
    if (actual.toLowerCase() !== asset.sha256.toLowerCase()) {
      throw new Error(t("checksumError", { name }));
    }
  }
  async function install(cfg) {
    report("fetchingManifest");
    const url = applyMirror(cfg.manifestUrl.trim() || defaultManifestUrl, cfg.mirrorPrefix);
    const response = await fetch(url);
    if (!response.ok) throw new Error(t("manifestHttpError", { status: response.status }));
    const manifest = await response.json().catch(() => null);
    if (!validManifest(manifest)) throw new Error(t("invalidManifest"));
    const { player, wine } = manifest;
    const result = { playerVersion: player.version, wineId: wine.id };
    const installed = await readInstalled();
    const winePath = `${wineRoot}/${wine.id}`;
    const needPlayer = !await ctx.fs.exists(playerPath) || installed.playerSha256?.toLowerCase() !== player.sha256.toLowerCase();
    const needWine = !await isReadyWineDir(winePath) || installed.wineSha256?.toLowerCase() !== wine.sha256.toLowerCase();
    if (!needPlayer && !needWine) return { updated: false, ...result };
    const tmp = `${root}/tmp`;
    await ctx.fs.mkdir(tmp);
    await ctx.fs.mkdir(`${root}/player`);
    await ctx.fs.mkdir(wineRoot);
    const work = `${tmp}/install-${crypto.randomUUID()}`;
    await ctx.fs.mkdir(work);
    const replacements = [];
    const moves = [];
    async function move(from, to) {
      await exec("mv", ["-f", from, to]);
      moves.push([from, to]);
    }
    let clean = true;
    try {
      if (needPlayer) {
        report("downloadingPlayer");
        const archive = `${work}/player.tar.gz`;
        const dir = `${work}/player`;
        await download(player, cfg.mirrorPrefix, archive, "hitode-player");
        await ctx.fs.mkdir(dir);
        await exec("tar", ["-xzf", archive, "-C", dir]);
        const binary = `${dir}/${player.binary || "hitode-player"}`;
        await exec("chmod", ["755", binary]);
        replacements.push([binary, playerPath]);
      }
      if (needWine) {
        report("downloadingWine");
        const archive = `${work}/wine.tar.xz`;
        const dir = `${work}/wine`;
        await download(wine, cfg.mirrorPrefix, archive, "Wine");
        report("extractingWine");
        await ctx.fs.mkdir(dir);
        await exec("tar", ["-xJf", archive, "-C", dir], 18e4);
        const subdir = wine.directory && `${dir}/${wine.directory}`;
        const source = subdir && await ctx.fs.exists(subdir) ? subdir : dir;
        await ctx.fs.writeFile(source + "/.ready", "");
        replacements.push([source, winePath]);
      }
      const metadata = {
        ...result,
        playerSha256: player.sha256,
        wineSha256: wine.sha256,
        updatedAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      const stagedReceipt = `${work}/installed.json`;
      await ctx.fs.writeFile(stagedReceipt, JSON.stringify(metadata, null, 2));
      replacements.push([stagedReceipt, receipt]);
      if (await ctx.fs.exists(receipt)) await move(receipt, `${work}/previous-receipt`);
      for (const [source, dest] of replacements) {
        if (await ctx.fs.exists(dest)) await move(dest, `${work}/previous-${moves.length}`);
        await move(source, dest);
      }
      return { updated: true, ...result };
    } catch (err) {
      for (const [from, to] of moves.reverse()) {
        try {
          await exec("mv", ["-f", to, from]);
        } catch (restoreError) {
          clean = false;
          ctx.logger.warn(String(restoreError), work);
          break;
        }
      }
      throw err;
    } finally {
      if (clean) await ctx.fs.remove(work).catch((err) => ctx.logger.warn(String(err)));
    }
  }
  function installOrUpdateRuntime(cfg, onStage) {
    const unsubscribe = onStage && subscribeStage((next) => {
      if (next) onStage(next);
    });
    activeInstall ??= install(cfg).finally(() => {
      activeInstall = void 0;
      report(null);
    });
    return unsubscribe ? activeInstall.finally(unsubscribe) : activeInstall;
  }
  return { readInstalled, resolvePlayerPath, resolveWineDistPath, installOrUpdateRuntime, subscribeStage };
}

// src/index.tsx
import { jsx, jsxs } from "lunabox/jsx-runtime";
var choices = {
  codepage: ["auto", "932", "936", "950"],
  scaling: ["fit", "integer", "stretch"],
  upscaler: ["off", "anime4k", "cunny", "artcnn", "k7"],
  showFps: ["off", "on"],
  fontSmoothing: ["auto", "on", "off"],
  fastForwardToggle: ["off", "on"]
};
var FONT_ALIASES = {
  fontGothic: ["\uFF2D\uFF33 \u30B4\u30B7\u30C3\u30AF", "\uFF2D\uFF33 \uFF30\u30B4\u30B7\u30C3\u30AF", "MS Gothic", "MS PGothic"],
  fontMincho: ["\uFF2D\uFF33 \u660E\u671D", "\uFF2D\uFF33 \uFF30\u660E\u671D", "MS Mincho", "MS PMincho"],
  fontChinese: [
    "SimSun",
    "NSimSun",
    "SimHei",
    "Microsoft YaHei",
    "Microsoft YaHei UI",
    "\u5B8B\u4F53",
    "\u65B0\u5B8B\u4F53",
    "\u9ED1\u4F53",
    "\u5FAE\u8F6F\u96C5\u9ED1",
    "MingLiU",
    "PMingLiU",
    "Microsoft JhengHei",
    "Microsoft JhengHei UI",
    "\u7D30\u660E\u9AD4",
    "\u65B0\u7D30\u660E\u9AD4",
    "\u5FAE\u8EDF\u6B63\u9ED1\u9AD4"
  ]
};
var AUTO_FONT_VALUE = "__auto__";
var fontSlots = ["fontGothic", "fontMincho", "fontChinese"];
var defaults = {
  manifestUrl: defaultManifestUrl,
  mirrorPrefix: "",
  playerPath: "",
  wineDistPath: "",
  defaultCodepage: "auto",
  defaultScaling: "fit",
  defaultUpscaler: "anime4k",
  showFps: false,
  fontGothic: "",
  fontMincho: "",
  fontChinese: "",
  defaultFont: "",
  fontSmoothing: "auto",
  defaultVolume: 100,
  fastForwardToggle: false
};
function volume(value, fallback) {
  if (typeof value !== "number" && (typeof value !== "string" || !value.trim())) return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n))) : fallback;
}
function splitArgs(input, quoteError) {
  const args = [];
  let word = "";
  let quote = "";
  let started = false;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    const next = input[i + 1];
    if (ch === "\\" && next && quote !== "'" && (next === '"' || next === "\\" || !quote && (next === "'" || /\s/.test(next)))) {
      word += next;
      i++;
    } else if (quote) {
      if (ch === quote) quote = "";
      else word += ch;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (/\s/.test(ch)) {
      if (started) args.push(word);
      word = "";
      started = false;
      continue;
    } else {
      word += ch;
    }
    started = true;
  }
  if (quote) throw new Error(quoteError);
  if (started) args.push(word);
  return args;
}
function appendFontArgs(args, settings, cfg) {
  const legacyFont = settings.fontFamily?.trim() || cfg.defaultFont.trim();
  if (legacyFont) {
    args.push("--font", legacyFont.includes("=") ? legacyFont : `*=${legacyFont}`);
  }
  for (const slot of fontSlots) {
    const family = settings[slot]?.trim() || cfg[slot].trim();
    if (!family) continue;
    for (const alias of FONT_ALIASES[slot]) {
      args.push("--font", `${alias}=${family}`);
    }
  }
}
function apply(ctx) {
  const t = ctx.i18n.t;
  const runtime = createRuntime(ctx);
  const { resolvePlayerPath, resolveWineDistPath, installOrUpdateRuntime } = runtime;
  const config = () => ({ ...defaults, ...ctx.config.get() });
  const readGame = (id) => ctx.storage.get(`game:${id}`) ?? {};
  const optionLabel = (key, value) => {
    if (key === "fontSmoothing" && value === "auto") return t("followGame");
    if (key === "fastForwardToggle") return t(value === "on" ? "ffToggle" : "ffHold");
    return t(value);
  };
  const optionsFor = (key) => choices[key].map((value) => ({ value, label: optionLabel(key, value) }));
  function useRuntimeState() {
    const [cfg, setConfig] = useState(config);
    const [player, setPlayer] = useState(null);
    const [wine, setWine] = useState(null);
    const [version, setVersion] = useState("");
    const [stage, setStage] = useState(null);
    const [revision, setRevision] = useState(0);
    const installing = stage !== null;
    useEffect(() => runtime.subscribeStage((next) => {
      setStage(next);
      if (next === null) setRevision((n) => n + 1);
    }), []);
    useEffect(() => ctx.config.onChange(() => setConfig(config())), []);
    useEffect(() => {
      let active = true;
      setPlayer(null);
      setWine(null);
      setVersion("");
      const check = async (resolve, set) => {
        try {
          const path = await resolve();
          if (active) set(path);
        } catch (err) {
          ctx.logger.warn(String(err));
          if (active) set("");
        }
      };
      void check(() => resolvePlayerPath(cfg), setPlayer);
      void check(() => resolveWineDistPath(cfg), setWine);
      void check(async () => (await runtime.readInstalled()).playerVersion || "", setVersion);
      return () => {
        active = false;
      };
    }, [cfg.playerPath, cfg.wineDistPath, revision]);
    return {
      cfg,
      player,
      wine,
      version,
      stage,
      installing,
      runtimeMissing: player === "" || wine === "",
      runtimeReady: !!player && !!wine
    };
  }
  function runtimeBadge(name, path) {
    const status = path === null ? "checking" : path ? "found" : "missing";
    return /* @__PURE__ */ jsx(
      Badge,
      {
        label: t(status, { name: t(name) }),
        tone: path === null ? "default" : path ? "success" : "warning"
      }
    );
  }
  ctx.ui.slot("settings.section", {
    id: "hitode-runtime",
    title: t("runtimeTitle"),
    icon: "package-variant",
    render: () => {
      const { player, wine, version, stage, installing, runtimeReady } = useRuntimeState();
      async function updateRuntime() {
        try {
          const result = await installOrUpdateRuntime(config());
          ctx.ui.toast(t(result.updated ? "runtimeInstalled" : "runtimeCurrent", { version: result.playerVersion }), "success");
        } catch (err) {
          ctx.ui.toast(t("installError", { detail: err instanceof Error ? err.message : String(err) }), "error");
        }
      }
      return /* @__PURE__ */ jsxs(Column, { k: "runtime-section", width: "full", gap: "sm", children: [
        /* @__PURE__ */ jsxs(Row, { k: "runtime-status", width: "full", align: "center", justify: "between", gap: "sm", wrap: true, children: [
          /* @__PURE__ */ jsxs(Row, { k: "runtime-badges", align: "center", gap: "sm", wrap: true, children: [
            runtimeBadge("player", player),
            runtimeBadge("wine", wine),
            !!version && /* @__PURE__ */ jsx(Badge, { label: t("installedVersion", { version }) })
          ] }),
          /* @__PURE__ */ jsx(
            Button,
            {
              label: t(runtimeReady ? "updateRuntime" : "installRuntime"),
              variant: runtimeReady ? "secondary" : "primary",
              size: "sm",
              loading: installing,
              disabled: installing || player === null || wine === null,
              onPress: updateRuntime
            }
          )
        ] }),
        stage && /* @__PURE__ */ jsx(Text, { k: "runtime-stage", text: t(stage), size: "sm", tone: "muted", wrap: true }),
        /* @__PURE__ */ jsx(Text, { text: t("runtimeManageHint"), size: "xs", tone: "muted", wrap: true })
      ] });
    }
  });
  ctx.config.define({
    title: t("globalTitle"),
    icon: "tune-variant",
    fields: [
      { key: "defaultCodepage", type: "enum", label: t("codepage"), description: t("codepageHint"), options: optionsFor("codepage"), default: defaults.defaultCodepage },
      { key: "defaultScaling", type: "enum", label: t("scaling"), options: optionsFor("scaling"), default: defaults.defaultScaling },
      { key: "defaultUpscaler", type: "enum", label: t("upscaler"), options: optionsFor("upscaler"), default: defaults.defaultUpscaler },
      { key: "showFps", type: "boolean", label: t("showFps"), description: t("showFpsHint"), default: false },
      { key: "fontGothic", type: "string", label: t("fontGothic"), description: t("fontSlotHint"), default: "" },
      { key: "fontMincho", type: "string", label: t("fontMincho"), description: t("fontSlotHint"), default: "" },
      { key: "fontChinese", type: "string", label: t("fontChinese"), description: t("fontSlotHint"), default: "" },
      { key: "fontSmoothing", type: "enum", label: t("fontSmoothing"), options: optionsFor("fontSmoothing"), default: defaults.fontSmoothing },
      { key: "fastForwardToggle", type: "boolean", label: t("fastForwardToggle"), default: false },
      { key: "defaultVolume", type: "number", label: t("volume"), min: 0, max: 100, step: 1, default: defaults.defaultVolume },
      { key: "playerPath", type: "string", label: t("playerPath"), description: t("playerHint"), default: "" },
      { key: "wineDistPath", type: "string", label: t("wineDistPath"), description: t("wineHint"), default: "" },
      { key: "manifestUrl", type: "string", label: t("manifestUrl"), default: defaultManifestUrl },
      { key: "mirrorPrefix", type: "string", label: t("mirrorPrefix"), description: t("mirrorHint"), default: "" }
    ]
  });
  ctx.launchers.register({
    id: "hitode",
    name: {
      "zh-CN": "Hitode (ARM64 \u72EC\u7ACB\u64AD\u653E\u5668)",
      "zh-TW": "Hitode\uFF08ARM64 \u7368\u7ACB\u64AD\u653E\u5668\uFF09",
      "en-US": "Hitode (ARM64 Player)",
      "ja-JP": "Hitode\uFF08ARM64 \u72EC\u7ACB\u30D7\u30EC\u30A4\u30E4\u30FC\uFF09"
    },
    description: {
      "zh-CN": "\u4F7F\u7528\u72EC\u7ACB Hitode \u8FDB\u7A0B\u539F\u751F\u8FD0\u884C 32 \u4F4D Windows \u89C6\u89C9\u5C0F\u8BF4\uFF0C\u652F\u6301\u7F16\u7801\u5207\u6362\u3001\u5B57\u4F53\u66FF\u6362\u3001Metal \u8D85\u5206\u4E0E\u865A\u62DF\u5149\u9A71",
      "zh-TW": "\u4F7F\u7528\u7368\u7ACB Hitode \u8655\u7406\u7A0B\u5E8F\u539F\u751F\u57F7\u884C 32 \u4F4D\u5143 Windows \u8996\u89BA\u5C0F\u8AAA\uFF0C\u652F\u63F4\u7DE8\u78BC\u5207\u63DB\u3001\u5B57\u578B\u66FF\u63DB\u3001Metal \u8D85\u89E3\u6790\u5EA6\u8207\u865B\u64EC\u5149\u789F\u6A5F",
      "en-US": "Run 32-bit Windows visual novels in an isolated Hitode subprocess with encoding selection, font mapping, Metal upscaling, and virtual discs",
      "ja-JP": "\u72EC\u7ACB\u3057\u305F Hitode \u30D7\u30ED\u30BB\u30B9\u3067 32 \u30D3\u30C3\u30C8 Windows \u30D3\u30B8\u30E5\u30A2\u30EB\u30CE\u30D9\u30EB\u3092\u30CD\u30A4\u30C6\u30A3\u30D6\u5B9F\u884C\u3057\u307E\u3059\uFF08\u6587\u5B57\u30B3\u30FC\u30C9\u5207\u66FF\u30FB\u30D5\u30A9\u30F3\u30C8\u7F6E\u63DB\u30FBMetal \u8D85\u89E3\u50CF\u30FB\u4EEE\u60F3\u30C9\u30E9\u30A4\u30D6\u5BFE\u5FDC\uFF09"
    },
    platforms: ["darwin"],
    extensions: [".exe", ".bat"],
    supportsArgs: false,
    supportsPrefix: false,
    tracking: "launcher",
    timeout: 6e5,
    async plan({ game, options }) {
      if (!game.path) throw new Error(t("exeMissing"));
      const cfg = config();
      const detect = () => Promise.all([resolvePlayerPath(cfg), resolveWineDistPath(cfg)]);
      let [player, wine] = await detect();
      if (!player || !wine) {
        const confirmed = await ctx.ui.confirm({
          title: t("installPromptTitle"),
          message: t("installPromptMessage"),
          confirmText: t("installRuntime"),
          cancelText: t("cancel")
        });
        if (!confirmed) return { cancel: true, reason: t("runtimeInstallCancelled") };
        await installOrUpdateRuntime(cfg);
        [player, wine] = await detect();
        if (!player) throw new Error(t("playerMissing"));
        if (!wine) throw new Error(t("wineMissing"));
      }
      const settings = readGame(game.id);
      const prefix = options.wine_prefix || game.wine_prefix || `${ctx.paths.data}/prefixes/${game.id}`;
      const args = [
        "--exe",
        game.path,
        "--wine",
        wine,
        "--wine-prefix",
        prefix,
        "--data-dir",
        `${ctx.paths.data}/games/${game.id}`,
        "--title",
        game.name,
        "--codepage",
        settings.codepage || cfg.defaultCodepage,
        "--upscaler",
        settings.upscaler || cfg.defaultUpscaler,
        "--scaling",
        settings.scaling || cfg.defaultScaling,
        "--volume",
        String(volume(settings.volume, volume(cfg.defaultVolume, 100)))
      ];
      const fallbackIcon = `${ctx.paths.plugin}/assets/lunabox-icon.png`;
      if (await ctx.fs.exists(fallbackIcon)) args.push("--icon", fallbackIcon);
      const smoothing = settings.fontSmoothing || cfg.fontSmoothing;
      if (smoothing === "on" || smoothing === "off") args.push("--font-smoothing", smoothing);
      appendFontArgs(args, settings, cfg);
      if (settings.fontFile?.trim()) args.push("--font-file", settings.fontFile.trim());
      if (settings.cdromD?.trim()) args.push("--cdrom", "D=" + settings.cdromD.trim());
      if (settings.cdromE?.trim()) args.push("--cdrom", "E=" + settings.cdromE.trim());
      if (settings.fastForwardToggle ? settings.fastForwardToggle === "on" : cfg.fastForwardToggle)
        args.push("--fast-forward-toggle");
      if (settings.showFps ? settings.showFps === "on" : cfg.showFps)
        args.push("--show-fps");
      args.push(...splitArgs(options.wine_args || game.wine_args || "", t("badQuote")));
      const slash = game.path.lastIndexOf("/");
      const dir = slash < 0 ? "." : game.path.slice(0, slash) || "/";
      return { file: player, args, dir, env: {}, displayName: game.name };
    }
  });
  ctx.ui.slot("game.launch.compat", {
    id: "hitode-game-config",
    title: t("gameTitle"),
    when: ({ runner }) => runner === "plugin:hitode/hitode",
    render: ({ gameId }) => {
      const [settings, setSettings] = useState(() => readGame(gameId));
      const { cfg, player, wine, stage, installing, runtimeMissing } = useRuntimeState();
      const [listingSlot, setListingSlot] = useState(null);
      const fontCache = useRef(null);
      const fontRequest = useRef(0);
      useEffect(() => {
        setSettings(readGame(gameId));
        setListingSlot(null);
        return () => {
          fontRequest.current++;
        };
      }, [gameId]);
      function save(patch) {
        const next = { ...readGame(gameId), ...patch };
        ctx.storage.set(`game:${gameId}`, next);
        setSettings(next);
      }
      async function loadFontFamilies(playerBin) {
        if (fontCache.current && fontCache.current.player === playerBin) {
          return fontCache.current.families;
        }
        const result = await ctx.process.exec(playerBin, ["--list-fonts"], { timeout: 1e4 });
        if (result.timedOut || result.truncated) throw new Error(t("fontIncomplete"));
        if (result.code !== 0) throw new Error(result.stderr.trim() || String(result.code));
        const output = result.stdout.trim();
        const list = output.startsWith("[") ? JSON.parse(output) : output.split(/\r?\n/);
        if (!Array.isArray(list)) throw new Error(t("fontIncomplete"));
        const families = [...new Set(list.filter((v) => typeof v === "string").map((v) => v.trim()).filter(Boolean))].sort();
        if (!families.length) throw new Error(t("fontEmpty"));
        fontCache.current = { player: playerBin, families };
        return families;
      }
      async function chooseFont(slot) {
        if (!player) return;
        const request = ++fontRequest.current;
        setListingSlot(slot);
        try {
          const families = await loadFontFamilies(player);
          if (fontRequest.current !== request) return;
          const current = readGame(gameId)[slot]?.trim() || "";
          const picked = await ctx.ui.select({
            title: t("chooseFontFor", { target: t(slot) }),
            default: current || AUTO_FONT_VALUE,
            options: [
              { value: AUTO_FONT_VALUE, label: t("auto") },
              ...families.map((value) => ({ value, label: value }))
            ]
          });
          if (picked && fontRequest.current === request) {
            save({ [slot]: picked === AUTO_FONT_VALUE ? "" : picked });
          }
        } catch (err) {
          if (fontRequest.current === request)
            ctx.ui.toast(t("fontError", { detail: err instanceof Error ? err.message : String(err) }), "error");
        } finally {
          if (fontRequest.current === request) setListingSlot(null);
        }
      }
      function sectionTitle(key) {
        return /* @__PURE__ */ jsx(Text, { k: key, text: t(key), size: "sm", weight: "semibold", tone: "muted" });
      }
      function field(key, control, hintKey) {
        return /* @__PURE__ */ jsxs(Column, { k: key, gap: "xs", children: [
          /* @__PURE__ */ jsx(Text, { text: t(key), weight: "medium" }),
          control,
          hintKey && /* @__PURE__ */ jsx(Text, { text: t(hintKey), size: "xs", tone: "muted", wrap: true })
        ] });
      }
      function choice(key, hintKey) {
        const options = [{ value: "", label: t("inherit") }, ...optionsFor(key)];
        return field(key, /* @__PURE__ */ jsx(
          Select,
          {
            value: settings[key] || "",
            options,
            onChange: (value) => save({ [key]: value })
          }
        ), hintKey);
      }
      function input(key, hint) {
        return field(key, /* @__PURE__ */ jsx(
          Input,
          {
            value: settings[key] || "",
            placeholder: t(hint),
            onChange: (value) => save({ [key]: value })
          }
        ));
      }
      function fontRow(slot) {
        const override = settings[slot]?.trim() || "";
        const inherited = cfg[slot].trim();
        const display = override || (inherited ? t("inheritedValue", { value: inherited }) : t("auto"));
        return /* @__PURE__ */ jsxs(Row, { k: slot, align: "center", justify: "between", gap: "sm", children: [
          /* @__PURE__ */ jsxs(Column, { gap: "xs", children: [
            /* @__PURE__ */ jsx(Text, { text: t(slot), weight: "medium" }),
            /* @__PURE__ */ jsx(Text, { text: display, size: "xs", tone: override ? "accent" : "muted" })
          ] }),
          /* @__PURE__ */ jsxs(Row, { align: "center", gap: "xs", children: [
            !!override && /* @__PURE__ */ jsx(
              Button,
              {
                label: t("restoreAuto"),
                variant: "ghost",
                size: "sm",
                onPress: () => save({ [slot]: "" })
              }
            ),
            /* @__PURE__ */ jsx(
              Button,
              {
                label: t("chooseFont"),
                variant: "secondary",
                size: "sm",
                disabled: !player || listingSlot !== null,
                loading: listingSlot === slot,
                onPress: () => chooseFont(slot)
              }
            )
          ] })
        ] });
      }
      const showSecondDisc = !!(settings.cdromD?.trim() || settings.cdromE?.trim());
      return /* @__PURE__ */ jsxs(Column, { gap: "md", children: [
        (runtimeMissing || installing) && /* @__PURE__ */ jsxs(Column, { k: "runtime-notice", gap: "sm", children: [
          /* @__PURE__ */ jsxs(Row, { k: "runtime-badges", gap: "sm", wrap: true, children: [
            runtimeBadge("player", player),
            runtimeBadge("wine", wine)
          ] }),
          /* @__PURE__ */ jsx(Text, { text: t(stage ?? "runtimeMissingHint"), size: "xs", tone: "muted", wrap: true }),
          /* @__PURE__ */ jsx(Divider, { subtle: true })
        ] }),
        sectionTitle("sectionRun"),
        choice("codepage", "codepageHint"),
        /* @__PURE__ */ jsx(Divider, { subtle: true }),
        sectionTitle("sectionDisplay"),
        choice("scaling"),
        choice("upscaler"),
        choice("showFps"),
        /* @__PURE__ */ jsx(Divider, { subtle: true }),
        sectionTitle("sectionFont"),
        /* @__PURE__ */ jsx(Text, { text: t("fontEffectHint"), size: "xs", tone: "muted", wrap: true }),
        fontRow("fontGothic"),
        fontRow("fontMincho"),
        fontRow("fontChinese"),
        choice("fontSmoothing"),
        input("fontFile", "fontFileHint"),
        /* @__PURE__ */ jsx(Divider, { subtle: true }),
        sectionTitle("sectionInputDisc"),
        choice("fastForwardToggle"),
        input("cdromD", "discHint"),
        showSecondDisc && input("cdromE", "discHint"),
        /* @__PURE__ */ jsx(Divider, { subtle: true }),
        /* @__PURE__ */ jsx(Row, { k: "footer-actions", align: "center", justify: "between", gap: "sm", wrap: true, children: /* @__PURE__ */ jsx(Button, { label: t("reset"), variant: "ghost", size: "sm", onPress: () => {
          fontRequest.current++;
          setListingSlot(null);
          ctx.storage.delete(`game:${gameId}`);
          setSettings({});
        } }) })
      ] });
    }
  });
}
export {
  apply
};
