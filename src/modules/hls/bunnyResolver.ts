/**
 * bunnyResolver.ts — Turn a Bunny share link into a direct HLS playlist.
 *
 * Bunny's public `iframe.mediadelivery.net/embed` page sends
 * `Access-Control-Allow-Origin: *` and contains the video title plus the
 * pull-zone playlist URL, so this runs in the browser: no server round trip, no
 * API key, no SSRF surface. Only public (non-token) videos are supported — a
 * private embed that hides the playlist fails with the normal load error.
 */

import type { HlsInput } from './hlsUrl';

export interface ResolvedHls {
  playlistUrl: string;
  title: string;
}

const FETCH_TIMEOUT_MS = 15_000;
const FALLBACK_TITLE = 'HLS video';

async function fetchText(
  fetchImpl: typeof fetch,
  url: string,
): Promise<string> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const response = await fetchImpl(url, {
      signal: controller.signal,
      credentials: 'omit',
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} for ${url}`);
    }
    return await response.text();
  } finally {
    clearTimeout(timeout);
  }
}

function playlistUrlFromHtml(html: string): string | null {
  // JSON-embedded URLs may escape slashes as `\/`; normalise before matching.
  const normalised = html.replace(/\\\//g, '/');
  const match = normalised.match(
    /https:\/\/[^"'\s<>]+?\/playlist\.m3u8(?:\?[^"'\s<>]*)?/,
  );
  return match?.[0] ?? null;
}

function titleFromHtml(html: string): string | null {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const ogTitle = doc
    .querySelector('meta[property="og:title"]')
    ?.getAttribute('content')
    ?.trim();
  const documentTitle = doc.querySelector('title')?.textContent?.trim();
  return ogTitle || documentTitle || null;
}

function titleFromPlaylistUrl(playlistUrl: string): string {
  try {
    const segment = new URL(playlistUrl).pathname
      .split('/')
      .filter(Boolean)
      .pop();
    const title = segment?.replace(/\.m3u8$/i, '').trim();
    return title || FALLBACK_TITLE;
  } catch {
    return FALLBACK_TITLE;
  }
}

async function assertPlaylist(
  fetchImpl: typeof fetch,
  playlistUrl: string,
): Promise<void> {
  const text = await fetchText(fetchImpl, playlistUrl);
  if (!text.trimStart().startsWith('#EXTM3U')) {
    throw new Error('Not an HLS playlist');
  }
}

/**
 * Resolve the input to a playable playlist and human-readable title, and
 * preflight the playlist before the player navigates away from the start view.
 */
export async function resolveHlsInput(
  input: HlsInput,
  fetchImpl: typeof fetch = fetch,
): Promise<ResolvedHls> {
  if (input.kind === 'playlist') {
    await assertPlaylist(fetchImpl, input.playlistUrl);
    return {
      playlistUrl: input.playlistUrl,
      title: titleFromPlaylistUrl(input.playlistUrl),
    };
  }

  const html = await fetchText(fetchImpl, input.embedUrl);
  const playlistUrl = playlistUrlFromHtml(html);
  if (!playlistUrl) {
    throw new Error('Bunny embed did not expose a playlist');
  }

  await assertPlaylist(fetchImpl, playlistUrl);

  return {
    playlistUrl,
    title: titleFromHtml(html) ?? FALLBACK_TITLE,
  };
}
