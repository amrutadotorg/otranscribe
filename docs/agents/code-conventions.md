# Code conventions

## Components

- Functional components only.
- One component per file; filename matches the export (`TopBar.tsx` → `TopBar`).
- Props are declared as a local `interface Props` at the top of the file.
- `export default` for components; named exports for hooks, utilities and types.
- A short file-level JSDoc block at the top describing purpose. Most components
  follow this; new ones should too.

```tsx
/**
 * StatusBadge.tsx — Displays a colored badge for entity status
 */

import type { AppSettings } from '../types/settings';

interface Props {
  status: 'active' | 'inactive' | 'error';
  label?: string;
  settings: AppSettings;
}

export default function StatusBadge({ status, label }: Props) {
  const colorMap = {
    active: 'var(--color-success)',
    inactive: 'var(--color-text-muted)',
    error: 'var(--color-danger)',
  };

  return (
    <span className="status-badge" style={{ color: colorMap[status] }}>
      {label ?? status}
    </span>
  );
}
```

## State

- Global state: React Context (`PlayerContext`, `I18nContext`).
- Feature state: custom hooks (`useSettings`, `usePlayer`, `useMediaLoader`).
- Keep state local unless it must cross component boundaries. No Redux/Zustand.
- Persist through `STORAGE_KEYS` from `src/modules/storage/storageKeys.ts`; never
  inline a key string.

## Styling

- Plain CSS with custom properties. No CSS modules, Tailwind or styled-components.
- Design tokens live in the `:root` block of `src/index.css` (colour, spacing,
  typography, shadow, radius). Use `var(--token)` rather than literals.
- Theming is the `.dark` class on `<html>`; token values swap automatically, so
  components should not branch on theme.
- BEM-like class names: `.topbar`, `.topbar-brand`, `.start-card`,
  `.player-btn.primary`.
- Inline styles only for dynamic values (progress width, conditional layout).

## TypeScript

The config is **not** `strict` — `strict` is absent from both `tsconfig.app.json`
and `tsconfig.node.json`. What is actually enforced:

- `noUnusedLocals`, `noUnusedParameters` — dead locals fail the build.
- `verbatimModuleSyntax` — type-only imports must use `import type`.
- `erasableSyntaxOnly` — no parameter properties, no `enum`.
- `noFallthroughCasesInSwitch`.
- `skipLibCheck`, `moduleResolution: bundler`, `noEmit` (Vite emits).
- `bun lint`: `@typescript-eslint/no-explicit-any` is a **warning**, not an error.
- Typecheck gate uses `bun check` (TypeScript 7.1 semantics); `build` runs
  `bun check -b && vite build`, and the server is bundled with `bun build`.

Consequences: assume `null`/`undefined` are possible only where you said so — the
compiler will not force you. Prefer `unknown` over `any`; no `as any` exceptions
are currently accepted.
Use string-literal unions instead of enums, and put shared interfaces in
`src/types/*.d.ts`.

## Imports

- **Use relative imports.** The `@/` alias exists in `vite.config.ts` but no source
  file uses it; matching the codebase beats matching the config.
- `import type { Foo } from '...'` for type-only imports (`verbatimModuleSyntax`).
- Node built-ins take the `node:` prefix: `import path from 'node:path'`.
- Order: React → third-party → local modules → types → styles.

## Server (`src/server/`)

- Separate TypeScript project (`tsconfig.node.json`, with `node` + `bun` types)
  bundled with `bun build` to `dist-server/run.js`.
- `Bun.serve` — no Express, no middleware. One file per concern
  (`sso.ts`, `transliterateProxy.ts`); each exports a `Request → Response`
  handler (`ssoGate` returns `Response | null` to continue routing).
  `index.ts` exports `startServer()` (no import-time side effects); `run.ts` is
  the process entry that loads env and logs the startup line.
- Route precedence is explicit in `index.ts`: health → SSO gate → API → static →
  app shell. Do not reorder without updating the seam test.
- Only `GET` and `HEAD` are served; everything else is `405` with
  `Allow: GET, HEAD`. There is no request-body parsing.
- Static responses are explicit: `/assets/*` immutable for one year, everything
  else `no-cache`. A missing file-like path (last segment has a dot) is `404`;
  an extension-less path is the shell. Unknown `/api/*` is `404` JSON.
- Configuration comes from `process.env`, loaded once with
  `process.loadEnvFile()` in `run.ts` (it throws if `.env` is missing or
  malformed — the catch there is intentional).
- The server requires Bun (`Bun.serve`, `Bun.file`). `bun run dev:server` runs the
  bundled `dist-server/run.js`; rebuild with `bun run build:server` after edits.
- Server behavior is pinned by the HTTP seam test — see
  [testing](testing.md#server-seam--bun).

## Dependencies

- Justify each new dependency; prefer platform APIs or an installed package.
- The PWA ships to users: dynamic-import large optional features (the YouTube
  iframe API is the precedent).
- Run `bun audit` after changing `package.json` and check the accepted-risk list in
  [security-advisories](security-advisories.md) before "fixing" anything.
- TipTap and Floating UI have tight peer ranges — check compatibility before
  bumping React.
