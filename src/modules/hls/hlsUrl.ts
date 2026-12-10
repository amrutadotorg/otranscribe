/**
 * hlsUrl.ts — Recognise Bunny Stream share links and direct HLS playlists.
 *
 * Accepted forms:
 *   https://player.mediadelivery.net/play/{libraryId}/{videoId}
 *   https://player.mediadelivery.net/embed/{libraryId}/{videoId}
 *   https://iframe.mediadelivery.net/embed/{libraryId}/{videoId}
 *   https://…/*.m3u8 (query string allowed)
 *
 * All Bunny forms normalise to `iframe.mediadelivery.net/embed/...`: that host
 * sends `Access-Control-Allow-Origin: *` and contains the playlist, whereas the
 * `player.` embed page is not readable from the browser. Direct playlists are
 * kept verbatim so signed query parameters survive.
 */

export type HlsInput =
  | { kind: 'playlist'; playlistUrl: string }
  | {
      kind: 'bunny';
      embedUrl: string;
      libraryId: string;
      videoId: string;
    };

const UUID =
  '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}';

const BUNNY_EMBED_RE = new RegExp(`^/(?:play|embed)/(\\d+)/(${UUID})/?$`);
const BUNNY_IFRAME_RE = new RegExp(`^/embed/(\\d+)/(${UUID})/?$`);

function parseUrl(raw: string): URL | null {
  try {
    return new URL(raw.trim());
  } catch {
    return null;
  }
}

/** Parse a supported HLS/Bunny URL, or return null when it is outside scope. */
export function parseHlsUrl(raw: string): HlsInput | null {
  const url = parseUrl(raw);
  if (!url || url.protocol !== 'https:') return null;

  const host = url.hostname.toLowerCase();

  if (host === 'player.mediadelivery.net') {
    const match = url.pathname.match(BUNNY_EMBED_RE);
    if (!match) return null;
    return {
      kind: 'bunny',
      embedUrl: `https://iframe.mediadelivery.net/embed/${match[1]}/${match[2]}`,
      libraryId: match[1],
      videoId: match[2],
    };
  }

  if (host === 'iframe.mediadelivery.net') {
    const match = url.pathname.match(BUNNY_IFRAME_RE);
    if (!match) return null;
    return {
      kind: 'bunny',
      embedUrl: `https://iframe.mediadelivery.net/embed/${match[1]}/${match[2]}`,
      libraryId: match[1],
      videoId: match[2],
    };
  }

  if (url.pathname.toLowerCase().endsWith('.m3u8')) {
    return { kind: 'playlist', playlistUrl: url.toString() };
  }

  return null;
}

/** Validate for UrlInputModal; returns null when acceptable. */
export function validateHlsUrl(
  url: string,
  t: (key: string) => string,
): string | null {
  return parseHlsUrl(url) ? null : t('error-hls-url');
}
