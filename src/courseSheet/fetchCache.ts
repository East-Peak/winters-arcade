/**
 * The only door to the network for the course sheet. One request at a time, a pause between
 * requests to the same service, retries with growing backoff, mirrors tried in order, and each
 * successful answer stored as reduced text so a rebuild can run from the cache alone (`offline`).
 * Nothing but the request itself leaves the machine, and the User-Agent carries no names.
 */
import { createHash } from 'node:crypto';

export interface FetchResponse {
  readonly ok: boolean;
  readonly status: number;
  bytes(): Promise<Uint8Array>;
}
export type FetchLike = (
  url: string,
  init: {
    headers: Record<string, string>;
    body?: string | undefined;
    service: string;
    /** The adapter must enforce this timeout through the response body read. */
    timeoutMs: number;
  },
) => Promise<FetchResponse>;

export interface FetcherDeps {
  readonly fetchImpl: FetchLike;
  readonly cache: {
    read(key: string): string | undefined;
    write(key: string, text: string): void;
  };
  sleep(ms: number): Promise<void>;
  now(): number;
  readonly offline: boolean;
  readonly userAgent: string;
  /** Minimum gap in milliseconds between live requests, per service. */
  readonly pauseMs: Readonly<Record<string, number>>;
  /** Total attempts for map queries; attempts per mirror for other services. */
  readonly retries: number;
  /** Stop all live requests for this course after this many failures from one service. */
  readonly maxFailuresPerService?: number;
  readonly backoffMs: number;
}

export interface RequestSpec {
  readonly service: string;
  readonly url: string;
  /** Tried in order, each with the same body; defaults to `url` alone. */
  readonly mirrors?: readonly string[];
  readonly body?: string;
  /** What the cache key is built from, when the URL is not the identity (mirrored services). */
  readonly identity?: string;
  /** Turns the raw answer into the smaller text that is stored; throwing marks a bad answer. */
  readonly reduce: (raw: Uint8Array) => string;
}

export function cacheKey(service: string, identity: string, body: string): string {
  const h = createHash('sha1').update(`${identity}\n${body}`).digest('hex').slice(0, 16);
  return `${service}-${h}.json`;
}

export interface Fetcher {
  request(spec: RequestSpec): Promise<string>;
}

export function createFetcher(deps: FetcherDeps): Fetcher {
  const lastAt = new Map<string, number>();
  const failures = new Map<string, number>();
  let stopped: string | undefined;

  async function pause(service: string): Promise<void> {
    const last = lastAt.get(service);
    const gap = deps.pauseMs[service] ?? 0;
    if (last !== undefined) {
      const wait = gap - (deps.now() - last);
      if (wait > 0) await deps.sleep(wait);
    }
  }

  let queue = Promise.resolve();

  async function request(spec: RequestSpec): Promise<string> {
    const key = cacheKey(spec.service, spec.identity ?? spec.url, spec.body ?? '');
    const hit = deps.cache.read(key);
    if (hit !== undefined) return hit;
    if (stopped) throw new Error(stopped);
    if (deps.offline) throw new Error(`${spec.service}: offline and not cached (${spec.url})`);
    const mirrors = spec.mirrors ?? [spec.url];
    let last = 'no attempt made';
    const mapQuery = spec.service === 'overpass';
    const deadline = mapQuery ? deps.now() + 120_000 : Infinity;
    const attempts = mapQuery ? deps.retries : deps.retries * mirrors.length;
    for (let attempt = 0; attempt < attempts; attempt++) {
      const url =
        mirrors[mapQuery ? attempt % mirrors.length : Math.floor(attempt / deps.retries)]!;
      if (attempt > 0) {
        const delay = deps.backoffMs * 2 ** ((attempt - 1) % deps.retries);
        if (deps.now() + delay >= deadline) break;
        await deps.sleep(delay);
      }
      await pause(spec.service);
      if (deps.now() >= deadline) break;
      lastAt.set(spec.service, deps.now());
      try {
        const res = await deps.fetchImpl(url, {
          headers: { 'User-Agent': deps.userAgent },
          body: spec.body,
          service: spec.service,
          timeoutMs: mapQuery ? Math.min(30_000, deadline - deps.now()) : 200_000,
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const text = spec.reduce(await res.bytes());
        deps.cache.write(key, text);
        return text;
      } catch (e) {
        last = e instanceof Error ? e.message : String(e);
        const count = (failures.get(spec.service) ?? 0) + 1;
        failures.set(spec.service, count);
        if (count >= (deps.maxFailuresPerService ?? Infinity)) {
          stopped = `Course fetching stopped: ${spec.service} failed ${count} times (last: ${last})`;
          throw new Error(stopped, { cause: e });
        }
      }
    }
    throw new Error(`${spec.service}: all attempts failed for ${spec.url} (last: ${last})`);
  }
  return {
    request(spec) {
      const result = queue.then(() => request(spec));
      queue = result.then(
        () => {},
        () => {},
      );
      return result;
    },
  };
}
