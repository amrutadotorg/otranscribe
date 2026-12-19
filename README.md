# Transcribe for Amruta.org

A free, open-source web application for transcription, inspired by [otranscribe.com](https://otranscribe.com/) and rewritten from scratch on a modern stack.

Load audio/video files (local, YouTube, or Bunny/HLS) and transcribe them with a rich text editor that supports inline timestamps. Runs as a PWA with offline support for local media.

## Tech Stack

- React 19 + TypeScript
- Vite 8 (build + dev server)
- TipTap 3 (rich text editor with timestamps)
- HLS playback via native Safari/iOS or lazy-loaded `hls.js` (Bunny Stream links resolve client-side)
- Bun HTTP server (`Bun.serve`) for SSO and transliteration; no Express
- Bun test + Playwright (unit + e2e tests)

## Development

Requires Bun `1.5.0` (install and script runner) and Node `26.15.1` (see
`.nvmrc`; Playwright and the Vite toolchain run under Node). The production
image ships Bun only.

```bash
nvm use
bun install --frozen-lockfile --ignore-scripts
cp .env.example .env   # then fill in SSO_SALT
bun run dev             # Vite dev server (http://localhost:5173)
```

The server is a separate build; `dev:server` runs the bundled output, it does
not watch. It requires Bun (no Node/Express runtime):

```bash
bun run build:server    # bun build → dist-server/run.js
bun run dev:server      # bundled server (dist-server/run.js)
```

## Build & Deploy

```bash
bun run build           # bun check -b && vite build → dist/
bun run build:server    # bun build → dist-server/run.js

# The compose project lives in ~/containers (my_network and the shared
# anchors are defined there); this repo only contributes a fragment.
cd ~/containers
docker compose --progress=plain build transcribe
docker compose up -d --force-recreate transcribe
docker exec nginx nginx -t && docker exec nginx nginx -s reload
```

After deploying, hard-refresh (Ctrl+Shift+R) or unregister the service worker to
pick up the new bundle.

The runtime image is `oven/bun:1.5.0-alpine` with only `dist/`, `dist-server/`
and `package.json` copied in: no installed dependencies, no Node, no npm.

## Testing

```bash
bun run lint            # bun lint
bun run typecheck       # bun check -b
bun run test            # bun test unit tests
bun run test:server     # server HTTP seam under Bun (starts the real server)
bunx playwright install chromium   # once
bun run test:e2e        # Playwright end-to-end tests
```

The full pre-commit gate set (plus `format:check` and `knip`) is in
[AGENTS.md](AGENTS.md); contributor conventions live in [docs/agents](docs/agents/).

## License

Open source — see repository for details.
