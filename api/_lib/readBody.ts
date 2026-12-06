export type Body = { text: string } | { tooBig: true };

type Chunk = Buffer | string;

const bytesOf = (chunk: Chunk): Buffer => (typeof chunk === 'string' ? Buffer.from(chunk) : chunk);

/** A body the runtime's helpers already read, as text; null when they left it for us. */
function parsed(body: unknown): Buffer | null {
  if (body === undefined || body === null) return null;
  if (typeof body === 'string') return Buffer.from(body);
  if (Buffer.isBuffer(body)) return body;
  return Buffer.from(JSON.stringify(body) ?? '');
}

/**
 * The request body as text, within `limit` bytes. If the runtime's helpers already read it
 * (`req.body`), that is used; otherwise the stream is counted as it arrives, and reading stops
 * before the chunk that would cross the limit is kept. A stream that fails gives empty text.
 */
export async function readBody(
  req: AsyncIterable<Chunk> & { body?: unknown },
  limit: number,
): Promise<Body> {
  const already = parsed(req.body);
  if (already)
    return already.length > limit ? { tooBig: true } : { text: already.toString('utf8') };
  const kept: Buffer[] = [];
  let size = 0;
  try {
    for await (const chunk of req) {
      const bytes = bytesOf(chunk);
      if (size + bytes.length > limit) return { tooBig: true };
      size += bytes.length;
      kept.push(bytes);
    }
  } catch {
    return { text: '' };
  }
  return { text: Buffer.concat(kept).toString('utf8') };
}
