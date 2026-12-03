import type { Context, Disposer, ThemePaletteTokens } from 'lunabox';
import { defineThemePreset } from 'lunabox';
import { dark, light, neutral, radius, type KunRoles } from './kunui';

/**
 * 把 KunUI 的语义角色映射到 LunaBox 宿主色板。
 * KunUI 是 HeroUI 一脉的风格：卡片几乎不描边、靠 background → content1 → content2 的层级区分，
 * 次要操作用中性的 flat 填充（bg-default/15），选中态是 flat 主色（bg-primary/15 + primary-text），
 * 只有真正的主操作才用实心蓝。
 */
function toPalette(r: KunRoles, isDark: boolean): ThemePaletteTokens {
  const n = isDark ? neutral.dark : neutral.light;
  return {
    // 文本
    text: r.foreground,
    textStrong: r.foregroundStrong,
    textMuted: r.foregroundMuted,
    textFaint: r.foregroundFaint,

    // 窗口骨架：background 做底，顶栏与侧边栏是 content1；边线用 border-kun，几乎看不出来，靠底色层级区分
    appBg: r.background,
    topbarBg: r.content1,
    topbarBorder: r.border,
    controlIcon: r.foregroundMuted,
    controlHover: r.content2,

    // 侧边栏：当前页面 = flat 主色
    sidebarBg: r.content1,
    sidebarBorder: r.border,
    navText: r.foregroundMuted,
    navHover: r.content2,
    navActiveBg: r.accentSoft,
    navActive: r.accentSoftText,

    // 输入框 = KunInput：content1 底 + 浅描边，聚焦时主色
    inputBg: r.content1,
    inputBorder: r.borderStrong,
    inputFocus: r.accent,
    inputIcon: n[400],
    placeholder: r.foregroundMuted,

    // 次要按钮 = KunButton variant="flat" color="default"
    toolBtnBg: r.neutralFlat,
    toolBtnBorder: r.neutralFlat,
    toolBtnHover: r.neutralFlatHover,
    // n 已按明暗取对应色阶，700 / 800 在两种模式下都是与底色对比足够的 default-text
    toolBtnIcon: n[700],
    toolBtnText: n[800],
    toolBtnActiveBg: r.accentSoft,
    toolBtnActiveBorder: r.accentBorder,
    toolBtnActiveText: r.accentSoftText,

    // 主按钮与开关 = KunButton variant="solid" color="primary"
    primaryBtn: r.accent,
    primaryBtnHover: r.accentHover,
    primaryBtnText: r.accentOn,

    // 强调色：选中、加载指示、链接；kungal-detail 等插件的 accent 令牌也取它们
    accent: r.accent,
    accentText: r.accentText,
    accentSoft: r.accentSoft,
    accentSoftText: r.accentSoftText,

    // 详情页标签栏：中性文字，选中为主色文字 + 主色下划线（KunTab variant="underlined"）
    tabText: r.foregroundMuted,
    tabHover: r.foreground,
    tabActive: r.accentText,
    tabIndicator: r.accent,

    // 详情页工具栏图标按钮 = flat 中性图标按钮；当前状态用主色外圈
    actionBtnBg: r.neutralFlat,
    actionBtnHover: r.neutralFlatHover,
    actionBtnIcon: r.foreground,
    actionBtnIconHover: r.foregroundStrong,
    actionBtnRing: r.accent,
    actionBtnRingOffset: r.background,

    // 卡片 = KunCard：content1，描边极淡，悬停加深一档
    cardBg: r.content1,
    cardBorder: r.border,
    cardBorderHover: r.content3,
    coverBg: r.content2,

    scrollThumb: isDark ? r.content3 : r.content4,
    scrollThumbHover: isDark ? r.content4 : n[400],

    // 面板、菜单：content1 浮层，菜单项悬停 bg-default/10，当前项 flat 主色
    panelBg: r.content1,
    panelBorder: r.borderStrong,
    divider: r.borderStrong,
    menuHover: r.menuHover,
    menuText: r.foreground,
    menuSelected: r.accentSoft,
    menuCheck: r.accentSoftText,
    sectionLabel: r.foregroundMuted,

    // 筛选标签 = KunChip：中性 flat，选中为 flat 主色
    chipBg: r.neutralFlat,
    chipText: r.foregroundMuted,
    chipHover: r.neutralFlatHover,
    chipActiveBg: r.accentSoft,
    chipActiveText: r.accentSoftText,
    chipRing: r.accentBorder,

    // 下拉、列表
    selectBg: r.content1,
    selectBorder: r.borderStrong,
    selectText: r.foreground,
    listFocus: r.content2,
    listSelected: r.accentSoft,
    switchOff: n[200],
    switchThumb: '#ffffff',

    // 提示气泡 = KunTooltip：content1 浮层，不做反色
    tooltipBg: r.content1,
    tooltipText: r.foreground,
    tooltipBorder: r.borderStrong,

    // 危险按钮 = KunButton color="danger"
    dangerBtn: r.danger,
    dangerBtnHover: r.dangerHover,
    dangerBtnText: r.dangerOn,
  };
}

interface KunConfig {
  lockBackground?: boolean;
  showWordmark?: boolean;
  showMascot?: boolean;
  sidebarMaterial?: 'acrylic' | 'mica' | 'off';
}

/** 侧边栏磨砂材质上叠的 content1：KunGal 的顶栏同样是 80% 左右的半透明白 / 黑 */
const sidebarTint = { light: '#ffffffcc', dark: '#18181bcc' };

/** 材质模式下侧边栏改用 KunUI 的原始半透明写法，叠在着色材质上不会发灰 */
function sidebarOnMaterial(isDark: boolean): ThemePaletteTokens {
  return {
    sidebarBorder: isDark ? '#282830b3' : '#ececf7b3', // border-kun = default-100 @ 0.7
    navHover: isDark ? '#ffffff14' : '#70707a1a', // bg-default/10
    navActiveBg: isDark ? '#1271ea33' : '#1271ea26', // bg-primary/20 · /15
  };
}

export function apply(ctx: Context) {
  ctx.config.define({
    title: '鲲 Galgame 主题',
    description: '按 KunUI 设计语言重新配色宿主界面：淡紫调中性灰、无描边的层级卡片、12px 圆角与鲲 Galgame 蓝。',
    icon: 'palette',
    fields: [
      {
        key: 'lockBackground',
        type: 'boolean',
        label: '锁定配色（停用自定义背景）',
        description:
          '鲲 Galgame 本身就是「背景图 + 半透明卡片」的风格，所以默认保留你的自定义背景与玻璃模式；开启后本插件启用期间改用纯色背景。',
        default: false,
      },
      {
        key: 'showWordmark',
        type: 'boolean',
        label: '显示鲲 Galgame 字标',
        description: '侧边栏与顶栏的 LunaBox 字标替换为「鲲 Galgame」字标；关闭后保留 LunaBox 字标。',
        default: true,
      },
      {
        key: 'showMascot',
        type: 'boolean',
        label: '侧边栏显示鲲 Galgame 看板娘',
        description: '把侧边栏字标前的月亮图标换成鲲 Galgame 的看板娘头像（圆角，同鲲 Galgame 侧边栏的站点图标）。',
        default: true,
      },
      {
        key: 'sidebarMaterial',
        type: 'enum',
        label: '侧边栏材质',
        description:
          '侧边栏透出系统的半透明磨砂材质（Windows 11 22H2 及以上、macOS；Linux 保持不透明）。Windows 上第一次开启需重启 LunaBox 后生效；开启自定义背景时不生效。',
        default: 'off',
        options: [
          { value: 'off', label: '关闭（不透明）' },
          { value: 'acrylic', label: '磨砂（Acrylic）' },
          { value: 'mica', label: '云母（Mica，取壁纸色调）' },
        ],
      },
    ],
  });

  let dispose: Disposer | null = null;
  const applyTheme = (cfg: KunConfig) => {
    dispose?.();
    const material =
      cfg.sidebarMaterial === 'acrylic' || cfg.sidebarMaterial === 'mica' ? cfg.sidebarMaterial : 'off';
    const onMaterial = material !== 'off';
    dispose = ctx.theme.extend(
      defineThemePreset({
        id: 'kungal-kunui',
        light: { ...toPalette(light, false), ...(onMaterial ? sidebarOnMaterial(false) : {}) },
        dark: { ...toPalette(dark, true), ...(onMaterial ? sidebarOnMaterial(true) : {}) },
        shape: { control: radius.control, panel: radius.panel },
        // 鲲 Galgame 站点只有一个圆角头像、没有现成字标；字标是用 MiSans 转成路径的「鲲 Galgame」，
        // 「鲲」取 KunUI 主色，深色模式换成 primary-600 与 foreground。头像已裁成 rounded-2xl（边长 1/3）的圆角
        brand: {
          ...(cfg.showWordmark !== false
            ? { wordmark: 'assets/kungal-wordmark.svg', wordmarkDark: 'assets/kungal-wordmark-dark.svg' }
            : {}),
          ...(cfg.showMascot !== false ? { icon: 'assets/kungal-icon.webp' } : {}),
        },
        ...(onMaterial ? { material: { sidebar: material, tint: sidebarTint.light, tintDark: sidebarTint.dark } } : {}),
        // 不锁定时不声明 glass，保持用户自己的背景与玻璃设置
        ...(cfg.lockBackground === true ? { glass: { enabled: false } } : {}),
      }),
    );
  };

  // theme.extend 的注册随插件作用域回收；配置变化时先撤掉旧的再注册
  applyTheme(ctx.config.get<KunConfig>());
  ctx.config.onChange<KunConfig>(applyTheme);
}
