# Verification

Every task ends with the same six gates. They are fast; run them, don't guess.

| #   | Command                | What it covers                                                            |
| --- | ---------------------- | ------------------------------------------------------------------------- |
| 1   | `bun run format:check` | `bun fmt --check` over **the whole repo**, including `.yml`/`.json`/`.md` |
| 2   | `bun run lint`         | `bun lint` on `src/**/*.{ts,tsx}` only                                    |
| 3   | `bun run typecheck`    | `bun check -b` (app + server) and seam project                            |
| 4   | `bun run test`         | `bun test` single run                                                     |
| 5   | `bun run test:server`  | Server HTTP seam under Bun (`bun:test`)                                   |
| 6   | `bunx knip`            | Unused files, exports and dependencies                                    |

## Gate notes

**Formatting covers YAML.** CI runs `bun fmt --check` from the repo root, so
`docker-compose.prod.yml` and `.github/*.yml` are in scope. Bun's formatter
normalises quoting — write `'false'`, not `"false"`. Run `bun run format` to fix
everything before committing.

**Lint scope is narrow.** `bun lint src` skips `scripts/`, `e2e/` and config
files; `bunfig.toml` → `[lint] ignorePatterns` also ignores `dist/`,
`dist-server/`, `node_modules/`. A clean lint does not mean
`scripts/build-locale.mjs` is correct. `@typescript-eslint/no-explicit-any` is a
**warning**, so a clean run can still contain `any`. Because `react` is in
`package.json`, `bun lint` also enables React hooks rules (exhaustive-deps
warnings do not fail the run).

**Typecheck checks both projects and the seam project.** `bun check -b` follows
`references` and checks `tsconfig.app.json` and `tsconfig.node.json` without
emitting files; it does not cache unless `-i` is passed. The second command,
`bun check -p tsconfig.server-test.json`, typechecks the server seam test
(`src/server/__tests__`), which the build projects exclude. The root
`tsconfig.json` has `files: []` and only `references`; unlike plain
`tsc --noEmit`, `bun check` follows them. The `typescript` package is not
installed; the IDE uses its own TypeScript, while Bun's checker reports
TypeScript 7.1 semantics. The app build runs `bun check -b && vite build`; the
server build bundles `src/server/run.ts` with `bun build` to
`dist-server/run.js`.

**Knip ignores the server and globally loaded packages.** `knip.json` sets
`ignore: ["src/server/**"]`, so unused server exports won't be reported. It also
sets `ignoreDependencies: ["@types/youtube", "jsdom", "vitest"]`:
`@types/youtube` is loaded via `tsconfig.app.json` `types`, `jsdom` is loaded by
`bun test` via `bunfig.toml`, and `vitest` is Bun's built-in compatibility
module. Knip's TypeScript plugin is inactive without the `typescript` package,
so it does not resolve tsconfig `types` entries on its own. Knip runs under Node
— if it crashes with an array-buffer or ABI error, check `node -v` against
`.nvmrc`.

**Bun installs; Node runs the frontend tooling; Bun runs the server.** `bun run
<script>` reads `package.json`, but Playwright and Vite still
execute under Node. `bun run test` and `bun run test:server` run under Bun.
`bun run test:server` starts the real `Bun.serve` server on an ephemeral port and
talks to it over `fetch`. The container ships Bun only, with no installed
dependency tree.

`tsconfig.app.json` excludes `src/server`; `tsconfig.node.json` compiles it with
`types: ["node", "bun"]` and excludes `src/server/__tests__`. The seam test is
typechecked separately by `tsconfig.server-test.json`.

**The server seam test is excluded from the unit run** (`bunfig.toml` →
`[test] pathIgnorePatterns`) and from the two build projects, but `bun run
typecheck` checks it via `tsconfig.server-test.json`. It needs Bun on `PATH`; run
it with `bun run test:server`.

## When e2e is required

Run `bun run test:e2e` in addition to the six gates whenever the change touches:

- anything under `src/components/` or `src/modules/editor/`,
- player logic (`src/modules/audio-engine/`),
- keyboard shortcuts or the paste pipeline.

Playwright starts its own dev server on `http://localhost:5173` and reuses one that
is already running, so no manual `bun run dev` is needed.

## CI parity

`.github/workflows/ci.yml` runs, on every push and PR to `main`:

```text
bun install --frozen-lockfile --ignore-scripts → test:server → lint → format:check
      → typecheck → test → build (bun check -b && vite build) → knip
      → playwright install chromium → test:e2e → docker build
```

Green CI is the same bar as local verification, plus the production bundle and
image build. Do not push code that fails any gate locally.
