import { LIMITS, validateReport } from '../../src/feedback/report.js';
import { composeEmail, type Email } from './compose.js';

export interface Env {
  RESEND_API_KEY?: string;
  FEEDBACK_TO?: string;
  FEEDBACK_FROM?: string;
  FEEDBACK_OFF?: string;
}

export type Send = (
  email: Email & { from: string; to: string },
  key: string,
  idempotencyKey: string,
) => Promise<boolean>;

interface Reply {
  status: number;
  body: { ok: boolean; id?: string; error?: string };
}

const fail = (status: number, error: string): Reply => ({ status, body: { ok: false, error } });

const switchedOff = (value: string | undefined): boolean =>
  value !== undefined && !['', '0', 'false'].includes(value.trim().toLowerCase());

function sameHost(origin: string, host: string | null): boolean {
  try {
    return host !== null && new URL(origin).host === host;
  } catch {
    return false;
  }
}

/**
 * Every decision the feedback endpoint makes, with the sending injected: the Vercel function
 * only reads the request and writes the reply. Answers never carry the recipient or the key.
 */
export async function handleFeedback(
  req: { method: string; origin: string | null; host: string | null; bodyText: string | null },
  env: Env,
  send: Send,
): Promise<Reply> {
  if (req.method !== 'POST') return fail(405, 'method');
  const { RESEND_API_KEY: key, FEEDBACK_TO: to, FEEDBACK_FROM: from } = env;
  if (switchedOff(env.FEEDBACK_OFF) || !key || !to || !from) return fail(503, 'off');
  if (req.origin !== null && !sameHost(req.origin, req.host)) return fail(403, 'origin');
  // A null body is one the reader refused to keep: it was over the cap.
  if (req.bodyText === null || Buffer.byteLength(req.bodyText) > LIMITS.bodyBytes) {
    return fail(413, 'size');
  }
  let raw: unknown;
  try {
    raw = JSON.parse(req.bodyText);
  } catch {
    return fail(400, 'json');
  }
  const verdict = validateReport(raw);
  if (verdict.ok === 'drop') return { status: 200, body: { ok: true } };
  if (verdict.ok === false) return fail(400, verdict.reason);
  const { report } = verdict;
  try {
    const sent = await send({ ...composeEmail(report), from, to }, key, `feedback-${report.id}`);
    return sent ? { status: 200, body: { ok: true, id: report.id } } : fail(502, 'send');
  } catch {
    return fail(502, 'send');
  }
}
