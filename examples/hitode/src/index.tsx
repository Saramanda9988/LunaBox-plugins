import {
  Badge, Button, Column, Divider, Input, Row, Select, Text,
  useEffect, useRef, useState,
  type Context, type SelectOption, type VNode,
} from 'lunabox';
import { createRuntime, defaultManifestUrl, type RuntimeConfig, type InstallStage } from './runtime';

const choices = {
  codepage: ['auto', '932', '936', '950'],
  scaling: ['fit', 'integer', 'stretch'],
  upscaler: ['off', 'anime4k', 'cunny', 'artcnn', 'k7'],
  showFps: ['off', 'on'],
  fontSmoothing: ['auto', 'on', 'off'],
  fastForwardToggle: ['off', 'on'],
} as const;

const FONT_ALIASES = {
  fontGothic: ['ＭＳ ゴシック', 'ＭＳ Ｐゴシック', 'MS Gothic', 'MS PGothic'],
  fontMincho: ['ＭＳ 明朝', 'ＭＳ Ｐ明朝', 'MS Mincho', 'MS PMincho'],
  fontChinese: [
    'SimSun', 'NSimSun', 'SimHei', 'Microsoft YaHei', 'Microsoft YaHei UI',
    '宋体', '新宋体', '黑体', '微软雅黑',
    'MingLiU', 'PMingLiU', 'Microsoft JhengHei', 'Microsoft JhengHei UI',
    '細明體', '新細明體', '微軟正黑體',
  ],
} as const;

const AUTO_FONT_VALUE = '__auto__';

type ChoiceKey = keyof typeof choices;
type Choice<K extends ChoiceKey> = (typeof choices)[K][number];
type FontSlotKey = keyof typeof FONT_ALIASES;
type TextKey = 'fontFile' | 'cdromD' | 'cdromE';

const fontSlots: readonly FontSlotKey[] = ['fontGothic', 'fontMincho', 'fontChinese'];

type GameSettings = Partial<
  { [K in ChoiceKey]: '' | Choice<K> } &
  Record<FontSlotKey, string> &
  Record<TextKey, string> & {
    // Legacy keys kept for backward-compatible reads in plan().
    fontFamily: string;
    volume: string | number;
  }
>;

interface Config extends RuntimeConfig {
  defaultCodepage: Choice<'codepage'>;
  defaultScaling: Choice<'scaling'>;
  defaultUpscaler: Choice<'upscaler'>;
  showFps: boolean;
  fontGothic: string;
  fontMincho: string;
  fontChinese: string;
  defaultFont: string;
  fontSmoothing: Choice<'fontSmoothing'>;
  defaultVolume: number;
  fastForwardToggle: boolean;
}

const defaults: Config = {
  manifestUrl: defaultManifestUrl,
  mirrorPrefix: '',
  playerPath: '',
  wineDistPath: '',
  defaultCodepage: 'auto',
  defaultScaling: 'fit',
  defaultUpscaler: 'anime4k',
  showFps: false,
  fontGothic: '',
  fontMincho: '',
  fontChinese: '',
  defaultFont: '',
  fontSmoothing: 'auto',
  defaultVolume: 100,
  fastForwardToggle: false,
};

function volume(value: unknown, fallback: number): number {
  if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n))) : fallback;
}

// Tokenize without a shell. Retain literal backslashes in Windows paths and
// distinguish an explicitly empty argument from whitespace between arguments.
function splitArgs(input: string, quoteError: string): string[] {
  const args: string[] = [];
  let word = '';
  let quote = '';
  let started = false;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    const next = input[i + 1];
    if (ch === '\\' && next && quote !== "'" &&
        (next === '"' || next === '\\' || (!quote && (next === "'" || /\s/.test(next))))) {
      word += next;
      i++;
    } else if (quote) {
      if (ch === quote) quote = '';
      else word += ch;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (/\s/.test(ch)) {
      if (started) args.push(word);
      word = '';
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

function appendFontArgs(args: string[], settings: GameSettings, cfg: Config) {
  const legacyFont = settings.fontFamily?.trim() || cfg.defaultFont.trim();
  if (legacyFont) {
    args.push('--font', legacyFont.includes('=') ? legacyFont : `*=${legacyFont}`);
  }
  for (const slot of fontSlots) {
    const family = settings[slot]?.trim() || cfg[slot].trim();
    if (!family) continue;
    for (const alias of FONT_ALIASES[slot]) {
      args.push('--font', `${alias}=${family}`);
    }
  }
}

export function apply(ctx: Context) {
  const t = ctx.i18n.t;
  const runtime = createRuntime(ctx);
  const { resolvePlayerPath, resolveWineDistPath, installOrUpdateRuntime } = runtime;
  const config = (): Config => ({ ...defaults, ...ctx.config.get<Partial<Config>>() });
  const readGame = (id: string): GameSettings => ctx.storage.get<GameSettings>(`game:${id}`) ?? {};

  const optionLabel = (key: ChoiceKey, value: string): string => {
    if (key === 'fontSmoothing' && value === 'auto') return t('followGame');
    if (key === 'fastForwardToggle') return t(value === 'on' ? 'ffToggle' : 'ffHold');
    return t(value);
  };
  const optionsFor = (key: ChoiceKey): SelectOption[] =>
    choices[key].map(value => ({ value, label: optionLabel(key, value) }));

  function useRuntimeState() {
    const [cfg, setConfig] = useState(config);
    const [player, setPlayer] = useState<string | null>(null);
    const [wine, setWine] = useState<string | null>(null);
    const [version, setVersion] = useState('');
    const [stage, setStage] = useState<InstallStage | null>(null);
    const [revision, setRevision] = useState(0);
    const installing = stage !== null;

    useEffect(() => runtime.subscribeStage(next => {
      setStage(next);
      if (next === null) setRevision(n => n + 1);
    }), []);
    useEffect(() => ctx.config.onChange(() => setConfig(config())), []);
    useEffect(() => {
      let active = true;
      setPlayer(null);
      setWine(null);
      setVersion('');
      const check = async (resolve: () => Promise<string>, set: (path: string) => void) => {
        try {
          const path = await resolve();
          if (active) set(path);
        } catch (err) {
          ctx.logger.warn(String(err));
          if (active) set('');
        }
      };
      void check(() => resolvePlayerPath(cfg), setPlayer);
      void check(() => resolveWineDistPath(cfg), setWine);
      void check(async () => (await runtime.readInstalled()).playerVersion || '', setVersion);
      return () => { active = false; };
    }, [cfg.playerPath, cfg.wineDistPath, revision]);

    return {
      cfg,
      player,
      wine,
      version,
      stage,
      installing,
      runtimeMissing: player === '' || wine === '',
      runtimeReady: !!player && !!wine,
    };
  }

  function runtimeBadge(name: string, path: string | null) {
    const status = path === null ? 'checking' : path ? 'found' : 'missing';
    return <Badge label={t(status, { name: t(name) })}
      tone={path === null ? 'default' : path ? 'success' : 'warning'} />;
  }

  ctx.ui.slot('settings.section', {
    id: 'hitode-runtime',
    title: t('runtimeTitle'),
    icon: 'package-variant',
    render: () => {
      const { player, wine, version, stage, installing, runtimeReady } = useRuntimeState();

      async function updateRuntime() {
        try {
          const result = await installOrUpdateRuntime(config());
          ctx.ui.toast(t(result.updated ? 'runtimeInstalled' : 'runtimeCurrent', { version: result.playerVersion }), 'success');
        } catch (err) {
          ctx.ui.toast(t('installError', { detail: err instanceof Error ? err.message : String(err) }), 'error');
        }
      }

      return <Column k="runtime-section" width="full" gap="sm">
        <Row k="runtime-status" width="full" align="center" justify="between" gap="sm" wrap>
          <Row k="runtime-badges" align="center" gap="sm" wrap>
            {runtimeBadge('player', player)}
            {runtimeBadge('wine', wine)}
            {!!version && <Badge label={t('installedVersion', { version })} />}
          </Row>
          <Button
            label={t(runtimeReady ? 'updateRuntime' : 'installRuntime')}
            variant={runtimeReady ? 'secondary' : 'primary'}
            size="sm"
            loading={installing}
            disabled={installing || player === null || wine === null}
            onPress={updateRuntime}
          />
        </Row>
        {stage && <Text k="runtime-stage" text={t(stage)} size="sm" tone="muted" wrap />}
        <Text text={t('runtimeManageHint')} size="xs" tone="muted" wrap />
      </Column>;
    },
  });

  ctx.config.define({
    title: t('globalTitle'),
    icon: 'tune-variant',
    fields: [
      { key: 'defaultCodepage', type: 'enum', label: t('codepage'), description: t('codepageHint'), options: optionsFor('codepage'), default: defaults.defaultCodepage },
      { key: 'defaultScaling', type: 'enum', label: t('scaling'), options: optionsFor('scaling'), default: defaults.defaultScaling },
      { key: 'defaultUpscaler', type: 'enum', label: t('upscaler'), options: optionsFor('upscaler'), default: defaults.defaultUpscaler },
      { key: 'showFps', type: 'boolean', label: t('showFps'), description: t('showFpsHint'), default: false },
      { key: 'fontGothic', type: 'string', label: t('fontGothic'), description: t('fontSlotHint'), default: '' },
      { key: 'fontMincho', type: 'string', label: t('fontMincho'), description: t('fontSlotHint'), default: '' },
      { key: 'fontChinese', type: 'string', label: t('fontChinese'), description: t('fontSlotHint'), default: '' },
      { key: 'fontSmoothing', type: 'enum', label: t('fontSmoothing'), options: optionsFor('fontSmoothing'), default: defaults.fontSmoothing },
      { key: 'fastForwardToggle', type: 'boolean', label: t('fastForwardToggle'), default: false },
      { key: 'defaultVolume', type: 'number', label: t('volume'), min: 0, max: 100, step: 1, default: defaults.defaultVolume },
      { key: 'playerPath', type: 'string', label: t('playerPath'), description: t('playerHint'), default: '' },
      { key: 'wineDistPath', type: 'string', label: t('wineDistPath'), description: t('wineHint'), default: '' },
      { key: 'manifestUrl', type: 'string', label: t('manifestUrl'), default: defaultManifestUrl },
      { key: 'mirrorPrefix', type: 'string', label: t('mirrorPrefix'), description: t('mirrorHint'), default: '' },
    ],
  });

  ctx.launchers.register({
    id: 'hitode',
    name: {
      'zh-CN': 'Hitode (ARM64 独立播放器)',
      'zh-TW': 'Hitode（ARM64 獨立播放器）',
      'en-US': 'Hitode (ARM64 Player)',
      'ja-JP': 'Hitode（ARM64 独立プレイヤー）',
    },
    description: {
      'zh-CN': '使用独立 Hitode 进程原生运行 32 位 Windows 视觉小说，支持编码切换、字体替换、Metal 超分与虚拟光驱',
      'zh-TW': '使用獨立 Hitode 處理程序原生執行 32 位元 Windows 視覺小說，支援編碼切換、字型替換、Metal 超解析度與虛擬光碟機',
      'en-US': 'Run 32-bit Windows visual novels in an isolated Hitode subprocess with encoding selection, font mapping, Metal upscaling, and virtual discs',
      'ja-JP': '独立した Hitode プロセスで 32 ビット Windows ビジュアルノベルをネイティブ実行します（文字コード切替・フォント置換・Metal 超解像・仮想ドライブ対応）',
    },
    platforms: ['darwin'], extensions: ['.exe', '.bat'],
    supportsArgs: false, supportsPrefix: false,
    tracking: 'launcher', timeout: 600000,
    async plan({ game, options }) {
      if (!game.path) throw new Error(t('exeMissing'));
      const cfg = config();
      const detect = () => Promise.all([resolvePlayerPath(cfg), resolveWineDistPath(cfg)]);
      let [player, wine] = await detect();
      if (!player || !wine) {
        const confirmed = await ctx.ui.confirm({
          title: t('installPromptTitle'), message: t('installPromptMessage'),
          confirmText: t('installRuntime'), cancelText: t('cancel'),
        });
        if (!confirmed) return { cancel: true, reason: t('runtimeInstallCancelled') };
        await installOrUpdateRuntime(cfg);
        [player, wine] = await detect();
        if (!player) throw new Error(t('playerMissing'));
        if (!wine) throw new Error(t('wineMissing'));
      }

      const settings = readGame(game.id);
      const prefix = options.wine_prefix || game.wine_prefix || `${ctx.paths.data}/prefixes/${game.id}`;
      const args = [
        '--exe', game.path, '--wine', wine, '--wine-prefix', prefix,
        '--data-dir', `${ctx.paths.data}/games/${game.id}`, '--title', game.name,
        '--codepage', settings.codepage || cfg.defaultCodepage,
        '--upscaler', settings.upscaler || cfg.defaultUpscaler,
        '--scaling', settings.scaling || cfg.defaultScaling,
        '--volume', String(volume(settings.volume, volume(cfg.defaultVolume, 100))),
      ];
      const fallbackIcon = `${ctx.paths.plugin}/assets/lunabox-icon.png`;
      if (await ctx.fs.exists(fallbackIcon)) args.push('--icon', fallbackIcon);
      const smoothing = settings.fontSmoothing || cfg.fontSmoothing;
      if (smoothing === 'on' || smoothing === 'off') args.push('--font-smoothing', smoothing);
      appendFontArgs(args, settings, cfg);
      if (settings.fontFile?.trim()) args.push('--font-file', settings.fontFile.trim());
      if (settings.cdromD?.trim()) args.push('--cdrom', 'D=' + settings.cdromD.trim());
      if (settings.cdromE?.trim()) args.push('--cdrom', 'E=' + settings.cdromE.trim());
      if (settings.fastForwardToggle ? settings.fastForwardToggle === 'on' : cfg.fastForwardToggle)
        args.push('--fast-forward-toggle');
      if (settings.showFps ? settings.showFps === 'on' : cfg.showFps)
        args.push('--show-fps');
      args.push(...splitArgs(options.wine_args || game.wine_args || '', t('badQuote')));

      const slash = game.path.lastIndexOf('/');
      const dir = slash < 0 ? '.' : game.path.slice(0, slash) || '/';
      return { file: player, args, dir, env: {}, displayName: game.name };
    },
  });

  ctx.ui.slot('game.launch.compat', {
    id: 'hitode-game-config',
    title: t('gameTitle'),
    when: ({ runner }) => runner === 'plugin:hitode/hitode',
    render: ({ gameId }) => {
      const [settings, setSettings] = useState(() => readGame(gameId));
      const { cfg, player, wine, stage, installing, runtimeMissing } = useRuntimeState();
      const [listingSlot, setListingSlot] = useState<FontSlotKey | null>(null);
      const fontCache = useRef<{ player: string; families: string[] } | null>(null);
      const fontRequest = useRef(0);

      useEffect(() => {
        setSettings(readGame(gameId));
        setListingSlot(null);
        return () => { fontRequest.current++; };
      }, [gameId]);

      function save(patch: GameSettings) {
        const next = { ...readGame(gameId), ...patch };
        ctx.storage.set(`game:${gameId}`, next);
        setSettings(next);
      }

      async function loadFontFamilies(playerBin: string): Promise<string[]> {
        if (fontCache.current && fontCache.current.player === playerBin) {
          return fontCache.current.families;
        }
        const result = await ctx.process.exec(playerBin, ['--list-fonts'], { timeout: 10000 });
        if (result.timedOut || result.truncated) throw new Error(t('fontIncomplete'));
        if (result.code !== 0) throw new Error(result.stderr.trim() || String(result.code));
        const output = result.stdout.trim();
        // Accept both a JSON array of families and one family per line.
        const list: unknown = output.startsWith('[') ? JSON.parse(output) : output.split(/\r?\n/);
        if (!Array.isArray(list)) throw new Error(t('fontIncomplete'));
        const families = [...new Set(list.filter((v): v is string => typeof v === 'string')
          .map(v => v.trim()).filter(Boolean))].sort();
        if (!families.length) throw new Error(t('fontEmpty'));
        fontCache.current = { player: playerBin, families };
        return families;
      }

      async function chooseFont(slot: FontSlotKey) {
        if (!player) return;
        const request = ++fontRequest.current;
        setListingSlot(slot);
        try {
          const families = await loadFontFamilies(player);
          if (fontRequest.current !== request) return;
          const current = readGame(gameId)[slot]?.trim() || '';
          const picked = await ctx.ui.select({
            title: t('chooseFontFor', { target: t(slot) }),
            default: current || AUTO_FONT_VALUE,
            options: [
              { value: AUTO_FONT_VALUE, label: t('auto') },
              ...families.map(value => ({ value, label: value })),
            ],
          });
          if (picked && fontRequest.current === request) {
            save({ [slot]: picked === AUTO_FONT_VALUE ? '' : picked });
          }
        } catch (err) {
          if (fontRequest.current === request)
            ctx.ui.toast(t('fontError', { detail: err instanceof Error ? err.message : String(err) }), 'error');
        } finally {
          if (fontRequest.current === request) setListingSlot(null);
        }
      }

      function sectionTitle(key: string) {
        return <Text k={key} text={t(key)} size="sm" weight="semibold" tone="muted" />;
      }
      function field(key: string, control: VNode, hintKey?: string) {
        return <Column k={key} gap="xs">
          <Text text={t(key)} weight="medium" />
          {control}
          {hintKey && <Text text={t(hintKey)} size="xs" tone="muted" wrap />}
        </Column>;
      }
      function choice(key: ChoiceKey, hintKey?: string) {
        const options = [{ value: '', label: t('inherit') }, ...optionsFor(key)];
        return field(key, <Select value={settings[key] || ''} options={options}
          onChange={value => save({ [key]: value })} />, hintKey);
      }
      function input(key: TextKey, hint: string) {
        return field(key, <Input value={settings[key] || ''} placeholder={t(hint)}
          onChange={value => save({ [key]: value })} />);
      }
      function fontRow(slot: FontSlotKey) {
        const override = settings[slot]?.trim() || '';
        const inherited = cfg[slot].trim();
        const display = override || (inherited ? t('inheritedValue', { value: inherited }) : t('auto'));
        return <Row k={slot} align="center" justify="between" gap="sm">
          <Column gap="xs">
            <Text text={t(slot)} weight="medium" />
            <Text text={display} size="xs" tone={override ? 'accent' : 'muted'} />
          </Column>
          <Row align="center" gap="xs">
            {!!override && <Button label={t('restoreAuto')} variant="ghost" size="sm"
              onPress={() => save({ [slot]: '' })} />}
            <Button label={t('chooseFont')} variant="secondary" size="sm"
              disabled={!player || listingSlot !== null} loading={listingSlot === slot}
              onPress={() => chooseFont(slot)} />
          </Row>
        </Row>;
      }
      const showSecondDisc = !!(settings.cdromD?.trim() || settings.cdromE?.trim());

      return <Column gap="md">
        {(runtimeMissing || installing) && <Column k="runtime-notice" gap="sm">
          <Row k="runtime-badges" gap="sm" wrap>
            {runtimeBadge('player', player)}
            {runtimeBadge('wine', wine)}
          </Row>
          <Text text={t(stage ?? 'runtimeMissingHint')} size="xs" tone="muted" wrap />
          <Divider subtle />
        </Column>}

        {sectionTitle('sectionRun')}
        {choice('codepage', 'codepageHint')}

        <Divider subtle />
        {sectionTitle('sectionDisplay')}
        {choice('scaling')}
        {choice('upscaler')}
        {choice('showFps')}

        <Divider subtle />
        {sectionTitle('sectionFont')}
        <Text text={t('fontEffectHint')} size="xs" tone="muted" wrap />
        {fontRow('fontGothic')}
        {fontRow('fontMincho')}
        {fontRow('fontChinese')}
        {choice('fontSmoothing')}
        {input('fontFile', 'fontFileHint')}

        <Divider subtle />
        {sectionTitle('sectionInputDisc')}
        {choice('fastForwardToggle')}
        {input('cdromD', 'discHint')}
        {showSecondDisc && input('cdromE', 'discHint')}

        <Divider subtle />
        <Row k="footer-actions" align="center" justify="between" gap="sm" wrap>
          <Button label={t('reset')} variant="ghost" size="sm" onPress={() => {
            fontRequest.current++;
            setListingSlot(null);
            ctx.storage.delete(`game:${gameId}`);
            setSettings({});
          }} />
        </Row>
      </Column>;
    },
  });
}
