FROM oven/bun:1.4.5-alpine AS build

WORKDIR /app

# Install from the committed Bun lockfile; lifecycle scripts stay blocked.
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --ignore-scripts

# Copy source and build the Vite app
COPY . .
RUN bun run build

# Build the TypeScript server
RUN bun run build:server

# ─── Production stage ──────────────────────────────────────────

FROM oven/bun:1.4.5-alpine

WORKDIR /app
ENV NODE_ENV=production

# Runtime artifacts only: the Bun server is self-contained and the frontend is
# static. No node_modules, no Node/npm — nothing is installed at runtime.
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/dist ./dist
COPY --from=build /app/dist-server ./dist-server

# The oven/bun base ships a `node -> bun` symlink for shebang fallback. Drop it
# so the runtime exposes no `node` command at all.
RUN rm -rf /usr/local/bun-node-fallback-bin

# Security: non-root user
RUN chown -R bun:bun /app
USER bun

EXPOSE 3000

# Probe through Bun itself — the image ships no curl/wget.
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD ["bun", "-e", "fetch('http://127.0.0.1:' + (process.env.PORT || '3000') + '/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]

CMD ["bun", "dist-server/run.js"]
