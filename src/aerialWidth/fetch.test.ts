import { expect, it, vi } from 'vitest';
import { cachedRequest, serviceUrl } from './fetch';
it('caches every response, retries with backoff, and never redirects or identifies a person', async () => {
  const cache = new Map<string, Uint8Array>();
  let now = 0;
  const sleep = vi.fn(async (ms: number) => {
    now += ms;
  });
  const network = vi
    .fn()
    .mockResolvedValueOnce(new Response('busy', { status: 503 }))
    .mockResolvedValue(new Response('image'));
  const io = {
    read: (key: string) => cache.get(key),
    write: (key: string, b: Uint8Array) => {
      cache.set(key, b);
    },
    now: () => now,
    sleep,
    network,
  };
  const get = cachedRequest(io);
  expect(new TextDecoder().decode(await get(serviceUrl + '?f=json'))).toBe('image');
  await get(serviceUrl + '?f=json');
  expect(network).toHaveBeenCalledTimes(2);
  expect(network.mock.calls[0]![1]).toMatchObject({
    redirect: 'error',
    headers: { 'User-Agent': 'course-tools/1.0' },
  });
  expect(now).toBeGreaterThanOrEqual(2000);
  expect([...cache.values()].some((b) => new TextDecoder().decode(b) === 'busy')).toBe(true);
  await expect(get('https://example.com/image')).rejects.toThrow('host');
});
it('retries HTTP 429 after backoff', async () => {
  let now = 0;
  const network = vi
    .fn()
    .mockResolvedValueOnce(new Response('limited', { status: 429 }))
    .mockResolvedValue(new Response('ok'));
  const get = cachedRequest({
    read: () => undefined,
    write: () => {},
    now: () => now,
    sleep: async (ms) => {
      now += ms;
    },
    network,
  });
  expect(new TextDecoder().decode(await get(serviceUrl + '?f=json'))).toBe('ok');
  expect(network).toHaveBeenCalledTimes(2);
  expect(now).toBeGreaterThanOrEqual(2000);
});
