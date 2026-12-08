import { describe, expect, it } from 'vitest';
import { readCapped } from './readCapped';

const chunks = (...parts: number[]): { it: AsyncIterable<Uint8Array>; taken: () => number } => {
  let taken = 0;
  return {
    it: (async function* () {
      for (const n of parts) {
        taken++;
        yield new Uint8Array(n).fill(7);
      }
    })(),
    taken: () => taken,
  };
};

describe('reading a response with a size cap', () => {
  it('joins the chunks when they fit', async () => {
    const c = chunks(3, 4);
    const out = await readCapped(c.it, 10, '7');
    expect(out).toHaveLength(7);
  });
  it('refuses a larger Content-Length without reading anything', async () => {
    const c = chunks(3);
    await expect(readCapped(c.it, 10, '11')).rejects.toThrow(/larger than/);
    expect(c.taken()).toBe(0);
  });
  it('stops reading once the bytes passed the cap, whatever the header said', async () => {
    const c = chunks(6, 6, 6, 6);
    await expect(readCapped(c.it, 10, null)).rejects.toThrow(/larger than/);
    expect(c.taken()).toBe(2);
  });
  it('ignores a header that is not a number, and reads under the cap anyway', async () => {
    const c = chunks(2);
    expect(await readCapped(c.it, 10, 'lots')).toHaveLength(2);
  });
  it('refuses a missing body', async () => {
    await expect(readCapped(null, 10, null)).rejects.toThrow(/no body/);
  });
});
