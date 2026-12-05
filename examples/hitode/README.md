# LunaBox Hitode 插件

在 Apple Silicon macOS 上，通过独立的极简子进程播放器 **`hitode-player`**（基于 Hitode `adv-shell` + 原生 AppKit / Metal，零 Tauri / 零 WebView，进程隔离）原生运行 32 位 Windows 视觉小说。

## 功能

- 注册与内置 Wine / CrossOver 平级的兼容层运行器 `plugin:hitode/hitode`
- 自动探测本机 `Hitode.app` 解压的 Wine 11.0 运行时（`~/Library/Application Support/org.hitode.launcher/runtime/<hash>`）
- 在游戏详情页「启动配置」提供 `game.launch.compat` 专属设置面板：
  - 文本编码（自动 / Shift-JIS 932 / GBK 936 / Big5 950）
  - Metal 超分滤镜（关闭 / Anime4K / CuNNy / ArtCNN / K7）
  - 画面缩放（适应 / 整数倍 / 拉伸）
  - 字体族替换（可一键读取本机系统字体）、自定义字体文件、字体平滑
  - 虚拟光驱镜像挂载（`D:` / `E:`）
  - 初始音量与快进锁模式
- 游戏窗口内置可折叠的原生半透明悬浮控制栏（`HUD` / `⌘⇧H`）与 macOS 菜单栏（暂停 `⌘P`、静音 `⌘M`、换盘 `⌘O`、超分快捷键 `⌘1`–`⌘5`、全屏 `⌃⌘F`、优雅关闭 `⌘Q` / 强制关闭 `⌥⌘Q`）

## 使用步骤

1. **在 GitHub Actions 编译 `hitode-player`**
   - 播放器源码位于 Hitode fork 的 `apps/hitode-player/`，推送到 GitHub 后自动触发 `.github/workflows/build-player.yml`（或手动点击 Run workflow，默认附带 FFmpeg `media` 视频解码支持与 `com.apple.security.cs.allow-jit` 签名）。
   - 推送 `player-v0.1.0` 等 tag 会自动发布 GitHub Release。
2. **放置二进制**
   - 下载 Artifact / Release 中的 `hitode-player`，放到 `plugins/hitode/bin/hitode-player`（`chmod +x`），或在插件设置中指定 `playerPath`。
3. **准备 Wine 运行时**
   - 启动一次官方 `Hitode.app` 即可自动解压 Wine 运行时（插件会自动探测），或在插件设置中手动填写 `wineDistPath`。
4. **加载插件**
   - 在 LunaBox 插件管理页将本目录 `plugins/hitode` 添加为开发插件并启用，然后在任意 `.exe` 游戏的「启动配置」里选择 **Hitode (ARM64 独立播放器)**。

## 开发与打包

```bash
cd plugins/hitode
npm run typecheck
npm run build
node --test test/plugin.test.mjs
```
