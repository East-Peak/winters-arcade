export type Probe = (url: string, init: RequestInit) => Promise<Response>;

interface Reply {
  status: number;
  body: { status: string; key?: 'full' | 'sending-only' };
}

// Failure bodies must never contain the word the monitor looks for, so the failure word is "down".
const down: Reply = { status: 503, body: { status: 'down' } };

/**
 * Whether the mail service can be reached with the configured key, by one read-only call that
 * sends nothing (the domain list, one entry). Resend's documented answers
 * (https://resend.com/docs/api-reference/errors):
 *   - 200: a full-access key, accepted.
 *   - 401 `restricted_api_key` ("restricted to only send emails"): a sending-only key, which is
 *     what the site should use. Resend names the key's kind, so the key is real and active.
 *   - 400 `validation_error` ("API key is invalid"), 401 `missing_api_key`, 403
 *     `restricted_api_key` ("API key is not active"), 429, 5xx, a network failure: not healthy.
 *
 * What this proves: the key is set, the service answers, and the service recognizes the key as a
 * real, active one. What it does not prove: that the sending domain is still verified, that
 * FEEDBACK_TO and FEEDBACK_FROM are valid, that the account has sending quota left, or that a
 * message would be delivered. A sending-only key cannot be tested further without sending mail.
 *
 * Answers never carry the key, the recipient, or anything Resend said beyond its error name.
 */
export async function checkMail(env: { RESEND_API_KEY?: string }, probe: Probe): Promise<Reply> {
  const key = env.RESEND_API_KEY?.trim();
  if (!key) return down;
  try {
    const res = await probe('https://api.resend.com/domains?limit=1', {
      method: 'GET',
      headers: { Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(5000),
    });
    if (res.status === 200) return { status: 200, body: { status: 'healthy', key: 'full' } };
    if (res.status === 401) {
      const named = (await res.json()) as { name?: unknown };
      if (named.name === 'restricted_api_key') {
        return { status: 200, body: { status: 'healthy', key: 'sending-only' } };
      }
    }
  } catch {
    // Unreachable, timed out, or an unreadable answer: all the same to a monitor.
  }
  return down;
}
