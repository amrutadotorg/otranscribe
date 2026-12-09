/**
 * sso.ts — SSO gate
 *
 * Verifies the `amruta_sso` cookie (HMAC-SHA256).
 * Token format: `username|expires|sig` (URL-encoded)
 *
 * The gate is a plain `Request → Response | null` function: `null` means
 * "authenticated or public, continue routing", a `Response` is the terminal
 * 302/401 answer.
 */

const COOKIE_NAME = 'amruta_sso';
const LOGIN_URL =
  'https://www.amruta.org/wp-login.php?redirect_to=https://transcribe.amruta.org/';

/** Paths that bypass SSO (PWA assets, favicons) */
const PUBLIC_PATHS = new Set([
  '/manifest.json',
  '/manifest.webmanifest',
  '/service-worker.js',
  '/favicon.ico',
  '/favicon.svg',
  '/favicon.png',
  '/favicon-192.png',
  '/favicon-1024.png',
  '/transcribe-screenshot-1024.jpg',
  '/transcribe-screenshot-org-3600.jpg',
]);

/**
 * Per-language locale files (public/locales/{code}.ini) and the language
 * manifest live under this prefix. There's one file per language rather
 * than a single combined data.ini, so we allow the whole directory
 * instead of listing every language code here individually.
 */
const PUBLIC_PATH_PREFIXES = ['/locales/'];

function hexToBytes(hex: string): ArrayBuffer {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < hex.length; i += 2) {
    bytes[i / 2] = parseInt(hex.substring(i, i + 2), 16);
  }
  return bytes.buffer as ArrayBuffer;
}

async function verifySignature(
  payload: string,
  signature: string,
  secret: string,
): Promise<boolean> {
  try {
    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify'],
    );
    return await crypto.subtle.verify(
      'HMAC',
      key,
      hexToBytes(signature),
      new TextEncoder().encode(payload),
    );
  } catch {
    return false;
  }
}

function unauthorized(pathname: string): Response {
  if (pathname.startsWith('/api/')) {
    return Response.json(
      { error: 'Unauthorized', loginUrl: LOGIN_URL },
      { status: 401 },
    );
  }

  // 302 to the WordPress login — the status the SSO integration has always used.
  return new Response(null, { status: 302, headers: { Location: LOGIN_URL } });
}

/**
 * Check the session. Returns `null` when the request may proceed (public path,
 * development bypass, or a valid cookie) and the terminal response otherwise.
 */
export async function ssoGate(req: Request): Promise<Response | null> {
  // Bypass SSO locally so dev doesn't need a real WordPress SSO cookie
  if (
    process.env.NODE_ENV === 'development' ||
    process.env.SKIP_SSO === 'true'
  ) {
    return null;
  }

  const { pathname } = new URL(req.url);

  if (
    PUBLIC_PATHS.has(pathname) ||
    PUBLIC_PATH_PREFIXES.some((prefix) => pathname.startsWith(prefix))
  ) {
    return null;
  }

  const cookieHeader = req.headers.get('cookie') ?? '';
  const match = cookieHeader.match(
    new RegExp(`(^|;\\s*)${COOKIE_NAME}=([^;]+)`),
  );
  const ssoCookie = match ? match[2] : null;

  if (!ssoCookie) {
    return unauthorized(pathname);
  }

  const parts = decodeURIComponent(ssoCookie).split('|');
  if (parts.length !== 3) {
    return unauthorized(pathname);
  }

  const [username, expiresStr, signature] = parts;
  if (!username || !expiresStr || !signature) {
    return unauthorized(pathname);
  }

  const expires = parseInt(expiresStr, 10);
  if (isNaN(expires) || expires <= Math.floor(Date.now() / 1000)) {
    return unauthorized(pathname);
  }

  const secret = process.env.SSO_SALT;
  if (!secret) {
    console.error('[sso] SSO_SALT environment variable is not set');
    return unauthorized(pathname);
  }

  const payload = `${username}|${expires}`;
  const valid = await verifySignature(payload, signature, secret);

  return valid ? null : unauthorized(pathname);
}
