import { describe, expect, it } from 'vitest';
import { readBody } from './readBody.js';

async function* chunks(...parts: (Buffer | string)[]): AsyncGenerator<Buffer | string> {
  for (const part of parts) yield part;
}

const stream = (...parts: (Buffer | string)[]) => chunks(...parts);

describe('readBody', () => {
  it('uses a string body the helpers already parsed', async () => {
    expect(await readBody({ ...stream('unused'), body: '{"a":1}' }, 100)).toEqual({
      text: '{"a":1}',
    });
  });

  it('decodes a Buffer body', async () => {
    expect(await readBody(Object.assign(stream(), { body: Buffer.from('héllo') }), 100)).toEqual({
      text: 'héllo',
    });
  });

  it('re-serializes an object body', async () => {
    expect(await readBody(Object.assign(stream(), { body: { a: 1 } }), 100)).toEqual({
      text: '{"a":1}',
    });
  });

  it('says too big for a present body over the limit, counting bytes', async () => {
    expect(await readBody(Object.assign(stream(), { body: 'x'.repeat(11) }), 10)).toEqual({
      tooBig: true,
    });
    expect(await readBody(Object.assign(stream(), { body: 'é'.repeat(6) }), 10)).toEqual({
      tooBig: true,
    });
    expect(await readBody(Object.assign(stream(), { body: Buffer.alloc(11) }), 10)).toEqual({
      tooBig: true,
    });
    expect(await readBody(Object.assign(stream(), { body: 'x'.repeat(10) }), 10)).toEqual({
      text: 'x'.repeat(10),
    });
  });

  it('reads a stream of Buffers and strings', async () => {
    expect(await readBody(stream(Buffer.from('ab'), 'cd', Buffer.from('é')), 100)).toEqual({
      text: 'abcdé',
    });
  });

  it('joins a multi-byte character split across chunks', async () => {
    const bytes = Buffer.from('é');
    expect(await readBody(stream(bytes.subarray(0, 1), bytes.subarray(1)), 100)).toEqual({
      text: 'é',
    });
  });

  it('accepts a stream exactly at the limit', async () => {
    expect(await readBody(stream('12345', '67890'), 10)).toEqual({ text: '1234567890' });
  });

  it('stops before keeping the chunk that crosses the limit', async () => {
    let pulled = 0;
    async function* source(): AsyncGenerator<Buffer> {
      for (let i = 0; i < 100; i++) {
        pulled += 1;
        yield Buffer.alloc(4);
      }
    }
    expect(await readBody(source(), 10)).toEqual({ tooBig: true });
    expect(pulled).toBe(3);
  });

  it('returns empty text when the stream errors', async () => {
    async function* broken(): AsyncGenerator<Buffer> {
      yield Buffer.from('ab');
      throw new Error('socket hang up');
    }
    expect(await readBody(broken(), 100)).toEqual({ text: '' });
  });

  it('reads the stream when body is undefined or null', async () => {
    expect(await readBody(Object.assign(stream('ok'), { body: undefined }), 100)).toEqual({
      text: 'ok',
    });
  });
});
