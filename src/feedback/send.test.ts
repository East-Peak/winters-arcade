import { describe, expect, it, vi } from 'vitest';
import type { Report } from './report';
import { sendReport } from './send';

const REPORT: Report = {
  id: 'abcd2345',
  message: 'Hello',
  snapshot: {
    v: 1,
    build: 'b',
    screen: 'pause',
    input: 'keys',
    browser: 'Chrome 130',
    os: 'macOS',
    viewport: [800, 600],
    dpr: 1,
  },
  errors: [],
  openMs: 9000,
  website: '',
};

const reply = (status: number, body: unknown = { ok: status === 200 }): Response =>
  new Response(JSON.stringify(body), { status });

function setup(...answers: (Response | Error)[]) {
  const queue = [...answers];
  const fetchFn = vi.fn(async () => {
    const next = queue.shift();
    if (!next) throw new Error('no more answers');
    if (next instanceof Error) throw next;
    return next;
  });
  const waits: number[] = [];
  const waitMs = async (ms: number): Promise<void> => void waits.push(ms);
  return { fetchFn: fetchFn as unknown as typeof fetch, calls: fetchFn, waits, waitMs };
}

describe('sendReport', () => {
  it('posts the report as JSON to /api/feedback', async () => {
    const t = setup(reply(200));
    await sendReport(REPORT, t.fetchFn, t.waitMs);
    const [url, init] = t.calls.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/feedback');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>)['Content-Type']).toBe('application/json');
    expect(JSON.parse(init.body as string)).toEqual(REPORT);
  });

  it('is ok on 200', async () => {
    const t = setup(reply(200));
    expect(await sendReport(REPORT, t.fetchFn, t.waitMs)).toEqual({ ok: true });
  });

  it('is off on 503 and does not retry', async () => {
    const t = setup(reply(503, { ok: false, error: 'off' }));
    expect(await sendReport(REPORT, t.fetchFn, t.waitMs)).toEqual({ ok: false, reason: 'off' });
    expect(t.calls).toHaveBeenCalledTimes(1);
  });

  it.each([400, 403, 413])('is rejected on %i and does not retry', async (status) => {
    const t = setup(reply(status, { ok: false }));
    expect(await sendReport(REPORT, t.fetchFn, t.waitMs)).toEqual({
      ok: false,
      reason: 'rejected',
    });
    expect(t.calls).toHaveBeenCalledTimes(1);
    expect(t.waits).toEqual([]);
  });

  it('retries once after 1,500 ms on a thrown fetch, then gives network', async () => {
    const t = setup(new TypeError('offline'), new TypeError('offline'));
    expect(await sendReport(REPORT, t.fetchFn, t.waitMs)).toEqual({
      ok: false,
      reason: 'network',
    });
    expect(t.calls).toHaveBeenCalledTimes(2);
    expect(t.waits).toEqual([1500]);
  });

  it('retries once on a 502', async () => {
    const t = setup(reply(502, { ok: false }), reply(502, { ok: false }));
    expect(await sendReport(REPORT, t.fetchFn, t.waitMs)).toEqual({
      ok: false,
      reason: 'network',
    });
    expect(t.calls).toHaveBeenCalledTimes(2);
  });

  it('is ok when the second attempt works, sending the same report both times', async () => {
    const t = setup(reply(502, { ok: false }), reply(200));
    expect(await sendReport(REPORT, t.fetchFn, t.waitMs)).toEqual({ ok: true });
    const bodies = t.calls.mock.calls.map((c) => (c as unknown as [string, RequestInit])[1].body);
    expect(bodies[0]).toBe(bodies[1]);
    expect(JSON.parse(bodies[1] as string).id).toBe('abcd2345');
  });

  it('never makes more than two attempts', async () => {
    const t = setup(reply(502), reply(502), reply(200));
    await sendReport(REPORT, t.fetchFn, t.waitMs);
    expect(t.calls).toHaveBeenCalledTimes(2);
  });

  it('treats a 200 that is not the server answer as a failure to retry', async () => {
    const t = setup(new Response('<html></html>', { status: 200 }), reply(200));
    expect(await sendReport(REPORT, t.fetchFn, t.waitMs)).toEqual({ ok: true });
    expect(t.calls).toHaveBeenCalledTimes(2);
  });
});
