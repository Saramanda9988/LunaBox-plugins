// src/index.tsx
import {
  Badge,
  Button,
  Column,
  Input,
  NumberInput,
  Row,
  Select,
  Switch,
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
  upscaler: ["off", "anime4k", "cunny", "artcnn", "k7"],
  scaling: ["fit", "integer", "stretch"],
  fontSmoothing: ["auto", "on", "off"],
  fastForwardToggle: ["on", "off"]
};
var defaults = {
  manifestUrl: defaultManifestUrl,
  mirrorPrefix: "",
  playerPath: "",
  wineDistPath: "",
  defaultCodepage: "auto",
  defaultUpscaler: "anime4k",
  defaultScaling: "fit",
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
function apply(ctx) {
  const t = ctx.i18n.t;
  const runtime = createRuntime(ctx);
  const { resolvePlayerPath, resolveWineDistPath, installOrUpdateRuntime } = runtime;
  const config = () => ({ ...defaults, ...ctx.config.get() });
  const readGame = (id) => ctx.storage.get(`game:${id}`) ?? {};
  const optionsFor = (key) => choices[key].map((value) => ({ value, label: t(value) }));
  ctx.config.define({
    title: t("globalTitle"),
    fields: [
      { key: "playerPath", type: "string", label: t("playerPath"), description: t("playerHint"), default: "" },
      { key: "wineDistPath", type: "string", label: t("wineDistPath"), description: t("wineHint"), default: "" },
      { key: "manifestUrl", type: "string", label: t("manifestUrl"), default: defaultManifestUrl },
      { key: "mirrorPrefix", type: "string", label: t("mirrorPrefix"), description: t("mirrorHint"), default: "" },
      { key: "defaultCodepage", type: "enum", label: t("codepage"), options: optionsFor("codepage"), default: defaults.defaultCodepage },
      { key: "defaultUpscaler", type: "enum", label: t("upscaler"), options: optionsFor("upscaler"), default: defaults.defaultUpscaler },
      { key: "defaultScaling", type: "enum", label: t("scaling"), options: optionsFor("scaling"), default: defaults.defaultScaling },
      { key: "defaultFont", type: "string", label: t("fontFamily"), description: t("fontHint"), default: "" },
      { key: "fontSmoothing", type: "enum", label: t("fontSmoothing"), options: optionsFor("fontSmoothing"), default: defaults.fontSmoothing },
      { key: "defaultVolume", type: "number", label: t("volume"), min: 0, max: 100, step: 1, default: defaults.defaultVolume },
      { key: "fastForwardToggle", type: "boolean", label: t("fastForwardToggle"), default: false }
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
      "zh-CN": "\u4F7F\u7528\u72EC\u7ACB Hitode \u8FDB\u7A0B\u539F\u751F\u8FD0\u884C 32 \u4F4D Windows \u89C6\u89C9\u5C0F\u8BF4\uFF0C\u652F\u6301 Metal \u8D85\u5206\u3001\u5B57\u4F53\u66FF\u6362\u3001\u865A\u62DF\u5149\u9A71\u4E0E\u60AC\u6D6E\u63A7\u5236\u680F",
      "zh-TW": "\u4F7F\u7528\u7368\u7ACB Hitode \u8655\u7406\u7A0B\u5E8F\u539F\u751F\u57F7\u884C 32 \u4F4D\u5143 Windows \u8996\u89BA\u5C0F\u8AAA\uFF0C\u652F\u63F4 Metal \u8D85\u89E3\u6790\u5EA6\u3001\u5B57\u578B\u66FF\u63DB\u3001\u865B\u64EC\u5149\u789F\u6A5F\u8207\u61F8\u6D6E\u63A7\u5236\u5217",
      "en-US": "Run 32-bit Windows visual novels in an isolated Hitode subprocess with Metal upscaling, font overrides, virtual discs, and HUD overlay",
      "ja-JP": "\u72EC\u7ACB\u3057\u305F Hitode \u30D7\u30ED\u30BB\u30B9\u3067 32 \u30D3\u30C3\u30C8 Windows \u30D3\u30B8\u30E5\u30A2\u30EB\u30CE\u30D9\u30EB\u3092\u30CD\u30A4\u30C6\u30A3\u30D6\u5B9F\u884C\u3057\u307E\u3059\uFF08Metal \u8D85\u89E3\u50CF\u30FB\u30D5\u30A9\u30F3\u30C8\u7F6E\u63DB\u30FB\u4EEE\u60F3\u30C9\u30E9\u30A4\u30D6\u30FBHUD \u30AA\u30FC\u30D0\u30FC\u30EC\u30A4\u5BFE\u5FDC\uFF09"
    },
    platforms: ["darwin"],
    extensions: [".exe", ".bat"],
    supportsArgs: true,
    supportsPrefix: true,
    prefixLabel: {
      "zh-CN": "Hitode Prefix \u76EE\u5F55",
      "zh-TW": "Hitode Prefix \u76EE\u9304",
      "en-US": "Hitode Prefix Directory",
      "ja-JP": "Hitode Prefix \u30C7\u30A3\u30EC\u30AF\u30C8\u30EA"
    },
    prefixHint: {
      "zh-CN": "\u7559\u7A7A\u65F6\u81EA\u52A8\u5728\u63D2\u4EF6\u6570\u636E\u76EE\u5F55\u4E0B\u4E3A\u6BCF\u4E2A\u6E38\u620F\u521B\u5EFA\u72EC\u7ACB Prefix",
      "zh-TW": "\u7559\u7A7A\u6642\u81EA\u52D5\u5728\u5916\u639B\u8CC7\u6599\u76EE\u9304\u4E0B\u70BA\u6BCF\u500B\u904A\u6232\u5EFA\u7ACB\u7368\u7ACB Prefix",
      "en-US": "Leave empty to use an isolated per-game prefix in plugin data dir",
      "ja-JP": "\u7A7A\u6B04\u306E\u5834\u5408\u3001\u30D7\u30E9\u30B0\u30A4\u30F3\u30C7\u30FC\u30BF\u30C7\u30A3\u30EC\u30AF\u30C8\u30EA\u5185\u306B\u30B2\u30FC\u30E0\u3054\u3068\u306E\u72EC\u7ACB\u3057\u305F Prefix \u3092\u81EA\u52D5\u4F5C\u6210\u3057\u307E\u3059"
    },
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
      const font = settings.fontFamily?.trim() || cfg.defaultFont.trim();
      if (font) args.push("--font", font.includes("=") ? font : `*=${font}`);
      if (settings.fontFile?.trim()) args.push("--font-file", settings.fontFile.trim());
      if (settings.cdromD?.trim()) args.push("--cdrom", "D=" + settings.cdromD.trim());
      if (settings.cdromE?.trim()) args.push("--cdrom", "E=" + settings.cdromE.trim());
      if (settings.fastForwardToggle ? settings.fastForwardToggle === "on" : cfg.fastForwardToggle)
        args.push("--fast-forward-toggle");
      if (settings.d3d9Sm3) args.push("--d3d9-sm3");
      if (settings.noCodeCache) args.push("--no-code-cache");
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
      const [listing, setListing] = useState(false);
      const fontRequest = useRef(0);
      useEffect(() => {
        setSettings(readGame(gameId));
        setListing(false);
        return () => {
          fontRequest.current++;
        };
      }, [gameId]);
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
      async function updateRuntime() {
        try {
          const result = await installOrUpdateRuntime(cfg);
          ctx.ui.toast(t(result.updated ? "runtimeInstalled" : "runtimeCurrent", { version: result.playerVersion }), "success");
        } catch (err) {
          ctx.ui.toast(t("installError", { detail: err instanceof Error ? err.message : String(err) }), "error");
        }
      }
      function save(patch) {
        const next = { ...readGame(gameId), ...patch };
        ctx.storage.set(`game:${gameId}`, next);
        setSettings(next);
      }
      async function chooseFont() {
        if (!player) return;
        const request = ++fontRequest.current;
        setListing(true);
        try {
          const result = await ctx.process.exec(player, ["--list-fonts"], { timeout: 1e4 });
          if (fontRequest.current !== request) return;
          if (result.timedOut || result.truncated) throw new Error(t("fontIncomplete"));
          if (result.code !== 0) throw new Error(result.stderr.trim() || String(result.code));
          const output = result.stdout.trim();
          const list = output.startsWith("[") ? JSON.parse(output) : output.split(/\r?\n/);
          if (!Array.isArray(list)) throw new Error(t("fontIncomplete"));
          const families = [...new Set(list.filter((v) => typeof v === "string").map((v) => v.trim()).filter(Boolean))].sort();
          if (!families.length) throw new Error(t("fontEmpty"));
          const font = await ctx.ui.select({
            title: t("chooseFont"),
            default: readGame(gameId).fontFamily || cfg.defaultFont,
            options: families.map((value) => ({ value, label: value }))
          });
          if (font && fontRequest.current === request) save({ fontFamily: font });
        } catch (err) {
          if (fontRequest.current === request)
            ctx.ui.toast(t("fontError", { detail: err instanceof Error ? err.message : String(err) }), "error");
        } finally {
          if (fontRequest.current === request) setListing(false);
        }
      }
      function field(key, control) {
        return /* @__PURE__ */ jsxs(Column, { k: key, gap: "xs", children: [
          /* @__PURE__ */ jsx(Text, { text: t(key), weight: "medium" }),
          control
        ] });
      }
      function choice(key) {
        const options = [{ value: "", label: t("inherit") }, ...optionsFor(key)];
        return field(key, /* @__PURE__ */ jsx(
          Select,
          {
            value: settings[key] || "",
            options,
            onChange: (value) => save({ [key]: value })
          }
        ));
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
      function toggle(key, checked, onChange) {
        return /* @__PURE__ */ jsxs(Row, { k: key, align: "center", justify: "between", gap: "sm", children: [
          /* @__PURE__ */ jsx(Text, { text: t(key) }),
          /* @__PURE__ */ jsx(Switch, { checked, onChange })
        ] });
      }
      function badge(name, path) {
        const status = path === null ? "checking" : path ? "found" : "missing";
        return /* @__PURE__ */ jsx(
          Badge,
          {
            label: t(status, { name: t(name) }),
            tone: path === null ? "default" : path ? "success" : "warning"
          }
        );
      }
      const customVolume = settings.volume !== void 0 && settings.volume !== "";
      const defaultVolume = volume(cfg.defaultVolume, 100);
      return /* @__PURE__ */ jsxs(Column, { gap: "md", children: [
        /* @__PURE__ */ jsxs(Row, { gap: "sm", wrap: true, children: [
          badge("player", player),
          badge("wine", wine),
          !!version && /* @__PURE__ */ jsx(Badge, { label: t("installedVersion", { version }) })
        ] }),
        /* @__PURE__ */ jsx(
          Button,
          {
            label: t(player && wine ? "updateRuntime" : "installRuntime"),
            loading: installing,
            disabled: installing || player === null || wine === null,
            onPress: updateRuntime
          }
        ),
        stage && /* @__PURE__ */ jsx(Text, { text: t(stage), size: "sm", tone: "muted", wrap: true }),
        choice("codepage"),
        choice("upscaler"),
        choice("scaling"),
        input("fontFamily", "inherit"),
        /* @__PURE__ */ jsx(Text, { text: t("fontHint"), size: "sm", tone: "muted", wrap: true }),
        /* @__PURE__ */ jsx(Button, { label: t("chooseFont"), disabled: !player || listing, loading: listing, onPress: chooseFont }),
        input("fontFile", "fontFileHint"),
        choice("fontSmoothing"),
        input("cdromD", "discHint"),
        input("cdromE", "discHint"),
        toggle("overrideVolume", customVolume, (enabled) => save({ volume: enabled ? defaultVolume : "" })),
        field("volume", /* @__PURE__ */ jsx(
          NumberInput,
          {
            value: volume(settings.volume, defaultVolume),
            min: 0,
            max: 100,
            step: 1,
            disabled: !customVolume,
            onChange: (value) => save({ volume: value })
          }
        )),
        choice("fastForwardToggle"),
        toggle("d3d9Sm3", !!settings.d3d9Sm3, (value) => save({ d3d9Sm3: value })),
        toggle("noCodeCache", !!settings.noCodeCache, (value) => save({ noCodeCache: value })),
        /* @__PURE__ */ jsx(Button, { label: t("reset"), onPress: () => {
          fontRequest.current++;
          setListing(false);
          ctx.storage.delete(`game:${gameId}`);
          setSettings({});
        } })
      ] });
    }
  });
}
export {
  apply
};
