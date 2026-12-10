# Feature notes

Non-obvious implementation details that are easy to undo by accident.

## Phonetic input (transliteration)

Optional Latin → script transliteration (Devanagari, Arabic, Cyrillic, …) in the
editor. Type Latin, press Space: the word is transliterated in the background and
replaced when the response arrives. Space is never delayed.

Flow: `PhoneticInputExtension` intercepts Space → `transliteration.ts` calls
`GET /api/transliterate` → the Bun server's `transliterateProxy.ts` calls Google
Input Tools with an LRU cache, circuit breaker and per-client rate limit → top
candidate replaces the word via a ProseMirror `Mapping` (so concurrent edits
elsewhere don't corrupt positions).

The rate-limit identity is `X-Real-IP` (set by the edge), falling back to the
first `X-Forwarded-For` value, then `'unknown'`.

Key files:

| File                                             | Role                                                    |
| ------------------------------------------------ | ------------------------------------------------------- |
| `src/modules/editor/PhoneticInputExtension.ts`   | Space interception + replacement                        |
| `src/modules/editor/transliteration.ts`          | Client fetch wrapper; returns `[]` on any failure       |
| `src/modules/editor/transliterationLanguages.ts` | 29 languages (code + i18n key) — single source of truth |
| `src/server/transliterateProxy.ts`               | Server proxy, cache, breaker, limiter                   |
| `src/components/SettingsPanel.tsx`               | Enable toggle + language select                         |

Behaviour to preserve:

- **Silent failure.** No network, offline (`navigator.onLine` is checked first),
  proxy error, or empty result → plain Latin text stays. Never surface a toast.
- **No editor recreation.** `Editor.tsx` reads settings through a `useRef(settings)`
  so toggling transliteration does not rebuild the editor and destroy undo history.
- **Settings shape.** `phoneticInput: { enabled, lang }` in `AppSettings`, default
  `enabled: false`, `lang: 'sa-t-i0-und'` (Sanskrit).
- **Fallback default.** If you add a language to `transliterationLanguages.ts`, add
  its label key to `src/l10n/_english.ini` and rebuild locales.

## HLS / Bunny import

The fourth start-screen option accepts two shapes:

- a Bunny Stream share link
  (`player.mediadelivery.net/play|embed/...`, `iframe.mediadelivery.net/embed/...`),
- any direct `https://…/*.m3u8` playlist (query string preserved).

Bunny links are **resolved in the browser**, not on the server: every form is
normalised to `https://iframe.mediadelivery.net/embed/{libraryId}/{videoId}`
(that host sends `Access-Control-Allow-Origin: *`; the `player.` embed page is not
browser-fetchable), then the app extracts the direct `playlist.m3u8` and
`og:title`/`<title>`. `src/modules/hls/bunnyResolver.ts` then preflights the
playlist (`#EXTM3U`) before `useMediaLoader` navigates, so CORS/network errors
stay visible on the start screen. There is no Bunny API key, no `/api` route and
no SSRF surface.

`HLSVideoDriver` plays the resolved playlist: native HLS on Safari/iOS, lazily
imported `hls.js` elsewhere. `hls.js` is a separate `hls-*.js` chunk and is
excluded from the PWA precache (`vite.config.ts`) because HLS needs the network;
local media remains the offline path.

Behaviour to preserve:

- **Online-only.** No HLS download/cache/remux and no `.otr` source persistence
  (YouTube is not restored from `.otr` either).
- **VOD best-effort.** Live streams are not a supported product; a live playlist
  may load but seek/duration can be unreliable.
- **Public Bunny only.** Token/DRM-protected embeds do not expose a playlist and
  fail with the normal load error; a direct signed `.m3u8` still works if CORS
  allows it.
- **No live CDN in tests.** URL parsing and the resolver are unit-tested with a
  mocked `fetch`; real Bunny playback is a manual smoke.

## flushSync in PlayerContext

`PlayerContext.tsx` calls `flushSync` to commit `driverType` before `createPlayer()`
appends elements into `#media-container`. This is deliberate, not an oversight.
Removing it makes the driver append into a container React has not rendered yet —
a race that shows up as a missing or duplicated player element.

## Legacy `.otr` compatibility

`otrFormat.ts` accepts both legacy `"2:03"` string timestamps and modern numeric
`123.45` seconds, and both are covered by fixtures and tests. Treat old `.otr` files
as user data: any parser change must keep both formats loading. See
[testing](testing.md#backwards-compatibility-rule).

## YouTube

The iframe API is loaded dynamically (bundle size), and `YouTubeDriver` implements
the same `Player` interface as the HTML5 drivers. Source detection/validation lives
in `src/components/start-view/useMediaLoader.ts`.
