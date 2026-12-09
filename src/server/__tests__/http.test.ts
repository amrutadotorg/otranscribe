/**
 * http.test.ts — HTTP seam for the Transcribe server
 *
 * Starts the real server on an ephemeral port and talks to it over fetch.
 * This is the behavioral contract for the Bun server. Only status, headers and
 * body are asserted, so the implementation can change without touching this
 * file.
 *
 * Runs under Bun: `bun run test:server`
 */

import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { startServer } from '../index.js';
import type { RunningServer } from '../index.js';

const SSO_SALT = 'seam-test-salt';
const APP_SHELL_MARKER = '<title>Transcribe seam shell</title>';
const ASSET_BODY = 'console.log("seam asset");';
const LOCALE_BODY = '[meta]\nlanguage=en-US\n';
const MANIFEST_BODY = JSON.stringify({ name: 'Transcribe seam manifest' });

const UPSTREAM_URL = 'https://inputtools.google.com/';
const UPSTREAM_RESULT = ['SUCCESS', [['ignored', ['rama', 'raama']]]];

const originalFetch = globalThis.fetch;
const originalNodeEnv = process.env.NODE_ENV;
const originalSkipSso = process.env.SKIP_SSO;

let upstreamCalls = 0;
let upstreamStatus = 200;
let distDir = '';
let server: RunningServer;
let validCookie = '';

type FetchArgs = Parameters<typeof fetch>;

function isUpstreamRequest(input: FetchArgs[0]): boolean {
  const url =
    typeof input === 'string'
      ? input
      : input instanceof URL
        ? input.href
        : input.url;
  return url.startsWith(UPSTREAM_URL);
}

/** Stub only the Google Input Tools upstream; local requests pass through. */
function installFetchStub(): void {
  globalThis.fetch = ((...args: FetchArgs) => {
    if (isUpstreamRequest(args[0])) {
      upstreamCalls++;
      if (upstreamStatus !== 200) {
        return Promise.resolve(
          new Response('upstream down', { status: upstreamStatus }),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify(UPSTREAM_RESULT), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      );
    }
    return originalFetch(...args);
  }) as typeof fetch;
}

async function signCookie(username: string, expires: number): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(SSO_SALT),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(`${username}|${expires}`),
  );
  const hex = Array.from(new Uint8Array(signature))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
  return `amruta_sso=${encodeURIComponent(`${username}|${expires}|${hex}`)}`;
}

interface RequestOptions {
  cookie?: string;
  ip?: string;
  method?: string;
  headers?: Record<string, string>;
}

/**
 * Rate-limit tests send both proxy headers with the same client IP, matching
 * what nginx sets; the server prefers X-Real-IP.
 */
function request(
  pathname: string,
  options: RequestOptions = {},
): Promise<Response> {
  const headers: Record<string, string> = { ...options.headers };
  if (options.cookie) headers.cookie = options.cookie;
  if (options.ip) {
    headers['x-real-ip'] = options.ip;
    headers['x-forwarded-for'] = options.ip;
  }
  return fetch(`${server.url}${pathname}`, {
    method: options.method ?? 'GET',
    headers,
    redirect: 'manual',
  });
}

function get(
  pathname: string,
  options: RequestOptions = {},
): Promise<Response> {
  return request(pathname, options);
}

async function createDistFixture(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'otranscribe-seam-'));
  await fs.mkdir(path.join(dir, 'assets'), { recursive: true });
  await fs.mkdir(path.join(dir, 'locales'), { recursive: true });
  await fs.writeFile(
    path.join(dir, 'index.html'),
    `<!doctype html><html><head>${APP_SHELL_MARKER}</head><body><div id="root"></div></body></html>`,
  );
  await fs.writeFile(path.join(dir, 'assets', 'app.js'), ASSET_BODY);
  await fs.writeFile(path.join(dir, 'locales', 'en-US.ini'), LOCALE_BODY);
  await fs.writeFile(path.join(dir, 'manifest.webmanifest'), MANIFEST_BODY);
  return dir;
}

beforeAll(async () => {
  process.env.SSO_SALT = SSO_SALT;
  process.env.NODE_ENV = 'production';
  delete process.env.SKIP_SSO;

  installFetchStub();
  distDir = await createDistFixture();
  server = await startServer({ port: 0, distDir });
  validCookie = await signCookie(
    'seam-user',
    Math.floor(Date.now() / 1000) + 3600,
  );
});

afterAll(async () => {
  await server?.close();
  await fs.rm(distDir, { recursive: true, force: true });
  globalThis.fetch = originalFetch;
  if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = originalNodeEnv;
  if (originalSkipSso === undefined) delete process.env.SKIP_SSO;
  else process.env.SKIP_SSO = originalSkipSso;
  delete process.env.SSO_SALT;
});

describe('health and session gate', () => {
  it('answers /health without a session', async () => {
    const res = await get('/health');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'ok' });
  });

  it('redirects a missing cookie on an HTML page to the login', async () => {
    const res = await get('/');
    expect(res.status).toBe(302);
    expect(res.headers.get('location') ?? '').toContain('wp-login.php');
  });

  it('rejects a missing cookie on the API with 401 JSON', async () => {
    const res = await get('/api/transliterate?text=rama&lang=sa-t-i0-und');
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual(
      expect.objectContaining({ error: 'Unauthorized' }),
    );
  });

  it('redirects an invalid cookie and rejects it on the API', async () => {
    const cookie = `amruta_sso=${encodeURIComponent('user|9999999999|not-a-signature')}`;

    const page = await get('/', { cookie });
    expect(page.status).toBe(302);
    expect(page.headers.get('location') ?? '').toContain('wp-login.php');

    const api = await get('/api/transliterate?text=rama&lang=sa-t-i0-und', {
      cookie,
    });
    expect(api.status).toBe(401);
    expect(await api.json()).toEqual(
      expect.objectContaining({ error: 'Unauthorized' }),
    );
  });

  it('treats an expired cookie as unauthenticated', async () => {
    const expired = await signCookie(
      'seam-user',
      Math.floor(Date.now() / 1000) - 60,
    );

    const page = await get('/', { cookie: expired });
    expect(page.status).toBe(302);
    expect(page.headers.get('location') ?? '').toContain('wp-login.php');

    const api = await get('/api/transliterate?text=rama&lang=sa-t-i0-und', {
      cookie: expired,
    });
    expect(api.status).toBe(401);
    expect(await api.json()).toEqual(
      expect.objectContaining({ error: 'Unauthorized' }),
    );
  });

  it('serves the public allowlist without a session', async () => {
    const manifest = await get('/manifest.webmanifest');
    expect(manifest.status).toBe(200);
    expect(await manifest.text()).toBe(MANIFEST_BODY);

    const locale = await get('/locales/en-US.ini');
    expect(locale.status).toBe(200);
    expect(await locale.text()).toBe(LOCALE_BODY);
  });

  it('serves the app shell with a valid session', async () => {
    const res = await get('/', { cookie: validCookie });
    expect(res.status).toBe(200);
    expect(await res.text()).toContain(APP_SHELL_MARKER);
  });

  it('falls back to the app shell for extension-less paths', async () => {
    const res = await get('/some/workspace', { cookie: validCookie });
    expect(res.status).toBe(200);
    expect(await res.text()).toContain(APP_SHELL_MARKER);
  });
});

describe('cache policy', () => {
  it('serves hashed assets as immutable for one year', async () => {
    const res = await get('/assets/app.js', { cookie: validCookie });
    expect(res.status).toBe(200);
    expect(await res.text()).toBe(ASSET_BODY);

    const cacheControl = (res.headers.get('cache-control') ?? '').toLowerCase();
    expect(cacheControl).toContain('immutable');
    expect(cacheControl).toContain('max-age=31536000');
  });

  it('keeps locale files fresh with no-cache', async () => {
    const res = await get('/locales/en-US.ini');
    expect(res.status).toBe(200);
    expect((res.headers.get('cache-control') ?? '').toLowerCase()).toContain(
      'no-cache',
    );
  });

  it('keeps the app shell fresh with no-cache', async () => {
    const res = await get('/', { cookie: validCookie });
    expect(res.status).toBe(200);
    expect((res.headers.get('cache-control') ?? '').toLowerCase()).toContain(
      'no-cache',
    );
  });

  it('answers a missing file-like asset with 404', async () => {
    const res = await get('/assets/missing.js', { cookie: validCookie });
    expect(res.status).toBe(404);
  });

  it('serves cache validators and answers If-None-Match with 304', async () => {
    const first = await get('/assets/app.js', { cookie: validCookie });
    expect(first.status).toBe(200);

    const etag = first.headers.get('etag');
    expect(etag).toBeTruthy();
    expect(first.headers.get('last-modified')).toBeTruthy();
    expect((first.headers.get('cache-control') ?? '').toLowerCase()).toContain(
      'immutable',
    );

    const second = await get('/assets/app.js', {
      cookie: validCookie,
      headers: { 'if-none-match': etag ?? '' },
    });
    expect(second.status).toBe(304);
    expect(await second.text()).toBe('');
    expect((second.headers.get('cache-control') ?? '').toLowerCase()).toContain(
      'immutable',
    );
  });
});

describe('static routing', () => {
  it('answers a generic missing file-like path with 404', async () => {
    const res = await get('/missing.js', { cookie: validCookie });
    expect(res.status).toBe(404);
  });

  it('answers a nested missing file-like path with 404', async () => {
    const res = await get('/nested/missing.css', { cookie: validCookie });
    expect(res.status).toBe(404);
  });

  it('serves the app shell for a generic extension-less path', async () => {
    const res = await get('/some/deep/route', { cookie: validCookie });
    expect(res.status).toBe(200);
    expect(await res.text()).toContain(APP_SHELL_MARKER);
  });
});

describe('method contract', () => {
  it('answers non-GET/HEAD methods with 405 and an Allow header', async () => {
    const res = await request('/health', { method: 'POST' });
    expect(res.status).toBe(405);
    expect(res.headers.get('allow')).toBe('GET, HEAD');
  });

  it('answers HEAD for the app shell with 200 and no body', async () => {
    const res = await request('/', { method: 'HEAD', cookie: validCookie });
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('');
  });

  it('answers HEAD for an immutable asset with 200 and no body', async () => {
    const res = await request('/assets/app.js', {
      method: 'HEAD',
      cookie: validCookie,
    });
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('');
    expect((res.headers.get('cache-control') ?? '').toLowerCase()).toContain(
      'immutable',
    );
  });
});

describe('API namespace', () => {
  it('answers the removed download path with 404 instead of the shell', async () => {
    const res = await get('/api/vimeo/download', { cookie: validCookie });
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'Not found' });
  });

  it('answers any unknown /api/* path with 404', async () => {
    const res = await get('/api/definitely-not-a-route', {
      cookie: validCookie,
    });
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'Not found' });
  });
});

describe('transliteration API', () => {
  it('rejects an unauthenticated request', async () => {
    const res = await get('/api/transliterate?text=rama&lang=sa-t-i0-und');
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual(
      expect.objectContaining({ error: 'Unauthorized' }),
    );
  });

  it('rejects a missing or empty text with 400', async () => {
    const missing = await get('/api/transliterate?lang=sa-t-i0-und', {
      cookie: validCookie,
    });
    expect(missing.status).toBe(400);
    expect(await missing.json()).toEqual({ error: 'invalid_text' });

    const empty = await get('/api/transliterate?text=&lang=sa-t-i0-und', {
      cookie: validCookie,
    });
    expect(empty.status).toBe(400);
    expect(await empty.json()).toEqual({ error: 'invalid_text' });
  });

  it('rejects an unsupported lang with 400', async () => {
    const res = await get('/api/transliterate?text=rama&lang=xx-t-i0-und', {
      cookie: validCookie,
    });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'unsupported_lang' });
  });

  it('proxies once and serves repeated words from cache', async () => {
    const ip = '203.0.113.10';
    const query = '/api/transliterate?text=seamcache&lang=sa-t-i0-und';
    const callsBefore = upstreamCalls;

    const first = await get(query, { cookie: validCookie, ip });
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ candidates: ['rama', 'raama'] });
    expect(upstreamCalls).toBe(callsBefore + 1);

    const second = await get(query, { cookie: validCookie, ip });
    expect(second.status).toBe(200);
    expect(await second.json()).toEqual({ candidates: ['rama', 'raama'] });
    expect(upstreamCalls).toBe(callsBefore + 1);
  });

  it('rate limits one client after 30 requests without touching another', async () => {
    const ip = '198.51.100.20';
    const otherIp = '198.51.100.21';

    for (let i = 0; i < 30; i++) {
      const res = await get(
        `/api/transliterate?text=ratelimit${i}&lang=sa-t-i0-und`,
        { cookie: validCookie, ip },
      );
      expect(res.status).toBe(200);
    }

    const limited = await get(
      '/api/transliterate?text=ratelimit-over&lang=sa-t-i0-und',
      { cookie: validCookie, ip },
    );
    expect(limited.status).toBe(429);
    expect(await limited.json()).toEqual(
      expect.objectContaining({ error: 'rate_limited' }),
    );

    const other = await get(
      '/api/transliterate?text=ratelimit-other&lang=sa-t-i0-und',
      { cookie: validCookie, ip: otherIp },
    );
    expect(other.status).toBe(200);
  });

  // Keep this last: opening the circuit breaker affects module state for every
  // later transliteration request in this file.
  it('opens the circuit after five upstream failures', async () => {
    const ip = '192.0.2.60';
    const callsBefore = upstreamCalls;
    upstreamStatus = 503;

    for (let i = 0; i < 5; i++) {
      const res = await get(
        `/api/transliterate?text=breaker${i}&lang=sa-t-i0-und`,
        { cookie: validCookie, ip },
      );
      expect(res.status).toBe(502);
    }
    expect(upstreamCalls).toBe(callsBefore + 5);

    const open = await get(
      '/api/transliterate?text=breaker-open&lang=sa-t-i0-und',
      { cookie: validCookie, ip },
    );
    expect(open.status).toBe(200);
    expect(await open.json()).toEqual({
      candidates: [],
      circuitOpen: true,
    });
    expect(upstreamCalls).toBe(callsBefore + 5);

    upstreamStatus = 200;
  });
});
