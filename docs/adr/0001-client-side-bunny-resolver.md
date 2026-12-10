# Resolve Bunny share links in the browser, not on the server

Bunny share links point at an HTML player page, not at a media file. The public
embed page (`https://iframe.mediadelivery.net/embed/{libraryId}/{videoId}`) sends
`Access-Control-Allow-Origin: *` and contains the direct `playlist.m3u8` plus the
video title, so the client can fetch and parse it without a server round trip.
(`player.mediadelivery.net/embed` carries the same data but is not reachable from
the browser, so every Bunny form normalises to the `iframe.` host.)
We chose that over a server-side resolver because it needs no Bunny API key, no
new `/api` route, no rate limiter, and no SSRF surface; the trade-off is that
only public (non-token) Bunny videos are supported, and the resolver depends on
the embed page's HTML shape.

## Considered options

- **Server scrape / Bunny API key** — more robust for private videos, but adds a
  secret, an endpoint, and an SSRF boundary for no gain on public links.
- **Require a direct `.m3u8`** — simplest, but a poor share-link experience.

Private/token-protected videos and live streams stay out of scope; a direct
signed `.m3u8` still works when CORS allows it.
