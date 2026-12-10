# Transcribe for Amruta.org

A single-page transcription workspace: a user loads one media source and
transcribes it with timestamps.

## Media sources

**Local media**:
A file chosen from the user's device and played from a browser object URL.
_Avoid_: Upload, local file, device file

**YouTube video**:
A remote video identified by a YouTube URL and played through the YouTube
iframe API.
_Avoid_: YT video, YouTube link

**HLS stream**:
A remote HTTP Live Streaming playlist (`https://…/*.m3u8`) played either
natively or through `hls.js`.
_Avoid_: HLS video, m3u8 video, stream URL

**Bunny share link**:
A `player.mediadelivery.net/play|embed/...` or
`iframe.mediadelivery.net/embed/...` URL that identifies a public Bunny Stream
video and resolves to an HLS stream.
_Avoid_: Bunny URL, mediadelivery link, Bunny video

## Documents

**Media source**:
The single local media, YouTube video, or HLS stream currently loaded in the
player.
_Avoid_: Video source, input, media file

**Media name**:
The human-readable label for the current media source, used in the UI and as
the export filename.
_Avoid_: Title, filename, media title
