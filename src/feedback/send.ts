import type { Report } from './report';

export type SendResult = { ok: true } | { ok: false; reason: 'off' | 'rejected' | 'network' };

/** Statuses the server gives for a report it will never take: no point sending it again. */
const REFUSED = new Set([400, 403, 413]);
const RETRY_AFTER_MS = 1500;

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

type Attempt = SendResult | 'again';

async function attempt(report: Report, fetchFn: typeof fetch): Promise<Attempt> {
  try {
    const reply = await fetchFn('/api/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(report),
    });
    if (reply.status === 503) return { ok: false, reason: 'off' };
    if (REFUSED.has(reply.status)) return { ok: false, reason: 'rejected' };
    if (!reply.ok) return 'again';
    // Only the function's own "ok" counts: a page that answers 200 for anything is not it.
    const answer = (await reply.json()) as { ok?: unknown };
    return answer.ok === true ? { ok: true } : 'again';
  } catch {
    return 'again';
  }
}

/**
 * Posts one report. A dropped connection or a server error gets exactly one more try, with
 * the same report (and so the same id: the server will not send it twice).
 */
export async function sendReport(
  report: Report,
  fetchFn: typeof fetch = fetch,
  waitMs: (ms: number) => Promise<void> = sleep,
): Promise<SendResult> {
  const first = await attempt(report, fetchFn);
  if (first !== 'again') return first;
  await waitMs(RETRY_AFTER_MS);
  const second = await attempt(report, fetchFn);
  return second === 'again' ? { ok: false, reason: 'network' } : second;
}
