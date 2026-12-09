/**
 * index.ts — Express server entry point
 *
 * Serves the Vite-built SPA with SSO middleware and the transliteration proxy.
 */

import express from 'express';
import path from 'node:path';
import { ssoMiddleware } from './sso.js';
import { apiNotFoundHandler } from './apiNotFound.js';
import { transliterateHandler } from './transliterateProxy.js';

// Load .env if present. Unlike dotenv/config, loadEnvFile throws when the
// file doesn't exist — that's fine in environments where env vars are
// injected directly by the container/host instead of a .env file.
try {
  process.loadEnvFile();
} catch {
  // No .env file — assume env vars are already set in the environment.
}

const __dirname = import.meta.dirname;

const app = express();
const PORT = Number(process.env.PORT) || 3000;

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

const distDir = path.join(__dirname, '../dist');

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

app.listen(PORT, () => {
  console.log(`[Server] Transcribe for Amruta.org running on port ${PORT}`);
});
