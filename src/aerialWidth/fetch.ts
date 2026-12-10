import { createHash } from 'node:crypto';
export const serviceUrl =
  'https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer';
export const hash = (b: string | Uint8Array) => createHash('sha256').update(b).digest('hex');
interface IO {
  read(key: string): Uint8Array | undefined;
  write(key: string, bytes: Uint8Array): void;
  network: typeof fetch;
  now(): number;
  sleep(ms: number): Promise<void>;
}
/** One serial client for the entire batch. Never follows redirects; caches errors too. */
export function cachedRequest(io: IO) {
  let last = -Infinity;
  return async (url: string): Promise<Uint8Array> => {
    const u = new URL(url);
    if (
      u.origin !== new URL(serviceUrl).origin ||
      !u.pathname.startsWith(new URL(serviceUrl).pathname) ||
      u.username ||
      u.password
    )
      throw new Error('forbidden imagery host/path');
    const key = hash(url),
      cached = io.read(key + '.body');
    if (cached) return cached;
    for (let attempt = 0; attempt < 4; attempt++) {
      await io.sleep(Math.max(0, 1000 - (io.now() - last), attempt ? 1000 * 2 ** attempt : 0));
      last = io.now();
      const stamp = `${key}.${last}.${attempt}`;
      try {
        const response = await io.network(url, {
          headers: { 'User-Agent': 'course-tools/1.0' },
          redirect: 'error',
          signal: AbortSignal.timeout(90000),
        });
        const bytes = new Uint8Array(await response.arrayBuffer());
        io.write(stamp + '.body', bytes);
        io.write(
          stamp + '.receipt.json',
          new TextEncoder().encode(
            JSON.stringify({
              url,
              status: response.status,
              bytes: bytes.length,
              sha256: hash(bytes),
              retrieved: new Date(last).toISOString(),
            }),
          ),
        );
        if (response.ok) {
          io.write(key + '.body', bytes);
          return bytes;
        }
        if (response.status < 500 && response.status !== 429)
          throw new Error(`HTTP ${response.status}`);
      } catch (e) {
        io.write(
          stamp + '.error.json',
          new TextEncoder().encode(
            JSON.stringify({ url, error: String(e), retrieved: new Date(last).toISOString() }),
          ),
        );
        if (attempt === 3 || String(e).includes('HTTP 4')) throw e;
      }
    }
    throw new Error('imagery request exhausted retries');
  };
}
