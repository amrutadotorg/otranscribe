# Architecture

## Stack

| Concern     | Choice                                                                    |
| ----------- | ------------------------------------------------------------------------- |
| UI          | React 19, TypeScript 6, Vite 8                                            |
| Editor      | TipTap 3 (StarterKit + Bold/Italic/Underline, custom Timestamp node)      |
| Styling     | Plain CSS + custom properties in `src/index.css`; no CSS modules/Tailwind |
| State       | React Context (`PlayerContext`, `I18nContext`) + hooks (`useSettings`)    |
| Routing     | Manual `AppView` state in `App.tsx`; no React Router                      |
| Persistence | `localStorage` (settings, backups)                                        |
| Playback    | HTML5 audio/video, YouTube iframe API, native HLS or lazy `hls.js`        |
| Server      | Bun `Bun.serve` (no Express), separate TS project → `dist-server/`        |
| PWA         | `vite-plugin-pwa` (Workbox)                                               |
| i18n        | Custom INI parser, per-language files                                     |
| Tests       | Vitest (jsdom) + Playwright (chromium) + Bun (server seam)                |

## Directory map

```text
src/
├── main.tsx                  entry; mounts <App />, runs legacy migration
├── App.tsx                   view routing, theme, providers
├── index.css                 design tokens + global styles
├── __tests__/                cross-cutting tests (contrast)
├── components/               one component per file
│   └── start-view/           useMediaLoader hook (URL validation + loading)
├── l10n/                     translation sources (.ini) + generated/
├── modules/
│   ├── audio-engine/         Player interface, factory, PlayerContext, drivers/
│   ├── editor/               TipTap setup, timestamp node, phonetic input
│   ├── file-io/              .otr import/export, txt/md export
│   ├── hls/                  Bunny share-link resolver + HLS URL validation
│   ├── platform/             Mac/Windows detection, shortcut labels
│   ├── settings/             useSettings hook + defaults
│   ├── storage/              autosave, backups, migration
│   └── shell/                i18n context/parser, URL params
├── server/                   Bun.serve: index (routes/startServer), run (entry)
└── types/                    shared .d.ts (otr, player, settings)
```

Outside `src/`: `e2e/` (Playwright), `test-fixtures/` (`.otr` + audio),
`scripts/build-locale.mjs`, `public/locales/` (generated — do not edit).

## Key files

| File                                         | Purpose                                     |
| -------------------------------------------- | ------------------------------------------- |
| `src/App.tsx`                                | View state, theme, provider composition     |
| `src/modules/audio-engine/PlayerContext.tsx` | Global player state + controls              |
| `src/modules/editor/Editor.tsx`              | TipTap configuration                        |
| `src/modules/file-io/otrFormat.ts`           | `.otr` parse/serialise                      |
| `src/modules/settings/useSettings.ts`        | Settings persistence + deep merge           |
| `src/types/settings.d.ts`                    | `AppSettings` — the settings schema         |
| `src/modules/hls/`                           | Bunny link resolution + HLS URL validation  |
| `src/modules/audio-engine/drivers/`          | Local, YouTube and HLS player drivers       |
| `vite.config.ts`                             | Build, PWA, proxy, `@` alias, Vitest config |

## Media sources

`PlayerDriverType` is the single switch for playback: `HTML5_AUDIO`,
`HTML5_VIDEO`, `YOUTUBE`, `HLS`. Adding a source type means adding a driver and
one case in `Player.ts` — not branching in components.

HLS is the only remote stream that is not an iframe. `HLSVideoDriver` uses native
playback on Safari/iOS and dynamically imports `hls.js` elsewhere; the library is
a separate build chunk and is excluded from the PWA precache. Bunny share links
are resolved in `src/modules/hls/` (client-side, public embed page) before the
player navigates; no server endpoint or API key is involved. See
[features](features.md#hls--bunny-import) and `docs/adr/0001-client-side-bunny-resolver.md`.

## HTTP server

`src/server/index.ts` is a small `Bun.serve` app; `run.ts` is the process entry.
There is no Express and no middleware stack — each concern is a function:

| File                    | Role                                                         |
| ----------------------- | ------------------------------------------------------------ |
| `index.ts`              | Route precedence, static serving, `startServer()`            |
| `run.ts`                | Loads `.env`, starts the server, logs, handles SIGTERM       |
| `sso.ts`                | `Request → Response \| null` session gate                    |
| `transliterateProxy.ts` | `Request → Response` transliteration proxy + in-memory state |

Route precedence is explicit and order-dependent:

1. `GET`/`HEAD` only — every other method answers `405` with `Allow: GET, HEAD`.
2. `/health` — no session required.
3. SSO gate — public PWA assets pass, API paths get `401` JSON, everything
   else redirects to the WordPress login.
4. `/api/transliterate`; any other `/api/*` (including the retired
   `/api/vimeo/download`) is `404` JSON and never the app shell.
5. Static files from `dist/`.
6. App shell fallback (`dist/index.html`).

Static policy: `/assets/*` is `public, max-age=31536000, immutable`;
`/locales/*`, the shell and every other file are `no-cache`. A file-like path
whose last segment contains a dot must resolve to a real file — otherwise it is
`404`, not the shell. Extension-less paths return the shell (client routes). The
server decodes once, rejects NUL/backslash and resolves the path against
`distDir`, so traversal cannot escape the static root.

The production image copies only `dist/`, `dist-server/` and `package.json`; it
has no `node_modules` and no Node/npm. See [deployment](deployment.md).

## Cross-cutting patterns

- **View routing** is a `useState<AppView>` in `App.tsx` (`'start' | 'transcribe'`).
  No router, no URL sync — keep it that way unless asked.
- **Custom DOM events** (`editor:focus`, `editor:format`) are dispatched via
  `document.dispatchEvent(new CustomEvent(...))` to reach the editor from the
  toolbar, which lives outside the editor tree.
- **Settings are deep-merged** with `DEFAULT_SETTINGS`, so partial or older stored
  objects remain valid. New settings fields need a default in
  `src/modules/settings/defaults.ts`.
- **localStorage keys** are centralised in `src/modules/storage/storageKeys.ts`; never
  hard-code a key string.
- **Player drivers** implement the `Player` interface (`HTML5AudioDriver`,
  `HTML5VideoDriver`, `YouTubeDriver`). Adding a source type means adding a driver,
  not branching in components.
- **`flushSync` in `PlayerContext`** is deliberate — see
  [features](features.md#flushsync-in-playercontext).
