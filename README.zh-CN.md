<div align="center">

# LunaBox Plugins

[LunaBox](https://github.com/Saramanda9988/LunaBox) 的官方插件、插件项目模板，以及教 AI 编程助手写插件的 skill。

中文 | [English](README.md)

</div>

LunaBox 插件是运行在 LunaBox 里的 JavaScript / TypeScript 小程序，可以新增页面和侧边抽屉、扩展游戏详情页、更换主题、接入新的元数据源或云同步源、响应游戏启动、打开悬浮窗，或者基于游戏库做 AI 工具。界面由 LunaBox 用 `lunabox` SDK 的组件原生绘制，和应用其他部分风格一致。

## 仓库内容

| 目录 | 内容 |
| --- | --- |
| [`templates/`](templates) | `lunabox-plugin init` 使用的项目模板 |
| [`examples/`](examples) | 官方插件，也可以当作更完整的参考 |
| [`skills/`](skills) | 教 AI 编程助手使用 SDK 的 `lunabox-plugin` skill |

## 新建插件

```bash
npx -p lunabox lunabox-plugin init my-plugin
```

CLI 会询问模板、插件 id 和显示名称，从本仓库下载模板（不需要 git），最后询问是否安装 AI skill。然后：

```bash
cd my-plugin
npm install
npm run build        # src/index.tsx -> main.js
```

在 LunaBox 打开「插件」页，点「添加开发目录」选中 `my-plugin` 文件夹。目录有变化时 LunaBox 会自动重载插件，改完代码重新构建就能看到效果。准备分享时运行 `npm run release`，会压缩构建并打包出 `<id>-<version>.zip`，用户在「插件」页安装即可。

常用参数：`--template=<模板名>`、`--id=<插件 id>`、`--name=<显示名称>`、`--yes`（不询问）、`--no-skills`。遇到 GitHub API 限流时设置 `GITHUB_TOKEN`。

### 模板

| 模板 | 演示内容 |
| --- | --- |
| [`basic`](templates/basic)（默认） | 侧边栏页面、设置表单、多语言、本地存储 |
| [`game-detail`](templates/game-detail) | 游戏详情页新增标签页与右侧信息栏，数据存入插件独立的 SQLite；游戏右键菜单与确认对话框 |
| [`theme`](templates/theme) | 覆盖强调色与全局圆角，修改设置后立即生效 |
| [`metadata-source`](templates/metadata-source) | 注册新的元数据源：搜索、按 ID 抓取、ID 规范化与限流（示例对接 VNDB 公开 API） |
| [`overlay`](templates/overlay) | 游戏启动时打开置顶透明小窗，游玩结束时关闭，并提供顶栏开关 |
| [`ai-chat`](templates/ai-chat) | 右侧抽屉里的流式 AI 对话，带查询游戏库的工具，使用 LunaBox 设置里配置的模型 |
| [`cloud-provider`](templates/cloud-provider) | 注册新的云同步源：流式文件上传与下载、对象列表与删除、连接测试与配置表单 |

## AI 编程 skill

[`lunabox-plugin`](skills/lunabox-plugin/SKILL.md) 英文指南介绍原生组件、宿主服务和打包规则。编程助手优先通过项目本地的 CLI 离线查询 API 签名和示例，使用旧版 SDK 时查阅本地 TypeScript 声明。`init` 会询问是否安装，也可在现有项目中执行以下命令。

```bash
npx skills add Saramanda9988/LunaBox-plugins
```

## 官方插件

| 插件 | 简介 |
| --- | --- |
| [`ai-agent`](examples/ai-agent) | 类 Claude / Codex 桌面端的 AI 游戏库助手：流式回复、可展开的工具调用，能查询与整理游戏库、刮削网页信息入库、执行命令（需确认）。内置 [pi](https://github.com/earendil-works/pi)，支持 OpenAI 兼容与 Anthropic 接口 |
| [`hikarinagi-detail`](examples/hikarinagi-detail) | 用 Hikarinagi 数据重构游戏详情页：全宽头图与透明徽标、保留原生启动栏、截图画廊与完整信息栏，SQLite 本地缓存 |
| [`hikarinagi-theme`](examples/hikarinagi-theme) | 按 Hikarinagi 的 Hina UI 风格重新配色：中性灰、发丝线分隔与青色强调色，适配浅色与深色主题；Windows 11 与 macOS 上侧边栏为半透明磨砂材质 |
| [`hitode`](examples/hitode) | 在 Apple Silicon macOS 上通过独立 Hitode 播放器原生运行 32 位 Windows 视觉小说，支持超分、字体替换、虚拟光驱与运行时安装管理 |
| [`kungal-detail`](examples/kungal-detail) | 用鲲 Galgame（NextMoe 开放 API）数据重做游戏详情页：仿鲲 Galgame 的信息卡片页头、多源评分与游玩时长，介绍 / 角色 / 画廊 / 关联四个标签页和标签、制作方信息栏；按游戏已有的 VNDB / Bangumi / Steam 等 id 精确匹配条目，SQLite 缓存 |
| [`kungal-theme`](examples/kungal-theme) | 按鲲 Galgame 的 KunUI 风格重新配色：淡紫调中性灰、几乎无描边的层级卡片、12px 圆角与鲲 Galgame 蓝，适配浅色与深色主题，默认保留自定义背景 |
| [`pomodoro-overlay`](examples/pomodoro-overlay) | 游戏启动时弹出置顶悬浮窗，显示本次游玩时长与番茄钟专注 / 休息倒计时 |
| [`whale-pet`](examples/whale-pet) | 小鲸鱼默认停靠在窗口右下角，点击或按住有弹簧压扁动画和音效 |

想试用时，克隆本仓库，在「插件 → 添加开发目录」选中对应插件的文件夹。

## 维护示例和模板

在本仓库根目录使用 Node.js 24 和 `package.json` 指定的 pnpm 版本。所有示例和模板共用一份 `pnpm-lock.yaml`。

```bash
corepack enable pnpm
pnpm install --frozen-lockfile
pnpm typecheck
pnpm test
pnpm -C examples/hitode run build
```

升级 SDK 时，修改 [pnpm-workspace.yaml](pnpm-workspace.yaml) 中的 `catalog.lunabox`，填写完整版本号，然后运行 `pnpm sync:sdk`。将配置、锁文件和模板的 `package.json` 一起提交。

示例和根目录的 CLI 通过 `catalog:` 引用 SDK。`lunabox-plugin init` 会把模板复制到独立项目中，因此同步命令会在模板内填入相同的数字版本号，确保生成的项目支持 `npm install`。`pnpm check:sdk` 可检查模板版本。

## 发布官方插件

在 GitHub 打开 **Actions → [Release Plugin](.github/workflows/publish.yml) → Run workflow**，选择 `main` 和一个插件，填写版本号与可选的更新说明。**同步到 Umbra 插件市场** 默认勾选。仅发布到 GitHub 时请取消勾选。

例如，选择 `hitode` 并填写 `0.2.0`，任务会在构建目录的 `plugin.json` 中设置版本号，创建标签 `hitode/v0.2.0`，并将 `hitode-0.2.0.zip` 添加到 GitHub Release。标签指向启动任务时的源码提交，分支中的版本号保持原值。安装时请下载 Release 附件。

### 首次配置 Umbra

1. 在 LunaBox 市场为官方作者登记插件，插件标识须与 `plugin.json` 的 `id` 一致。AI 助手的目录名是 `ai-agent`，标识是 `example-ai-agent`。
2. 在 [market.json](market.json) 中将对应目录名旁的 `null` 替换为 Umbra 分配的数字编号。勾选同步时，任务会在打包前检查该编号。
3. 在作者门户 `/market/dev/tokens` 创建仅授权相应插件的发布令牌。在 GitHub **Settings → Environments** 创建 `umbra` 环境，建议仅允许 `main` 部署。将 API 服务地址设置为环境变量 `UMBRA_API_URL`，格式为 `https://主机名`。将以 `umbra_mpt_` 开头的令牌保存为环境密钥 `UMBRA_PUBLISH_TOKEN`。

同步任务从 GitHub Release 下载原包和更新说明，上传后核对版本号与 SHA-256。首版通过作者令牌上传后进入审核，任务摘要显示 `pending`。可信作者在市场启用 `auto_publish_trusted` 且该插件有正式发布记录时，后续版本可自动发布，摘要显示 `published`。

如果 GitHub 发布成功且 Umbra 尚未收到版本，重新运行失败的任务，或再次填写同一版本号并勾选同步。任务会复用原附件和原发布说明。遇到超时请先在作者门户核实版本状态，Umbra 要求新版本号高于全部历史版本。

## 文档

- [插件 SDK 参考](https://github.com/Saramanda9988/LunaBox/blob/main/docs/plugin-sdk.md)：清单、CLI、组件、插槽与全部 `ctx` 接口
- [插件系统设计](https://github.com/Saramanda9988/LunaBox/blob/main/docs/plugin-system.md)：插件如何加载、隔离与渲染
- 所有接口的精确定义以 `node_modules/lunabox/src/types.ts` 为准

## 参与贡献

模板需要遵守几条约定，`init` 才能正常使用：

- 每个模板是 `templates/<name>/` 下的完整项目。请在 `plugin.json` 的 `description.en-US` 中提供简短的英文简介。`init` 列表只显示英文简介，生成的项目保留全部译文。
- 模板应提供 `assets/icon.svg`，并在 `icon` 字段中引用该文件。Umbra 市场允许省略图标，填写时须引用 ZIP 内的 SVG、PNG 或 WebP 文件，上限为 512 KiB。模板中的内置图标名仅用于 LunaBox 界面控件。
- 只提交源码。`main.js`、`node_modules/`、`*.zip` 已被忽略，`init` 复制时也会跳过。
- 界面文字放在 `locales/zh-CN.json` 和 `locales/en-US.json`。
- 提交 PR 前在模板目录运行 `pnpm typecheck` 和 `pnpm build`，并在 LunaBox 里实际加载一次。

SDK 有变化时，请同时更新 [`skills/lunabox-plugin/`](skills/lunabox-plugin) 里的 skill 和模板。
