import { describe, expect, it, vi } from 'vitest';
import { LIMITS } from '../../src/feedback/report.js';
import { handleFeedback, type Env, type Send } from './handle.js';

const ENV: Env = {
  RESEND_API_KEY: 'key-for-tests-only',
  FEEDBACK_TO: 'owner@example.com',
  FEEDBACK_FROM: 'feedback@example.org',
};

function body(extra: Record<string, unknown> = {}): string {
  return JSON.stringify({
    id: 'abcd2345',
    message: 'Great game.',
    snapshot: {
      v: 1,
      build: 'b1',
      screen: 'results',
      input: 'keys',
      browser: 'Chrome 130',
      os: 'macOS',
      viewport: [800, 600],
      dpr: 1,
    },
    errors: [],
    openMs: 9000,
    website: '',
    ...extra,
  });
}

const request = (extra: Partial<Parameters<typeof handleFeedback>[0]> = {}) => ({
  method: 'POST',
  origin: 'https://play.example.org',
  host: 'play.example.org',
  bodyText: body(),
  ...extra,
});

const okSend = (): Send & ReturnType<typeof vi.fn> => vi.fn(async () => true) as never;

describe('handleFeedback', () => {
  it('answers anything but POST with 405', async () => {
    const send = okSend();
    const reply = await handleFeedback(request({ method: 'GET' }), ENV, send);
    expect(reply.status).toBe(405);
    expect(send).not.toHaveBeenCalled();
  });

  it('refuses with 503 off when the off switch is set', async () => {
    const send = okSend();
    const reply = await handleFeedback(request(), { ...ENV, FEEDBACK_OFF: '1' }, send);
    expect(reply).toEqual({ status: 503, body: { ok: false, error: 'off' } });
    expect(send).not.toHaveBeenCalled();
  });

  it.each(['RESEND_API_KEY', 'FEEDBACK_TO', 'FEEDBACK_FROM'] as const)(
    'refuses with 503 off when %s is missing',
    async (name) => {
      const send = okSend();
      const env: Env = { ...ENV };
      delete env[name];
      const reply = await handleFeedback(request(), env, send);
      expect(reply).toEqual({ status: 503, body: { ok: false, error: 'off' } });
      expect(send).not.toHaveBeenCalled();
    },
  );

  it('answers a body over the cap with 413', async () => {
    const send = okSend();
    const reply = await handleFeedback(
      request({ bodyText: 'x'.repeat(LIMITS.bodyBytes + 1) }),
      ENV,
      send,
    );
    expect(reply.status).toBe(413);
    expect(send).not.toHaveBeenCalled();
  });

  it('answers a body the reader said was too big (null) with 413, without parsing', async () => {
    const send = okSend();
    const reply = await handleFeedback(request({ bodyText: null }), ENV, send);
    expect(reply.status).toBe(413);
    expect(send).not.toHaveBeenCalled();
  });

  it('counts bytes, not characters, against the cap', async () => {
    const reply = await handleFeedback(
      request({ bodyText: 'é'.repeat(LIMITS.bodyBytes / 2 + 1) }),
      ENV,
      okSend(),
    );
    expect(reply.status).toBe(413);
  });

  it('answers invalid JSON with 400', async () => {
    const reply = await handleFeedback(request({ bodyText: '{nope' }), ENV, okSend());
    expect(reply.status).toBe(400);
  });

  it('answers an invalid report with 400 and the reason', async () => {
    const send = okSend();
    const reply = await handleFeedback(request({ bodyText: body({ message: '  ' }) }), ENV, send);
    expect(reply).toEqual({ status: 400, body: { ok: false, error: 'message' } });
    expect(send).not.toHaveBeenCalled();
  });

  it('answers a different origin with 403', async () => {
    const send = okSend();
    const reply = await handleFeedback(
      request({ origin: 'https://elsewhere.example.net' }),
      ENV,
      send,
    );
    expect(reply.status).toBe(403);
    expect(send).not.toHaveBeenCalled();
  });

  it('answers an origin that is not an address with 403', async () => {
    const reply = await handleFeedback(request({ origin: 'null' }), ENV, okSend());
    expect(reply.status).toBe(403);
  });

  it('answers success and sends nothing for a trap or a fast report', async () => {
    const send = okSend();
    for (const extra of [{ website: 'x' }, { openMs: 100 }]) {
      const reply = await handleFeedback(request({ bodyText: body(extra) }), ENV, send);
      expect(reply).toEqual({ status: 200, body: { ok: true } });
    }
    expect(send).not.toHaveBeenCalled();
  });

  it('sends a good report once, with the fixed addresses and an idempotency key', async () => {
    const send = okSend();
    const reply = await handleFeedback(request(), ENV, send);
    expect(reply).toEqual({ status: 200, body: { ok: true, id: 'abcd2345' } });
    expect(send).toHaveBeenCalledTimes(1);
    const [email, key, idem] = send.mock.calls[0] as Parameters<Send>;
    expect(email.from).toBe('feedback@example.org');
    expect(email.to).toBe('owner@example.com');
    expect(email.subject).toContain('abcd2345');
    expect(key).toBe('key-for-tests-only');
    expect(idem).toBe('feedback-abcd2345');
  });

  it('answers 502 send when the send fails or throws', async () => {
    const failing: Send = async () => false;
    const throwing: Send = async () => {
      throw new Error('network down');
    };
    for (const send of [failing, throwing]) {
      const reply = await handleFeedback(request(), ENV, send);
      expect(reply).toEqual({ status: 502, body: { ok: false, error: 'send' } });
    }
  });

  it('never puts the recipient or the key in a response', async () => {
    const replies = [
      await handleFeedback(request(), ENV, okSend()),
      await handleFeedback(request(), ENV, async () => false),
      await handleFeedback(request(), ENV, async () => {
        throw new Error(`failed for ${ENV.FEEDBACK_TO} with ${ENV.RESEND_API_KEY}`);
      }),
      await handleFeedback(request(), { ...ENV, FEEDBACK_OFF: '1' }, okSend()),
      await handleFeedback(request({ method: 'PUT' }), ENV, okSend()),
    ];
    for (const reply of replies) {
      const text = JSON.stringify(reply);
      expect(text).not.toContain('owner@example.com');
      expect(text).not.toContain('key-for-tests-only');
    }
  });
});
