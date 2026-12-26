import { describe, expect, it } from 'vitest';
import { ApiReporter } from '../src/api-client';

const event = { type: 'fail' } as const;

describe('ApiReporter', () => {
  it('posts the event with the secret header', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fake = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(null, { status: 204 });
    }) as unknown as typeof fetch;
    const logs: string[] = [];
    await new ApiReporter('http://api', 'abc', 'sekret', (m) => logs.push(m), fake).report(event);
    expect(calls[0]?.url).toBe('http://api/internal/shows/abc/events');
    expect(calls[0]?.init.method).toBe('POST');
    expect((calls[0]?.init.headers as Record<string, string>)['x-agent-secret']).toBe('sekret');
    expect(calls[0]?.init.body).toBe(JSON.stringify(event));
    expect(logs).toEqual([]);
  });

  it('logs a non 2xx response', async () => {
    const fake = (async () => new Response(null, { status: 401 })) as unknown as typeof fetch;
    const logs: string[] = [];
    await new ApiReporter('http://api', 'abc', 's', (m) => logs.push(m), fake).report(event);
    expect(logs[0]).toContain('401');
  });

  it('logs a thrown fetch and resolves', async () => {
    const fake = (async () => {
      throw new Error('offline');
    }) as unknown as typeof fetch;
    const logs: string[] = [];
    await expect(
      new ApiReporter('http://api', 'abc', 's', (m) => logs.push(m), fake).report(event),
    ).resolves.toBeUndefined();
    expect(logs).toHaveLength(1);
  });
});
