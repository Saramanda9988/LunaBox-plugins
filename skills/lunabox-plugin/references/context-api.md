# Host services

Query `lunabox-plugin info ctx` to find a service, then inspect a namespace, method or returned type. For example, `info ctx.games` shows its child namespaces, `info ctx.games.tags.list` gives the signature and `info GameTag` gives the result fields.

## Settings and storage

Register a settings schema with `ctx.config.define` and supply labels through `ctx.i18n.t`. Use `type: 'secret'` for masked inputs. Read defaults and saved values with `ctx.config.get` and use `ctx.config.onChange` for live updates.

Use `ctx.storage` for small JSON values, `ctx.db` for the plugin's SQLite tables and `ctx.paths.data` for writable files. Keep bundled assets under the plugin directory. Initialize tables once and await that initialization before queries. Use SQL parameters and `ctx.db.transaction` for dependent writes.

## Games, imports and downloads

For paged lists use `ctx.games.list({ query, limit, offset })`. Resolve external IDs through `ctx.games.findBySource`. Inspect `GamePatch` for writable fields. Fetch tags with `ctx.games.tags.list`. `setTags` replaces user tags and preserves metadata tags. Check the per-game failures returned by `batchUpdate`.

Use `ctx.import.openModal` for interactive imports, `ctx.import.fromPath` for local files and `ctx.downloads.requestInstall` for a download with installation. Query `ctx.downloads.getImportStates` before offering duplicate downloads.

## Providers and runners

Keep plugin and provider IDs consistent across upgrades. The global ID includes both identifiers as `plugin:<pluginId>/<localId>`.

**Metadata** — Inspect `MetadataSourceDef` and `demo metadata-source`. Return `game.source_id` for every search hit, honor `limit` and pass the supplied abort signal to network requests. Normalize pasted URLs and provider IDs consistently.

**Cloud storage** — See `CloudProviderDef` and `demo cloud-provider`. Stream large transfers with `ctx.http.uploadFile` and `ctx.http.downloadFile`. Include `404` or `not found` in the error for a missing remote object. Report changes to asynchronous authorization through `ctx.cloud.setConfigured`. Set `requiresBackupPassword` to false only if the service provides its own account isolation.

**Compatibility runners** — Inspect `LaunchRunnerDefinition` and `game.launch.compat`. On macOS and Linux, return an absolute executable and separate argument array from `plan`. Choose a tracking mode matching the process that stays alive.

## Network and processes

Use `fetch` and parse returned HTML with `ctx.html.parse` when static markup is sufficient. Use `ctx.http.sse` for server-sent events. Handle rejected requests and non-success HTTP statuses separately. Use `ctx.process.exec` for finite jobs and `spawn` for long-running programs. Show the proposed executable and arguments before asking for confirmation. Never send secrets to prompts or logs.
