import { describe, expect, it, vi } from 'vitest';
import { RESTING, UNREACHABLE, startShow } from '@/lib/start-show';

const body = { showId: 's1', roomName: 'show-s1', token: 'tok', livekitUrl: 'wss://example.test' };

function fakeFetch(status: number, json: unknown = {}) {
  return vi.fn(async () => new Response(JSON.stringify(json), { status }));
}

describe('startShow', () => {
  it('posts to /shows and returns the parsed show', async () => {
    const fetch = fakeFetch(201, body);
    await expect(startShow({ fetch, apiUrl: 'http://api.test/' })).resolves.toEqual(body);
    expect(fetch).toHaveBeenCalledWith('http://api.test/shows', expect.objectContaining({ method: 'POST' }));
  });

  it('turns a rate limit into a readable error', async () => {
    await expect(startShow({ fetch: fakeFetch(429), apiUrl: 'http://api.test' })).rejects.toThrow(RESTING);
    expect(RESTING).toBe('The magician is resting. Try again in a minute.');
  });

  it('turns a failed dispatch into a readable error', async () => {
    await expect(startShow({ fetch: fakeFetch(502), apiUrl: 'http://api.test' })).rejects.toThrow(UNREACHABLE);
    expect(UNREACHABLE).toBe('The magician could not be reached.');
  });

  it('treats a network failure or a malformed body as unreachable', async () => {
    const down = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    await expect(startShow({ fetch: down, apiUrl: 'http://api.test' })).rejects.toThrow(UNREACHABLE);
    await expect(startShow({ fetch: fakeFetch(201, { nope: 1 }), apiUrl: 'http://api.test' })).rejects.toThrow(
      UNREACHABLE,
    );
  });

  it('is unreachable when no API address is configured', async () => {
    const fetch = fakeFetch(201, body);
    await expect(startShow({ fetch, apiUrl: '' })).rejects.toThrow(UNREACHABLE);
    expect(fetch).not.toHaveBeenCalled();
  });
});
