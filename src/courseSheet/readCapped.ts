/** Reads a response body, refusing one larger than `cap` bytes: by header up front, and by count while reading. */
export async function readCapped(
  body: AsyncIterable<Uint8Array> | null,
  cap: number,
  contentLength: string | null,
): Promise<Uint8Array> {
  if (body === null) throw new Error('response has no body');
  const declared = contentLength === null ? NaN : Number(contentLength);
  if (declared > cap) throw new Error(`response is larger than the ${cap} byte cap (${declared})`);
  const parts: Uint8Array[] = [];
  let total = 0;
  for await (const part of body) {
    total += part.length;
    if (total > cap) throw new Error(`response is larger than the ${cap} byte cap`);
    parts.push(part);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
