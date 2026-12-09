/**
 * index.ts — Express app factory and server lifecycle
 *
 * Serves the Vite-built SPA with SSO middleware and the transliteration proxy.
 * Importing this module has no side effects: the process entry is run.ts, and
 * tests start the server with an ephemeral port and a fixture dist directory.
 */

import express from 'express';
import type { Server } from 'node:http';
import path from 'node:path';
import { ssoMiddleware } from './sso.js';
import { apiNotFoundHandler } from './apiNotFound.js';
import { transliterateHandler } from './transliterateProxy.js';

const DEFAULT_PORT = 3000;

export interface StartOptions {
  /** Port to bind. `0` asks the OS for an ephemeral port. Defaults to `PORT` or 3000. */
  port?: number;
  /** Static root. Defaults to the Vite build output next to the compiled server. */
  distDir?: string;
}

export interface RunningServer {
  port: number;
  url: string;
  close(): Promise<void>;
}

function createApp(distDir: string) {
  const app = express();

  // Trust first proxy (Cloudflare → nginx → Express)
  // Required for X-Forwarded-For to reflect the real client IP in rate limiters.
  app.set('trust proxy', 1);

  // Health check (must be before SSO so load balancers can reach it)
  app.get('/health', (_req, res) => {
    res.status(200).json({ status: 'ok' });
  });

  // SSO middleware — applied to all routes
  app.use(ssoMiddleware);

  // Transliteration proxy (phonetic input)
  app.get('/api/transliterate', transliterateHandler);

  // Unknown API paths answer 404 instead of falling through to the app shell.
  app.use('/api', apiNotFoundHandler);

  // 1. Hashed assets — serve with long-lived immutable cache
  app.use(
    '/assets',
    express.static(path.join(distDir, 'assets'), {
      maxAge: '1y',
      immutable: true,
    }),
  );

  // 2. Locale files (no hash in name, must always be fresh)
  app.use(
    '/locales',
    express.static(path.join(distDir, 'locales'), {
      setHeaders: (res) => {
        res.setHeader('Cache-Control', 'no-cache');
      },
    }),
  );

  // 3. All other static files (HTML, SW, webmanifest, favicons, icons)
  app.use(
    express.static(distDir, {
      setHeaders: (res) => {
        res.setHeader('Cache-Control', 'no-cache');
      },
    }),
  );

  // The "catchall" handler: for any request that doesn't
  // match one above, send back React's index.html file.
  app.get('/{*splat}', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(distDir, 'index.html'));
  });

  return app;
}

export async function startServer(
  opts: StartOptions = {},
): Promise<RunningServer> {
  const port = opts.port ?? (Number(process.env.PORT) || DEFAULT_PORT);
  const distDir = opts.distDir ?? path.join(import.meta.dirname, '../dist');
  const app = createApp(distDir);

  const listener = app.listen(port);
  await new Promise<void>((resolve, reject) => {
    listener.once('listening', resolve);
    listener.once('error', reject);
  });

  const address = listener.address();
  const boundPort =
    address && typeof address === 'object' ? address.port : port;

  return {
    port: boundPort,
    url: `http://127.0.0.1:${boundPort}`,
    close: () =>
      new Promise<void>((resolve, reject) => {
        (listener as Server).close((err) => (err ? reject(err) : resolve()));
      }),
  };
}
