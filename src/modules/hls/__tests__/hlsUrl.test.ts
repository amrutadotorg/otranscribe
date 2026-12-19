import { describe, it, expect } from 'bun:test';
import { parseHlsUrl, validateHlsUrl } from '../hlsUrl';

const UUID = 'f9c59298-ce39-4201-a075-bd445674d54f';
const EMBED = `https://iframe.mediadelivery.net/embed/816690/${UUID}`;
const t = (key: string) => key;

describe('parseHlsUrl', () => {
  it('normalises a Bunny play link to the embed page', () => {
    expect(
      parseHlsUrl(
        `https://player.mediadelivery.net/play/816690/${UUID}?autoplay=false&lang=en`,
      ),
    ).toEqual({
      kind: 'bunny',
      embedUrl: EMBED,
      libraryId: '816690',
      videoId: UUID,
    });
  });

  it('accepts a Bunny embed link', () => {
    expect(parseHlsUrl(EMBED)).toEqual({
      kind: 'bunny',
      embedUrl: EMBED,
      libraryId: '816690',
      videoId: UUID,
    });
  });

  it('accepts an iframe.mediadelivery.net embed link', () => {
    expect(
      parseHlsUrl(`https://iframe.mediadelivery.net/embed/816690/${UUID}`),
    ).toEqual({
      kind: 'bunny',
      embedUrl: EMBED,
      libraryId: '816690',
      videoId: UUID,
    });
  });

  it('accepts a direct HLS playlist and keeps its query string', () => {
    const url = `https://b-cdn.example.org/${UUID}/playlist.m3u8?token=abc`;
    expect(parseHlsUrl(url)).toEqual({ kind: 'playlist', playlistUrl: url });
  });

  it('accepts an HLS playlist on a non-Bunny host', () => {
    expect(parseHlsUrl('https://media.example.org/live/master.M3U8')).toEqual({
      kind: 'playlist',
      playlistUrl: 'https://media.example.org/live/master.M3U8',
    });
  });

  it('rejects http, non-HLS and malformed URLs', () => {
    expect(parseHlsUrl(`http://player.mediadelivery.net/play/1/${UUID}`)).toBe(
      null,
    );
    expect(
      parseHlsUrl(`https://player.mediadelivery.net/play/not-a-number/${UUID}`),
    ).toBeNull();
    expect(parseHlsUrl('https://www.youtube.com/watch?v=abc')).toBeNull();
    expect(parseHlsUrl('https://example.org/video.mp4')).toBeNull();
    expect(parseHlsUrl('not a url')).toBeNull();
  });
});

describe('validateHlsUrl', () => {
  it('returns null for a supported URL', () => {
    expect(validateHlsUrl(EMBED, t)).toBeNull();
  });

  it('returns the translated error key for an unsupported URL', () => {
    expect(validateHlsUrl('https://example.org/video.mp4', t)).toBe(
      'error-hls-url',
    );
  });
});
