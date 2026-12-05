import {
  Badge, Button, Column, Input, NumberInput, Row, Select, Switch, Text,
  useEffect, useRef, useState,
  type Context, type SelectOption, type VNode,
} from 'lunabox';
import { createRuntime, defaultManifestUrl, type RuntimeConfig, type InstallStage } from './runtime';

const choices = {
  codepage: ['auto', '932', '936', '950'],
  upscaler: ['off', 'anime4k', 'cunny', 'artcnn', 'k7'],
  scaling: ['fit', 'integer', 'stretch'],
  fontSmoothing: ['auto', 'on', 'off'],
  fastForwardToggle: ['on', 'off'],
} as const;

type ChoiceKey = keyof typeof choices;
type Choice<K extends ChoiceKey> = (typeof choices)[K][number];
type TextKey = 'fontFamily' | 'fontFile' | 'cdromD' | 'cdromE';
type FlagKey = 'd3d9Sm3' | 'noCodeCache';
type GameSettings = Partial<
  { [K in ChoiceKey]: '' | Choice<K> } & Record<TextKey, string> &
  Record<FlagKey, boolean> & { volume: string | number }
>;

interface Config extends RuntimeConfig {
  defaultCodepage: Choice<'codepage'>;
  defaultUpscaler: Choice<'upscaler'>;
  defaultScaling: Choice<'scaling'>;
  defaultFont: string;
  fontSmoothing: Choice<'fontSmoothing'>;
  defaultVolume: number;
  fastForwardToggle: boolean;
}

const defaults: Config = {
  manifestUrl: defaultManifestUrl, mirrorPrefix: '',
  playerPath: '', wineDistPath: '', defaultCodepage: 'auto', defaultUpscaler: 'anime4k',
  defaultScaling: 'fit', defaultFont: '', fontSmoothing: 'auto', defaultVolume: 100,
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

export function apply(ctx: Context) {
  const t = ctx.i18n.t;
  const runtime = createRuntime(ctx);
  const { resolvePlayerPath, resolveWineDistPath, installOrUpdateRuntime } = runtime;
  const config = (): Config => ({ ...defaults, ...ctx.config.get<Partial<Config>>() });
  const readGame = (id: string): GameSettings => ctx.storage.get<GameSettings>(`game:${id}`) ?? {};
  const optionsFor = (key: ChoiceKey): SelectOption[] =>
    choices[key].map(value => ({ value, label: t(value) }));

  ctx.config.define({
    title: t('globalTitle'),
    fields: [
      { key: 'playerPath', type: 'string', label: t('playerPath'), description: t('playerHint'), default: '' },
      { key: 'wineDistPath', type: 'string', label: t('wineDistPath'), description: t('wineHint'), default: '' },
      { key: 'manifestUrl', type: 'string', label: t('manifestUrl'), default: defaultManifestUrl },
      { key: 'mirrorPrefix', type: 'string', label: t('mirrorPrefix'), description: t('mirrorHint'), default: '' },
      { key: 'defaultCodepage', type: 'enum', label: t('codepage'), options: optionsFor('codepage'), default: defaults.defaultCodepage },
      { key: 'defaultUpscaler', type: 'enum', label: t('upscaler'), options: optionsFor('upscaler'), default: defaults.defaultUpscaler },
      { key: 'defaultScaling', type: 'enum', label: t('scaling'), options: optionsFor('scaling'), default: defaults.defaultScaling },
      { key: 'defaultFont', type: 'string', label: t('fontFamily'), description: t('fontHint'), default: '' },
      { key: 'fontSmoothing', type: 'enum', label: t('fontSmoothing'), options: optionsFor('fontSmoothing'), default: defaults.fontSmoothing },
      { key: 'defaultVolume', type: 'number', label: t('volume'), min: 0, max: 100, step: 1, default: defaults.defaultVolume },
      { key: 'fastForwardToggle', type: 'boolean', label: t('fastForwardToggle'), default: false },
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
      'zh-CN': '使用独立 Hitode 进程原生运行 32 位 Windows 视觉小说，支持 Metal 超分、字体替换、虚拟光驱与悬浮控制栏',
      'zh-TW': '使用獨立 Hitode 處理程序原生執行 32 位元 Windows 視覺小說，支援 Metal 超解析度、字型替換、虛擬光碟機與懸浮控制列',
      'en-US': 'Run 32-bit Windows visual novels in an isolated Hitode subprocess with Metal upscaling, font overrides, virtual discs, and HUD overlay',
      'ja-JP': '独立した Hitode プロセスで 32 ビット Windows ビジュアルノベルをネイティブ実行します（Metal 超解像・フォント置換・仮想ドライブ・HUD オーバーレイ対応）',
    },
    platforms: ['darwin'], extensions: ['.exe', '.bat'],
    supportsArgs: true, supportsPrefix: true,
    prefixLabel: {
      'zh-CN': 'Hitode Prefix 目录',
      'zh-TW': 'Hitode Prefix 目錄',
      'en-US': 'Hitode Prefix Directory',
      'ja-JP': 'Hitode Prefix ディレクトリ',
    },
    prefixHint: {
      'zh-CN': '留空时自动在插件数据目录下为每个游戏创建独立 Prefix',
      'zh-TW': '留空時自動在外掛資料目錄下為每個遊戲建立獨立 Prefix',
      'en-US': 'Leave empty to use an isolated per-game prefix in plugin data dir',
      'ja-JP': '空欄の場合、プラグインデータディレクトリ内にゲームごとの独立した Prefix を自動作成します',
    },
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
      const font = settings.fontFamily?.trim() || cfg.defaultFont.trim();
      if (font) args.push('--font', font.includes('=') ? font : `*=${font}`);
      if (settings.fontFile?.trim()) args.push('--font-file', settings.fontFile.trim());
      if (settings.cdromD?.trim()) args.push('--cdrom', 'D=' + settings.cdromD.trim());
      if (settings.cdromE?.trim()) args.push('--cdrom', 'E=' + settings.cdromE.trim());
      if (settings.fastForwardToggle ? settings.fastForwardToggle === 'on' : cfg.fastForwardToggle)
        args.push('--fast-forward-toggle');
      if (settings.d3d9Sm3) args.push('--d3d9-sm3');
      if (settings.noCodeCache) args.push('--no-code-cache');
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
      const [listing, setListing] = useState(false);
      const fontRequest = useRef(0);

      useEffect(() => {
        setSettings(readGame(gameId));
        setListing(false);
        return () => { fontRequest.current++; };
      }, [gameId]);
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

      async function updateRuntime() {
        try {
          const result = await installOrUpdateRuntime(cfg);
          ctx.ui.toast(t(result.updated ? 'runtimeInstalled' : 'runtimeCurrent', { version: result.playerVersion }), 'success');
        } catch (err) {
          ctx.ui.toast(t('installError', { detail: err instanceof Error ? err.message : String(err) }), 'error');
        }
      }

      function save(patch: GameSettings) {
        const next = { ...readGame(gameId), ...patch };
        ctx.storage.set(`game:${gameId}`, next);
        setSettings(next);
      }

      async function chooseFont() {
        if (!player) return;
        const request = ++fontRequest.current;
        setListing(true);
        try {
          const result = await ctx.process.exec(player, ['--list-fonts'], { timeout: 10000 });
          if (fontRequest.current !== request) return;
          if (result.timedOut || result.truncated) throw new Error(t('fontIncomplete'));
          if (result.code !== 0) throw new Error(result.stderr.trim() || String(result.code));
          const output = result.stdout.trim();
          // Accept both a JSON array of families and one family per line.
          const list: unknown = output.startsWith('[') ? JSON.parse(output) : output.split(/\r?\n/);
          if (!Array.isArray(list)) throw new Error(t('fontIncomplete'));
          const families = [...new Set(list.filter((v): v is string => typeof v === 'string')
            .map(v => v.trim()).filter(Boolean))].sort();
          if (!families.length) throw new Error(t('fontEmpty'));
          const font = await ctx.ui.select({
            title: t('chooseFont'), default: readGame(gameId).fontFamily || cfg.defaultFont,
            options: families.map(value => ({ value, label: value })),
          });
          if (font && fontRequest.current === request) save({ fontFamily: font });
        } catch (err) {
          if (fontRequest.current === request)
            ctx.ui.toast(t('fontError', { detail: err instanceof Error ? err.message : String(err) }), 'error');
        } finally {
          if (fontRequest.current === request) setListing(false);
        }
      }

      function field(key: string, control: VNode) {
        return <Column k={key} gap="xs"><Text text={t(key)} weight="medium" />{control}</Column>;
      }
      function choice(key: ChoiceKey) {
        const options = [{ value: '', label: t('inherit') }, ...optionsFor(key)];
        return field(key, <Select value={settings[key] || ''} options={options}
          onChange={value => save({ [key]: value })} />);
      }
      function input(key: TextKey, hint: string) {
        return field(key, <Input value={settings[key] || ''} placeholder={t(hint)}
          onChange={value => save({ [key]: value })} />);
      }
      function toggle(key: string, checked: boolean, onChange: (checked: boolean) => void) {
        return <Row k={key} align="center" justify="between" gap="sm">
          <Text text={t(key)} /><Switch checked={checked} onChange={onChange} />
        </Row>;
      }
      function badge(name: string, path: string | null) {
        const status = path === null ? 'checking' : path ? 'found' : 'missing';
        return <Badge label={t(status, { name: t(name) })}
          tone={path === null ? 'default' : path ? 'success' : 'warning'} />;
      }
      const customVolume = settings.volume !== undefined && settings.volume !== '';
      const defaultVolume = volume(cfg.defaultVolume, 100);
      return <Column gap="md">
        <Row gap="sm" wrap>{badge('player', player)}{badge('wine', wine)}
          {!!version && <Badge label={t('installedVersion', { version })} />}
        </Row>
        <Button label={t(player && wine ? 'updateRuntime' : 'installRuntime')} loading={installing}
          disabled={installing || player === null || wine === null} onPress={updateRuntime} />
        {stage && <Text text={t(stage)} size="sm" tone="muted" wrap />}
        {choice('codepage')}
        {choice('upscaler')}
        {choice('scaling')}
        {input('fontFamily', 'inherit')}
        <Text text={t('fontHint')} size="sm" tone="muted" wrap />
        <Button label={t('chooseFont')} disabled={!player || listing} loading={listing} onPress={chooseFont} />
        {input('fontFile', 'fontFileHint')}
        {choice('fontSmoothing')}
        {input('cdromD', 'discHint')}
        {input('cdromE', 'discHint')}
        {toggle('overrideVolume', customVolume, enabled => save({ volume: enabled ? defaultVolume : '' }))}
        {field('volume', <NumberInput value={volume(settings.volume, defaultVolume)}
          min={0} max={100} step={1} disabled={!customVolume} onChange={value => save({ volume: value })} />)}
        {choice('fastForwardToggle')}
        {toggle('d3d9Sm3', !!settings.d3d9Sm3, value => save({ d3d9Sm3: value }))}
        {toggle('noCodeCache', !!settings.noCodeCache, value => save({ noCodeCache: value }))}
        <Button label={t('reset')} onPress={() => {
          fontRequest.current++;
          setListing(false);
          ctx.storage.delete(`game:${gameId}`);
          setSettings({});
        }} />
      </Column>;
    },
  });
}
