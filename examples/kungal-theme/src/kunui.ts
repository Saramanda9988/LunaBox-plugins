// KunUI（https://ui.kungal.com）的设计令牌，取自 @kungal/ui-tokens 生成的 palette.generated.css。
// 原始值是 OKLCH，这里换算成 sRGB 十六进制；KunUI 里带透明度的写法（border-kun、bg-primary/15 等）
// 在宿主中需要不透明色，按对应主题的 content1 预先合成，注释里给出原始写法，便于与 KunUI 更新对照。

/** KunUI 主色（--color-primary-*，蓝色）。明暗两套色阶互为镜像，500 与实心 accent 不变 */
export const primary = {
  light: {
    100: '#e2eeff',
    200: '#c6ddff',
    400: '#65a3ff',
    600: '#0062d4',
    700: '#004da9',
  },
  dark: {
    100: '#00265a',
    200: '#003981',
    400: '#0062d4',
    600: '#65a3ff',
    700: '#a0c6ff',
  },
  solid: '#1271ea', // --color-primary（两种模式相同）
  on: '#ffffff', // --color-primary-foreground
} as const;

/** KunUI 中性色阶（--color-default-*，带一点紫调的灰），深色模式是浅色的镜像 */
export const neutral = {
  light: {
    50: '#f5f5ff',
    100: '#ececf7',
    200: '#dadae5',
    300: '#c3c3ce',
    400: '#a2a2ac',
    500: '#85858f',
    600: '#686871',
    700: '#51515b',
    800: '#3c3c45',
  },
  dark: {
    50: '#191920',
    100: '#282830',
    200: '#3c3c45',
    300: '#51515b',
    400: '#686871',
    500: '#85858f',
    600: '#a2a2ac',
    700: '#c3c3ce',
    800: '#dadae5',
  },
} as const;

/** 一套主题下 KunUI 的语义角色 */
export interface KunRoles {
  background: string; // --color-background：页面底
  content1: string; // 抬起的面：卡片、弹层、菜单、输入框
  content2: string; // 浅凹：悬停、轨道
  content3: string; // 深凹
  content4: string;
  foreground: string; // --color-foreground
  foregroundStrong: string; // 标题（KunUI 没有单独的令牌，取比 foreground 再深 / 再亮一档）
  foregroundMuted: string; // --color-foreground-muted：说明、时间戳、计数
  foregroundFaint: string; // --color-default-500：更弱的辅助文字
  border: string; // border-kun = default-100 @ 0.7（--kun-global-opacity）合成到 content1
  borderStrong: string; // default-200 @ 0.7 合成到 content1：输入框、分隔线
  neutralFlat: string; // bg-default/15：中性 flat 按钮、筛选标签
  neutralFlatHover: string; // bg-default/25
  menuHover: string; // bg-default/10
  accent: string; // --color-primary
  accentHover: string; // 实心按钮悬停：primary 叠 10% 白 / 黑
  accentOn: string; // --color-primary-foreground
  accentText: string; // 浅底上的链接与图标（KunGal 页面里的 text-primary）
  accentSoft: string; // bg-primary/15：选中的 Tab、flat 主色胶囊
  accentSoftText: string; // --color-primary-text：flat 主色胶囊上的文字
  accentBorder: string; // border-primary/40
  danger: string; // --color-danger
  dangerHover: string;
  dangerOn: string;
}

export const light: KunRoles = {
  background: '#f4f4f7',
  content1: '#ffffff',
  content2: '#f4f4f5',
  content3: '#e4e4e7',
  content4: '#d4d4d8',
  foreground: '#11181c',
  foregroundStrong: '#09090b',
  foregroundMuted: '#5d5d66',
  foregroundFaint: neutral.light[500],
  border: '#f2f2f9',
  borderStrong: '#e5e5ed',
  neutralFlat: '#eaeaeb',
  neutralFlatHover: '#dbdbde',
  menuHover: '#f1f1f2',
  accent: primary.solid,
  accentHover: '#2a7fec',
  accentOn: primary.on,
  accentText: primary.solid,
  accentSoft: '#dbeafc',
  accentSoftText: primary.light[700],
  accentBorder: '#a0c6f7',
  danger: '#e00657',
  dangerHover: '#e31f68',
  dangerOn: '#ffffff',
};

export const dark: KunRoles = {
  background: '#0a0a0a',
  content1: '#18181b',
  content2: '#27272a',
  content3: '#3f3f46',
  content4: '#52525b',
  foreground: '#ecedee',
  foregroundStrong: '#ffffff',
  foregroundMuted: '#91919b',
  foregroundFaint: neutral.dark[500],
  border: '#23232a',
  borderStrong: '#313138',
  neutralFlat: '#252529',
  neutralFlatHover: '#2e2e33',
  menuHover: '#212125',
  accent: primary.solid,
  accentHover: '#1066d3',
  accentOn: primary.on,
  accentText: primary.dark[600],
  accentSoft: '#17253a',
  accentSoftText: primary.dark[600],
  accentBorder: '#163c6e',
  danger: '#e00657',
  dangerHover: '#ca054e',
  dangerOn: '#ffffff',
};

/** KunUI 圆角：--radius-kun-md（控件）12px，--radius-kun-lg（容器、浮层）16px */
export const radius = { control: 12, panel: 16 } as const;
