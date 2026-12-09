/**
 * index.ts — Bun HTTP server factory and lifecycle
 *
 * Serves the Vite-built SPA with the SSO gate and the transliteration proxy.
 * Importing this module has no side effects: the process entry is run.ts, and
 * tests start the server with an ephemeral port and a fixture dist directory.
 *
 * Route precedence is explicit:
 *   GET/HEAD → /health (no SSO) → SSO gate → /api/* → static → app shell
 */

import path from 'node:path';
import { ssoGate } from './sso.js';
import { handleTransliterate } from './transliterateProxy.js';

const DEFAULT_PORT = 3000;

const IMMUTABLE_CACHE = 'public, max-age=31536000, immutable';
const NO_CACHE = 'no-cache';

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

function text(
  body: string,
  status: number,
  headers?: Record<string, string>,
): Response {
  return new Response(body, { status, headers });
}

function notFound(): Response {
  return text('Not found', 404, { 'cache-control': NO_CACHE });
}

function methodNotAllowed(): Response {
  return text('Method Not Allowed', 405, {
    allow: 'GET, HEAD',
    'cache-control': NO_CACHE,
  });
}

/**
 * Resolve a URL pathname to a file inside `distDir`, or `null` when the path
 * is malformed or escapes the static root. Decoding happens once; the resolved
 * path is then checked against the root so `%2e%2e%2f` and friends cannot
 * escape.
 */
function resolvePath(distDir: string, pathname: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }

  if (decoded.includes('\0') || decoded.includes('\\')) return null;

  const root = path.resolve(distDir);
  const filePath = path.resolve(
    root,
    `.${decoded.startsWith('/') ? '' : '/'}${decoded}`,
  );
  if (filePath !== root && !filePath.startsWith(root + path.sep)) return null;
  return filePath;
}

/** Serve one file with the given cache policy; missing files answer 404. */
async function fileResponse(
  req: Request,
  filePath: string,
  cacheControl: string,
): Promise<Response> {
  const file = Bun.file(filePath);
  if (!(await file.exists())) return notFound();

  // HTTP validators: a stable ETag from size + mtime lets clients revalidate.
  const etag = `"${file.size.toString(16)}-${Math.floor(file.lastModified).toString(16)}"`;
  const lastModified = new Date(file.lastModified).toUTCString();

  const ifNoneMatch = req.headers.get('if-none-match');
  const ifModifiedSince = req.headers.get('if-modified-since');
  const notModified =
    (ifNoneMatch !== null && ifNoneMatch === etag) ||
    (ifNoneMatch === null &&
      ifModifiedSince !== null &&
      Math.floor(file.lastModified / 1000) * 1000 <=
        Date.parse(ifModifiedSince));

  if (notModified) {
    return new Response(null, {
      status: 304,
      headers: {
        etag,
        'last-modified': lastModified,
        'cache-control': cacheControl,
      },
    });
  }

  return new Response(file, {
    headers: {
      'content-type': file.type || 'application/octet-stream',
      'content-length': String(file.size),
      'cache-control': cacheControl,
      etag,
      'last-modified': lastModified,
    },
  });
}

async function serveStatic(
  req: Request,
  distDir: string,
  pathname: string,
): Promise<Response> {
  const filePath = resolvePath(distDir, pathname);
  if (!filePath) return notFound();

  // 1. Hashed assets — long-lived immutable cache.
  if (pathname.startsWith('/assets/')) {
    return fileResponse(req, filePath, IMMUTABLE_CACHE);
  }

  // 2. Locale files (no hash in the name, must always be fresh).
  if (pathname.startsWith('/locales/')) {
    return fileResponse(req, filePath, NO_CACHE);
  }

  // 3. A file-like path must resolve to a real file, otherwise 404 — never
  //    the shell (a missing bundle must not become HTML).
  const lastSegment = pathname.slice(pathname.lastIndexOf('/') + 1);
  if (lastSegment.includes('.')) {
    return fileResponse(req, filePath, NO_CACHE);
  }

  // 4. Extension-less paths are app routes.
  return fileResponse(req, path.join(distDir, 'index.html'), NO_CACHE);
}

async function route(req: Request, distDir: string): Promise<Response> {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return methodNotAllowed();
  }

  const { pathname } = new URL(req.url);

  // Health check first: load balancers must reach it without a session.
  if (pathname === '/health') {
    return Response.json({ status: 'ok' });
  }

  // Session gate for everything except the public PWA assets.
  const gate = await ssoGate(req);
  if (gate) return gate;

  if (pathname === '/api/transliterate') {
    return handleTransliterate(req);
  }

  // Unknown API paths answer 404 JSON instead of falling through to the shell.
  if (pathname === '/api' || pathname.startsWith('/api/')) {
    return Response.json({ error: 'Not found' }, { status: 404 });
  }

  return serveStatic(req, distDir, pathname);
}

export async function startServer(
  opts: StartOptions = {},
): Promise<RunningServer> {
  const port = opts.port ?? (Number(process.env.PORT) || DEFAULT_PORT);
  const distDir = opts.distDir ?? path.join(import.meta.dirname, '../dist');

  const server = Bun.serve({
    port,
    fetch: async (req) => {
      const response = await route(req, distDir);
      // HEAD must not carry a body, even though the route computed one.
      if (req.method === 'HEAD') {
        return new Response(null, {
          status: response.status,
          headers: response.headers,
        });
      }
      return response;
    },
    error(err) {
      console.error('[server] Unhandled error:', err);
      return text('Internal Server Error', 500);
    },
  });

  const boundPort = server.port ?? port;

  return {
    port: boundPort,
    url: `http://127.0.0.1:${boundPort}`,
    close: async () => {
      await server.stop(true);
    },
  };
}
