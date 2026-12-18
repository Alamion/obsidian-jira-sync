---
name: obsidian-plugin
description: >-
    General Obsidian plugin development conventions — bundling with esbuild,
    manifest structure, plugin lifecycle (onload/onunload), settings persistence,
    and coding patterns for community plugins. Use when writing or modifying
    any Obsidian plugin.
license: MIT
compatibility: opencode
---

# Obsidian Plugin Development

## When to Use

Use for host lifecycle, packaging and TypeScript conventions. For Jira-specific
owners and checks, start with `.opencode/skills/jira-sync/SKILL.md`.

## Steps

- `Plugin` class from `obsidian` package with `onload()` / `onunload()` lifecycle
- Entry: `src/main.ts`, output: `main.js` (bundled via esbuild)
- Ship `main.js`, `manifest.json` and generated `styles.css` together for this plugin.
- Obsidian persists JSON through `loadData()` / `saveData()`. Use the plugin's
  `saveSettings(update)` queue for feature writes.

## Bundling

- **esbuild**: bundles all source + runtime deps into single `main.js`
- Externals: `obsidian`, `electron`, built-in Node modules and the specific
  CodeMirror/Lezer packages listed in `esbuild.config.mjs`.
- Format: CJS, target: ES2018
- Sourcemaps in dev only

## Manifest (`manifest.json`)

```json
{
	"id": "stable-id", // Never change after release
	"name": "Display Name",
	"version": "x.y.z", // SemVer
	"minAppVersion": "1.x.x",
	"description": "...",
	"author": "...",
	"isDesktopOnly": false
}
```

## Cleanup

- Use `this.register*` helpers (`registerEvent`, `registerDomEvent`, `registerInterval`, `registerEditorExtension`) for automatic cleanup on unload
- Never leak event listeners or intervals

## Code conventions

- `tsconfig.json` enables `noEmit`, `noImplicitAny` and `strictNullChecks`.
- `src/main.ts` minimal — delegate to modules
- `async/await` over promises
- Bundle all deps — no unbundled runtime dependencies
- Prefer `checkCallback` for commands (cleaner UX)
