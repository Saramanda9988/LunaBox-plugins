<div align="center">

# LunaBox Plugins

Official plugins, project templates and the AI coding skill for [LunaBox](https://github.com/Saramanda9988/LunaBox) plugin development.

[中文](README.zh-CN.md) | English

</div>

LunaBox plugins are small JavaScript / TypeScript packages that run inside LunaBox. They can add pages and side drawers, extend the game detail page, change the theme, add metadata or cloud sync sources, react to game launches, open floating windows and build AI tools on top of your game library. The UI is drawn natively by LunaBox from components in the `lunabox` SDK, so plugins look and feel like the rest of the app.

## What's in this repository

| Directory | Contents |
| --- | --- |
| [`templates/`](templates) | Starter projects used by `lunabox-plugin init` |
| [`examples/`](examples) | Official plugins, also useful as larger references |
| [`skills/`](skills) | The `lunabox-plugin` skill that teaches AI coding agents the SDK |

## Create a plugin

```bash
npx -p lunabox lunabox-plugin init my-plugin
```

The CLI asks for a template, a plugin id and a display name, copies the template from this repository (no git needed), and offers to install the AI skill. Then:

```bash
cd my-plugin
npm install
npm run build        # src/index.tsx -> main.js
```

In LunaBox, open **Plugins → Add dev directory** and pick the `my-plugin` folder. LunaBox reloads the plugin whenever the folder changes, so rebuilding is enough to see your edits. When you are ready to share it, `npm run release` builds a minified bundle and packs `<id>-<version>.zip`, which users install from the Plugins page.

Useful options: `--template=<name>`, `--id=<id>`, `--name=<display name>`, `--yes` (no prompts), `--no-skills`. Set `GITHUB_TOKEN` if you hit the GitHub API rate limit.

### Templates

| Template | Shows how to |
| --- | --- |
| [`basic`](templates/basic) (default) | Add a sidebar page, a settings form, translations and local storage |
| [`game-detail`](templates/game-detail) | Add a game detail tab and side panel backed by the plugin's own SQLite database, plus a game context-menu action with a confirmation dialog |
| [`theme`](templates/theme) | Override the accent colors and global corner radius, applied live when settings change |
| [`metadata-source`](templates/metadata-source) | Register a new metadata source with search, fetch by id, id normalization and rate limiting (uses the public VNDB API) |
| [`overlay`](templates/overlay) | Open an always-on-top transparent window when a game starts and close it when the session ends, with a top bar toggle |
| [`ai-chat`](templates/ai-chat) | Build a streaming AI chat in the side drawer with tools that query the game library, using the model configured in LunaBox |
| [`cloud-provider`](templates/cloud-provider) | Register a custom cloud sync provider with streaming file upload/download, listing, deletion, connection testing and a config form |

## AI coding skill

The [`lunabox-plugin`](skills/lunabox-plugin/SKILL.md) skill guides coding agents through native UI, host services and packaging. It queries the project's installed SDK for offline API signatures and examples. With older SDKs it reads the local TypeScript declarations. The CLI offers to install the skill during `init`. To install it in an existing project, run the following command.

```bash
npx skills add Saramanda9988/LunaBox-plugins
```

## Official plugins

| Plugin | Description |
| --- | --- |
| [`ai-agent`](examples/ai-agent) | An AI library assistant in the style of Claude / Codex desktop: streaming replies, expandable tool calls, library queries and edits, scraping web pages into the library, and commands that need confirmation. Bundles [pi](https://github.com/earendil-works/pi) and supports OpenAI-compatible and Anthropic endpoints |
| [`hikarinagi-detail`](examples/hikarinagi-detail) | Redesigns the game detail page with Hikarinagi data: full-width hero image and transparent logo, native launch bar, a screenshot gallery and a detailed info panel, cached in SQLite |
| [`hikarinagi-theme`](examples/hikarinagi-theme) | Recolors LunaBox in Hikarinagi's Hina UI style: neutral grays, hairline dividers and a teal accent for light and dark themes, with a translucent sidebar on Windows 11 and macOS |
| [`hitode`](examples/hitode) | Runs 32-bit Windows visual novels natively on Apple Silicon macOS via a standalone Hitode subprocess player, with upscaling, font overrides, virtual discs and a runtime manager |
| [`kungal-detail`](examples/kungal-detail) | Rebuilds the game detail page with KunGal data (NextMoe Open API): a KunGal-style info card header with ratings and play times from several sources, Intro / Characters / Gallery / Relations tabs and a tags-and-makers side panel. Matches entries exactly through the game's existing VNDB / Bangumi / Steam ids, cached in SQLite |
| [`kungal-theme`](examples/kungal-theme) | Recolors LunaBox in KunGal's KunUI style: lavender-tinted grays, nearly borderless layered cards, 12px corners and the KunGal blue for light and dark themes, keeping custom backgrounds by default |
| [`pomodoro-overlay`](examples/pomodoro-overlay) | A floating window that shows the current play time and a pomodoro focus / break timer when a game starts |
| [`whale-pet`](examples/whale-pet) | A bouncy whale that sits in the bottom-right corner of the window by default, with a squish animation and sound effects when you press it |

To try one, clone this repository and add the plugin's folder in **Plugins → Add dev directory**.

## Maintaining examples and templates

Use Node.js 24 and the pnpm version specified in `package.json` at the repository root. Examples and templates share one `pnpm-lock.yaml`.

```bash
corepack enable pnpm
pnpm install --frozen-lockfile
pnpm typecheck
pnpm test
pnpm -C examples/hitode run build
```

To upgrade the SDK, set `catalog.lunabox` in [pnpm-workspace.yaml](pnpm-workspace.yaml) to an exact version and run `pnpm sync:sdk`. Commit the workspace configuration, lockfile and updated template manifests together.

The examples and root CLI use `catalog:`. Since `lunabox-plugin init` copies a template into a standalone project, the sync command puts the same explicit version in each template so `npm install` works there. Run `pnpm check:sdk` to check the template versions.

## Releasing an official plugin

Open **Actions → [Release Plugin](.github/workflows/publish.yml) → Run workflow** on GitHub. Select `main` and one plugin, enter a version and optionally add release notes. **Sync to Umbra** is checked by default. Clear it for a GitHub-only release.

For example, choosing `hitode` and entering `0.2.0` sets the version in the build copy of `plugin.json`, tags the selected commit as `hitode/v0.2.0` and attaches `hitode-0.2.0.zip` to the GitHub Release. The branch retains its original version. Install the attached ZIP.

### Umbra setup

1. Register the plugin under the official author in the LunaBox marketplace using the exact `id` from `plugin.json`. The `ai-agent` directory uses the ID `example-ai-agent`.
2. Replace `null` next to the directory name in [market.json](market.json) with the numeric ID assigned by Umbra. The build checks this ID when sync is enabled.
3. Create a publish token scoped to the relevant plugins at `/market/dev/tokens`. In GitHub **Settings → Environments**, create the `umbra` environment and restrict deployments to `main`. Set the environment variable `UMBRA_API_URL` to the API origin only, such as `https://api.example.org`. Store the `umbra_mpt_` token in the environment secret `UMBRA_PUBLISH_TOKEN`.

The sync job downloads the original ZIP and notes from GitHub, uploads them and checks the returned version and SHA-256. The first token upload enters review (`pending`). Subsequent versions can publish automatically (`published`) when the author is trusted, the market enables `auto_publish_trusted` and the plugin has a published version.

If GitHub succeeded and Umbra has yet to receive the version, rerun the failed job or dispatch the same version with sync enabled. This reuses the original asset and notes. After a timeout, check the author portal first. Umbra requires each upload to exceed all previous versions.

## Documentation

- [Plugin SDK reference](https://github.com/Saramanda9988/LunaBox/blob/main/docs/plugin-sdk.md): manifest, CLI, components, slots and every `ctx` API
- [Plugin system design](https://github.com/Saramanda9988/LunaBox/blob/main/docs/plugin-system.md): how plugins are loaded, isolated and rendered
- The types in `node_modules/lunabox/src/types.ts` are the exact source of truth for every API

## Contributing

Templates follow a few rules so `init` can use them:

- Each template is a complete project in `templates/<name>/` with a `plugin.json`. Give it a short `description.en-US` for the English-only `init` menu. Generated projects keep all translations.
- Include `assets/icon.svg` and set `icon` to that file. Umbra accepts an omitted icon or a bundled SVG, PNG or WebP file up to 512 KiB. Use built-in icon names for LunaBox UI controls only.
- Commit sources only. `main.js`, `node_modules/` and `*.zip` are ignored, and `init` skips them when copying.
- Put user-facing text in `locales/zh-CN.json` and `locales/en-US.json`.
- Run `pnpm typecheck` and `pnpm build` in the template directory, then load the result in LunaBox before opening a pull request.

When the SDK changes, update the skill in [`skills/lunabox-plugin/`](skills/lunabox-plugin) along with the templates.
