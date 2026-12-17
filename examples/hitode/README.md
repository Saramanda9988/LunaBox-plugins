# LunaBox Hitode 插件

在 Apple Silicon macOS 上，通过独立的极简子进程播放器 **`hitode-player`**（基于 Hitode `adv-shell` + 原生 AppKit / Metal，零 Tauri / 零 WebView，进程隔离）原生运行 32 位 Windows 视觉小说。

## 功能

- 注册与内置 Wine / CrossOver 平级的兼容层运行器 `plugin:hitode/hitode`
- 游戏的 Dock 图标优先取自游戏的 `.exe` 文件，缺少可用图标时使用 LunaBox 图标。
- 自动探测本机 `Hitode.app` 解压的 Wine 11.0 运行时（`~/Library/Application Support/org.hitode.launcher/runtime/<hash>`）
- 在游戏详情页「启动配置」提供 `game.launch.compat` 专属设置面板：
  - 文本编码（自动 / Shift-JIS 932 / GBK 936 / Big5 950）
  - Metal 超分滤镜（关闭 / Anime4K / CuNNy / ArtCNN / K7）
  - 画面缩放（适应 / 整数倍 / 拉伸）
  - 字体族替换（可一键读取本机系统字体）、自定义字体文件、字体平滑
  - 虚拟光驱镜像挂载（`D:` / `E:`）
  - 初始音量、快进键模式与帧率显示开关
- 参考 `adv-launcher` 的原生播放界面：标题栏右侧暂停按钮 + `⌘.` 打开居中暂停菜单（支持超分、画面缩放、快进键、音量、帧率显示、换盘、发送文字、在访达中显示、安全退出），左上角支持实时 FPS 浮层（`⇧⌘F` 开关，点击或 `⌥⌘F` 展开帧时间、p99 与帧时间波形图），并保留 macOS 菜单栏快捷键（静音 `⌘M`、输入文字 `⌘T`、换盘 `⌘O`、超分 `⌘1`–`⌘5`、全屏 `⌃⌘F`、优雅关闭 `⌘Q` / 强制关闭 `⌥⌘Q`）

## 使用步骤

1. 在 LunaBox 插件管理页添加并启用本插件，打开 Hitode 插件设置页即可在顶部的「运行时」区域常驻查看组件状态。
2. 点击「下载并安装运行时」。插件根据发布清单下载独立播放器和配套 Wine，并在解压前校验两个压缩包的 SHA-256。首次启动游戏时也会提示安装，无需预装 Hitode.app。
3. 点击「检查 / 更新运行时」可获取最新清单，仅下载有更新或本机缺失的组件；然后在游戏的「启动配置」中选择 Hitode。

插件全局设置支持自定义清单网址，也可填写 GitHub 下载镜像前缀，例如 `https://gh-proxy.com/`。镜像同时适用于 GitHub 上的清单和压缩包。手动指定的播放器和 Wine 目录优先于插件安装的版本。旧版播放器遇到 `unknown option: --icon` 时，可通过「检查 / 更新运行时」安装支持 Dock 图标的版本，并将播放器设置留空。

## 开发与打包

```bash
cd LunaBox-plugins
pnpm install --frozen-lockfile
cd examples/hitode
pnpm typecheck
pnpm build
pnpm test
```
