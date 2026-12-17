// src/index.ts
import { defineThemePreset } from "lunabox";

// src/kunui.ts
var primary = {
  light: {
    100: "#e2eeff",
    200: "#c6ddff",
    400: "#65a3ff",
    600: "#0062d4",
    700: "#004da9"
  },
  dark: {
    100: "#00265a",
    200: "#003981",
    400: "#0062d4",
    600: "#65a3ff",
    700: "#a0c6ff"
  },
  solid: "#1271ea",
  // --color-primary（两种模式相同）
  on: "#ffffff"
  // --color-primary-foreground
};
var neutral = {
  light: {
    50: "#f5f5ff",
    100: "#ececf7",
    200: "#dadae5",
    300: "#c3c3ce",
    400: "#a2a2ac",
    500: "#85858f",
    600: "#686871",
    700: "#51515b",
    800: "#3c3c45"
  },
  dark: {
    50: "#191920",
    100: "#282830",
    200: "#3c3c45",
    300: "#51515b",
    400: "#686871",
    500: "#85858f",
    600: "#a2a2ac",
    700: "#c3c3ce",
    800: "#dadae5"
  }
};
var light = {
  background: "#f4f4f7",
  content1: "#ffffff",
  content2: "#f4f4f5",
  content3: "#e4e4e7",
  content4: "#d4d4d8",
  foreground: "#11181c",
  foregroundStrong: "#09090b",
  foregroundMuted: "#5d5d66",
  foregroundFaint: neutral.light[500],
  border: "#f2f2f9",
  borderStrong: "#e5e5ed",
  neutralFlat: "#eaeaeb",
  neutralFlatHover: "#dbdbde",
  menuHover: "#f1f1f2",
  accent: primary.solid,
  accentHover: "#2a7fec",
  accentOn: primary.on,
  accentText: primary.solid,
  accentSoft: "#dbeafc",
  accentSoftText: primary.light[700],
  accentBorder: "#a0c6f7",
  danger: "#e00657",
  dangerHover: "#e31f68",
  dangerOn: "#ffffff"
};
var dark = {
  background: "#0a0a0a",
  content1: "#18181b",
  content2: "#27272a",
  content3: "#3f3f46",
  content4: "#52525b",
  foreground: "#ecedee",
  foregroundStrong: "#ffffff",
  foregroundMuted: "#91919b",
  foregroundFaint: neutral.dark[500],
  border: "#23232a",
  borderStrong: "#313138",
  neutralFlat: "#252529",
  neutralFlatHover: "#2e2e33",
  menuHover: "#212125",
  accent: primary.solid,
  accentHover: "#1066d3",
  accentOn: primary.on,
  accentText: primary.dark[600],
  accentSoft: "#17253a",
  accentSoftText: primary.dark[600],
  accentBorder: "#163c6e",
  danger: "#e00657",
  dangerHover: "#ca054e",
  dangerOn: "#ffffff"
};
var radius = { control: 12, panel: 16 };

// src/index.ts
function toPalette(r, isDark) {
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
    switchThumb: "#ffffff",
    // 提示气泡 = KunTooltip：content1 浮层，不做反色
    tooltipBg: r.content1,
    tooltipText: r.foreground,
    tooltipBorder: r.borderStrong,
    // 危险按钮 = KunButton color="danger"
    dangerBtn: r.danger,
    dangerBtnHover: r.dangerHover,
    dangerBtnText: r.dangerOn
  };
}
var sidebarTint = { light: "#ffffffcc", dark: "#18181bcc" };
function sidebarOnMaterial(isDark) {
  return {
    sidebarBorder: isDark ? "#282830b3" : "#ececf7b3",
    // border-kun = default-100 @ 0.7
    navHover: isDark ? "#ffffff14" : "#70707a1a",
    // bg-default/10
    navActiveBg: isDark ? "#1271ea33" : "#1271ea26"
    // bg-primary/20 · /15
  };
}
function apply(ctx) {
  ctx.config.define({
    title: ctx.i18n.t("settings.title"),
    description: ctx.i18n.t("settings.description"),
    icon: "palette",
    fields: [
      {
        key: "lockBackground",
        type: "boolean",
        label: ctx.i18n.t("settings.lock"),
        description: ctx.i18n.t("settings.lockHint"),
        default: false
      },
      {
        key: "showWordmark",
        type: "boolean",
        label: ctx.i18n.t("settings.wordmark"),
        description: ctx.i18n.t("settings.wordmarkHint"),
        default: true
      },
      {
        key: "showMascot",
        type: "boolean",
        label: ctx.i18n.t("settings.mascot"),
        description: ctx.i18n.t("settings.mascotHint"),
        default: true
      },
      {
        key: "sidebarMaterial",
        type: "enum",
        label: ctx.i18n.t("settings.material"),
        description: ctx.i18n.t("settings.materialHint"),
        default: "off",
        options: [
          { value: "off", label: ctx.i18n.t("material.off") },
          { value: "acrylic", label: ctx.i18n.t("material.acrylic") },
          { value: "mica", label: ctx.i18n.t("material.mica") }
        ]
      }
    ]
  });
  let dispose = null;
  const applyTheme = (cfg) => {
    dispose?.();
    const material = cfg.sidebarMaterial === "acrylic" || cfg.sidebarMaterial === "mica" ? cfg.sidebarMaterial : "off";
    const onMaterial = material !== "off";
    dispose = ctx.theme.extend(
      defineThemePreset({
        id: "kungal-kunui",
        light: { ...toPalette(light, false), ...onMaterial ? sidebarOnMaterial(false) : {} },
        dark: { ...toPalette(dark, true), ...onMaterial ? sidebarOnMaterial(true) : {} },
        shape: { control: radius.control, panel: radius.panel },
        // 鲲 Galgame 站点只有一个圆角头像、没有现成字标；字标是用 MiSans 转成路径的「鲲 Galgame」，
        // 「鲲」取 KunUI 主色，深色模式换成 primary-600 与 foreground。头像已裁成 rounded-2xl（边长 1/3）的圆角
        brand: {
          ...cfg.showWordmark !== false ? { wordmark: "assets/kungal-wordmark.svg", wordmarkDark: "assets/kungal-wordmark-dark.svg" } : {},
          ...cfg.showMascot !== false ? { icon: "assets/kungal-icon.webp" } : {}
        },
        ...onMaterial ? { material: { sidebar: material, tint: sidebarTint.light, tintDark: sidebarTint.dark } } : {},
        // 不锁定时不声明 glass，保持用户自己的背景与玻璃设置
        ...cfg.lockBackground === true ? { glass: { enabled: false } } : {}
      })
    );
  };
  applyTheme(ctx.config.get());
  ctx.config.onChange(applyTheme);
}
export {
  apply
};
