import { describe, expect, it, vi } from 'vitest';
import { checkMail, type Probe } from './health.js';

const KEY = 'key-for-tests-only';
const reply = (status: number, json: unknown): Response =>
  new Response(JSON.stringify(json), { status });

const fakeFetch = (res: Response | Error) =>
  vi.fn(async () => {
    if (res instanceof Error) throw res;
    return res;
  }) as unknown as Probe & ReturnType<typeof vi.fn>;

describe('checkMail', () => {
  it('is 503 without calling out when the key is missing or blank', async () => {
    for (const env of [{}, { RESEND_API_KEY: '' }, { RESEND_API_KEY: '  ' }]) {
      const f = fakeFetch(reply(200, {}));
      const r = await checkMail(env, f);
      expect(r.status).toBe(503);
      expect(f).not.toHaveBeenCalled();
    }
  });

  it('is healthy when a full-access key can list domains, and only reads', async () => {
    const f = fakeFetch(reply(200, { object: 'list', data: [{ name: 'example.com' }] }));
    const r = await checkMail({ RESEND_API_KEY: KEY }, f);
    expect(r).toMatchObject({ status: 200, body: { status: 'healthy', key: 'full' } });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toMatch(/^https:\/\/api\.resend\.com\/domains/);
    expect(init.method ?? 'GET').toBe('GET');
    expect(init.body).toBeUndefined();
  });

  it('is healthy when a sending-only key is turned away by name: the key is real', async () => {
    const r = await checkMail(
      { RESEND_API_KEY: KEY },
      fakeFetch(
        reply(401, {
          statusCode: 401,
          name: 'restricted_api_key',
          message: 'This API key is restricted to only send emails.',
        }),
      ),
    );
    expect(r).toMatchObject({ status: 200, body: { status: 'healthy', key: 'sending-only' } });
  });

  it.each([
    ['rejected key', 400, { name: 'validation_error', message: 'API key is invalid' }],
    ['rejected key on a 401', 401, { name: 'validation_error', message: 'API key is invalid' }],
    ['inactive key', 403, { name: 'restricted_api_key', message: 'API key is not active' }],
    ['missing key', 401, { name: 'missing_api_key', message: 'Missing API Key' }],
    ['rate limit', 429, { name: 'rate_limit_exceeded' }],
    ['upstream error', 500, { name: 'internal_server_error' }],
  ])('is 503 for a %s', async (_label, status, json) => {
    const r = await checkMail({ RESEND_API_KEY: KEY }, fakeFetch(reply(status, json)));
    expect(r.status).toBe(503);
  });

  it('is 503 when the service cannot be reached, or answers with something unreadable', async () => {
    expect((await checkMail({ RESEND_API_KEY: KEY }, fakeFetch(new Error('down')))).status).toBe(
      503,
    );
    const junk = new Response('<html>', { status: 401 });
    expect((await checkMail({ RESEND_API_KEY: KEY }, fakeFetch(junk))).status).toBe(503);
  });

  it('never lets the word healthy, the key or any upstream text into a failure', async () => {
    const leak = 'UPSTREAM-SECRET-TEXT';
    const cases = [
      await checkMail({}, fakeFetch(reply(200, {}))),
      await checkMail(
        { RESEND_API_KEY: KEY },
        fakeFetch(reply(400, { name: 'validation_error', message: leak })),
      ),
      await checkMail({ RESEND_API_KEY: KEY }, fakeFetch(new Error(`${leak} ${KEY}`))),
    ];
    for (const r of cases) {
      const text = JSON.stringify(r.body);
      expect(text).not.toContain('healthy');
      expect(text).not.toContain(KEY);
      expect(text).not.toContain(leak);
    }
  });

  it('sends the key only to Resend, and never puts it in the success body', async () => {
    const f = fakeFetch(reply(200, { data: [] }));
    const r = await checkMail({ RESEND_API_KEY: KEY }, f);
    expect(JSON.stringify(r.body)).not.toContain(KEY);
    const init = (f.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect((init.headers as Record<string, string>).Authorization).toBe(`Bearer ${KEY}`);
  });
});
