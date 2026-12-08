import type { IncomingMessage, ServerResponse } from 'node:http';
import { checkMail } from './_lib/health.js';

// A 200 may be reused for five minutes (a stale one for one more); a 503 for one, and never stale.
const CACHE_OK = 'public, s-maxage=300, stale-while-revalidate=60';
const CACHE_DOWN = 'public, s-maxage=60';

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ status: 'down' }));
    return;
  }
  const { status, body } = await checkMail(process.env, fetch);
  console.log(JSON.stringify({ health: body.status, status }));
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Cache-Control': status === 200 ? CACHE_OK : CACHE_DOWN,
  });
  res.end(req.method === 'HEAD' ? undefined : JSON.stringify(body));
}
