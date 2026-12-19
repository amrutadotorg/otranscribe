import { describe, it, expect, vi } from 'bun:test';
import { resolveHlsInput } from '../bunnyResolver';

const UUID = 'f9c59298-ce39-4201-a075-bd445674d54f';
const EMBED = `https://iframe.mediadelivery.net/embed/816690/${UUID}`;

function textResponse(body: string): Response {
  return { ok: true, text: async () => body } as Response;
}

function errorResponse(status: number): Response {
  return { ok: false, status, text: async () => '' } as Response;
}

describe('resolveHlsInput', () => {
  it('resolves a Bunny embed to its playlist and title', async () => {
    const playlistUrl = `https://b-cdn.example.org/${UUID}/playlist.m3u8`;
    const html = `<html><head><title>Fallback title</title>
      <meta property="og:title" content="2008-07-20 After Guru Puja" />
      </head><body><script>url = "https:\\/\\/b-cdn.example.org\\/${UUID}\\/playlist.m3u8";</script></body></html>`;
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(textResponse(html))
      .mockResolvedValueOnce(textResponse('#EXTM3U\n#EXT-X-VERSION:3'));

    await expect(
      resolveHlsInput(
        { kind: 'bunny', embedUrl: EMBED, libraryId: '816690', videoId: UUID },
        fetchMock as unknown as typeof fetch,
      ),
    ).resolves.toEqual({
      playlistUrl,
      title: '2008-07-20 After Guru Puja',
    });

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      EMBED,
      expect.objectContaining({ credentials: 'omit' }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      playlistUrl,
      expect.objectContaining({ credentials: 'omit' }),
    );
  });

  it('falls back to <title> when og:title is absent', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        textResponse(
          `<html><head><title>Document title</title></head><body>https://b-cdn.example.org/${UUID}/playlist.m3u8</body></html>`,
        ),
      )
      .mockResolvedValueOnce(textResponse('#EXTM3U'));

    await expect(
      resolveHlsInput(
        { kind: 'bunny', embedUrl: EMBED, libraryId: '1', videoId: UUID },
        fetchMock as unknown as typeof fetch,
      ),
    ).resolves.toEqual({
      playlistUrl: `https://b-cdn.example.org/${UUID}/playlist.m3u8`,
      title: 'Document title',
    });
  });

  it('accepts a direct playlist and names it from the last path segment', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(textResponse('#EXTM3U\n#EXT-X-ENDLIST'));

    await expect(
      resolveHlsInput(
        {
          kind: 'playlist',
          playlistUrl: 'https://cdn.example.org/retreat/master.m3u8?token=1',
        },
        fetchMock as unknown as typeof fetch,
      ),
    ).resolves.toEqual({
      playlistUrl: 'https://cdn.example.org/retreat/master.m3u8?token=1',
      title: 'master',
    });
  });

  it('falls back to the generic title when the playlist path has no name', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(textResponse('#EXTM3U'));

    await expect(
      resolveHlsInput(
        { kind: 'playlist', playlistUrl: 'https://cdn.example.org/.m3u8' },
        fetchMock as unknown as typeof fetch,
      ),
    ).resolves.toMatchObject({ title: 'HLS video' });
  });

  it('rejects a response that is not an HLS playlist', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(textResponse('<html>not a playlist</html>'));

    await expect(
      resolveHlsInput(
        {
          kind: 'playlist',
          playlistUrl: 'https://cdn.example.org/master.m3u8',
        },
        fetchMock as unknown as typeof fetch,
      ),
    ).rejects.toThrow('Not an HLS playlist');
  });

  it('rejects an embed page without a playlist URL', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        textResponse('<html><title>No stream</title></html>'),
      );

    await expect(
      resolveHlsInput(
        { kind: 'bunny', embedUrl: EMBED, libraryId: '1', videoId: UUID },
        fetchMock as unknown as typeof fetch,
      ),
    ).rejects.toThrow('Bunny embed did not expose a playlist');
  });

  it('rejects a non-OK embed response', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(errorResponse(404));

    await expect(
      resolveHlsInput(
        { kind: 'bunny', embedUrl: EMBED, libraryId: '1', videoId: UUID },
        fetchMock as unknown as typeof fetch,
      ),
    ).rejects.toThrow('HTTP 404');
  });
});
