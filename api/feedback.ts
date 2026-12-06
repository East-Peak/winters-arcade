import type { IncomingMessage, ServerResponse } from 'node:http';
import { LIMITS } from '../src/feedback/report.js';
import { handleFeedback, type Send } from './_lib/handle.js';
import { readBody } from './_lib/readBody.js';

const sendWithResend: Send = async ({ from, to, subject, text, replyTo, attachments }, key, idem) =>
  (
    await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': idem,
      },
      body: JSON.stringify({ from, to, subject, text, attachments, reply_to: replyTo }),
    })
  ).ok;

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const { origin, host } = req.headers;
  const read = req.method === 'POST' ? await readBody(req, LIMITS.bodyBytes) : { text: '' };
  const bodyText = 'text' in read ? read.text : null;
  const request = {
    method: req.method ?? 'GET',
    origin: origin ?? null,
    host: host ?? null,
    bodyText,
  };
  const { status, body } = await handleFeedback(request, process.env, sendWithResend);
  console.log(JSON.stringify({ id: body.id, status }));
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}
