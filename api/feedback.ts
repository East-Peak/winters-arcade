import type { IncomingMessage, ServerResponse } from 'node:http';
import { LIMITS } from '../src/feedback/report.js';
import { handleFeedback, type Send } from './_lib/handle.js';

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

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(chunk as Buffer);
    if (chunks.reduce((n, c) => n + c.length, 0) > LIMITS.bodyBytes) break;
  }
  return Buffer.concat(chunks).toString('utf8');
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const { origin, host } = req.headers;
  const bodyText = req.method === 'POST' ? await readBody(req) : '';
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
