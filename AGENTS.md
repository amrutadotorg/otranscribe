# Transcribe for Amruta.org

Free, open-source transcription PWA: load audio/video (local, YouTube, or
HLS/Bunny) and transcribe in a TipTap editor with inline timestamps. React 19 + TypeScript + Vite 8
frontend, small Bun HTTP server (`Bun.serve`, no Express) for SSO and the
transliteration proxy. Repo
`amrutadotorg/otranscribe`, branch `main`.

## Essentials

- **Package manager:** Bun `1.5.0`. Use
  `bun install --frozen-lockfile --ignore-scripts` — `bun.lock` is committed and
  lifecycle scripts stay blocked.
- **Node:** `26.15.1`, pinned in `.nvmrc`. Node still runs Playwright and the
  Vite toolchain. Run `nvm use` before the gates.
- **Typecheck:** `bun run typecheck` (`bun check -b` plus
  `bun check -p tsconfig.server-test.json`). `bun check` follows project
  references and does not emit files. Do **not** substitute plain `tsc --noEmit`:
  the root `tsconfig.json` is solution-style (`files: []`), so it compiles zero
  files and exits 0.
- **Server has a separate build:** `bun run build:server` bundles
  `src/server/run.ts` with `bun build` → `dist-server/run.js`.
  `bun run server` and `bun run dev:server` execute `dist-server/run.js`; neither
  rebuilds or watches. `src/server/index.ts` exports `startServer()` (`Bun.serve`,
  no Express) and has no import-time side effects; `run.ts` is the process entry.
  The server requires Bun. The production image ships Bun only, with no installed
  dependency tree and no Node/npm.
- **Locales are generated:** edit `src/l10n/*.ini`, then `bun run build:locale`.
  Never edit `public/locales/` by hand.

## Before you finish

All six must pass. Fix failures — don't report them and move on.

```bash
bun run format:check
bun run lint
bun run typecheck
bun run test
bun run test:server
bunx knip
```

Add `bun run test:e2e` when you touch UI or player logic. CI runs the same set plus
`vite build` and `docker build`. Details: [verification](docs/agents/verification.md).

## Where to look

| Doc                                                       | Use it for                                              |
| --------------------------------------------------------- | ------------------------------------------------------- |
| [verification](docs/agents/verification.md)               | What each gate covers, CI parity, when e2e is required  |
| [architecture](docs/agents/architecture.md)               | Stack, directory map, key files, cross-cutting patterns |
| [code-conventions](docs/agents/code-conventions.md)       | Components, state, styling, TypeScript, imports, server |
| [testing](docs/agents/testing.md)                         | Bun/Playwright layout, fixtures, backwards-compat rules |
| [i18n](docs/agents/i18n.md)                               | INI format, `t()`/`tHtml()`, adding a language          |
| [features](docs/agents/features.md)                       | Phonetic input, flushSync, `.otr` compatibility         |
| [deployment](docs/agents/deployment.md)                   | Docker deploy, Dependabot, Node upgrades, nginx         |
| [security-advisories](docs/agents/security-advisories.md) | Current overrides and accepted risks                    |

## Non-negotiables

- No new dependencies without justification; prefer native browser APIs and what's
  already installed.
- Keep the runtime image dependency-free: install only in the build stage, then
  copy `dist/`, `dist-server/` and `package.json` into the Bun runtime.
- Never commit `.env` — it is gitignored and holds the SSO salt.
- Commit messages follow Conventional Commits. See
  [git-workflow](docs/agents/git-workflow.md).

## Agent skills

### Issue tracker

Issues and specs live as GitHub issues in `amrutadotorg/otranscribe`. See `docs/agents/issue-tracker.md`.

### Domain docs

Single-context: `GLOSSARY.md` + `docs/adr/` at the repo root, created lazily. See `docs/agents/domain.md`.
