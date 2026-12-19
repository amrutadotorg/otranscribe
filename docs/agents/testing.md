# Testing

## Unit tests — Bun

- Colocated in `__tests__/` next to the module they cover:
  `src/modules/file-io/__tests__/otrFormat.test.ts`.
- Naming: `*.test.ts` / `*.test.tsx`.
- Environment: `bun test` with `jsdom` globally (`bunfig.toml` → `[test]`),
  `globals = "vitest"` so `describe`/`it`/`expect` need no import. Tests import
  from `'vitest'`; Bun ships a compatibility module for it. `tsconfig.app.json`
  loads `bun-types/vitest-globals` for the shim's types. `knip.json` ignores
  `@types/youtube`, `vitest` and `jsdom` because they are loaded globally via
  tsconfig/`bunfig.toml` rather than imported directly.
- `e2e/**` is excluded from `bun test`; a `.spec.ts` in `e2e/` is not a unit test.
- Per-file environment override when needed (e.g. `src/__tests__/contrast.test.ts`
  uses `@vitest-environment node` because it only reads CSS text).

Current coverage lives in `audio-engine/`, `editor/`, `file-io/`, `hls/`,
`settings/` and `src/__tests__/`; the server is covered by the seam below. New
domain logic belongs in a `__tests__/` folder alongside it — not in `e2e/`.

HLS URL parsing and the Bunny resolver are unit-tested with a mocked `fetch` and
jsdom's `DOMParser`. Do **not** call a live Bunny CDN from CI; real playback is a
manual smoke, while Playwright only checks the start-screen option and modal.

## Server seam — Bun

`src/server/__tests__/http.test.ts` is the only server test and the behavioral
contract for routing, cache headers and the SSO gate. It runs under Bun
(`bun:test`):

- Runs via `bun run test:server` with `--environment=node`; the script overrides
  `pathIgnorePatterns` so the server test is not filtered out.
- Starts the real `Bun.serve` server with `startServer({ port: 0, distDir })` on
  an ephemeral port and speaks HTTP over `fetch`; no fabricated Request/Response
  objects.
- Builds its own temp `distDir` (`index.html`, `assets/app.js`,
  `locales/en-US.ini`, `manifest.webmanifest`) with `fs.mkdtemp`, then removes
  it. It does not need a prior Vite build.
- Stubs only the Google Input Tools upstream fetch; local requests pass through.
- Pins the static rules: missing file-like paths 404, extension-less paths get
  the shell, `/assets/*` immutable, everything else `no-cache`.
- Excluded from the unit `bun test` run (`bunfig.toml` → `[test]
pathIgnorePatterns`) and from both TypeScript projects.

When the server implementation changes, keep this file untouched except for
behavior the contract deliberately gains.

## E2E tests — Playwright

- Directory: `e2e/`, naming `*.spec.ts`.
- Chromium only, `workers: 1`, retries in CI only.
- `webServer` boots `bun run dev` on `http://localhost:5173` and reuses an existing
  server, so a `nohup bun run dev &` will not be killed.
- `baseURL` is `http://localhost:5173`; navigate with relative paths.
- `testDir` is `./e2e` — Playwright will not pick up unit tests.

Use e2e for behaviour a unit test cannot see: the editor accepting keystrokes,
timestamps being inserted, the player wiring up.

## Fixtures

`test-fixtures/` holds real files used by tests:

```text
otr/
├── legacy-timestamp.otr     MM:SS string timestamps
├── modern-timestamp.otr     numeric seconds
├── multilang.otr            non-Latin content
├── youtube-source.otr       YouTube-backed document
├── no-media.otr             document without a media reference
└── bold-italic.otr          inline formatting
silence.wav                  audio for player tests
```

Add a fixture rather than inlining a large JSON blob in a test.

## Backwards compatibility rule

`otrFormat.ts` must keep reading **both** legacy `"2:03"` strings and modern numeric
`123.45` timestamps. Any change to the parser requires `bun run test` — and if the
change affects loading, the e2e suite too. Existing `.otr` files are user data;
breaking them is data loss.
