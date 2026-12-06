import { describe, expect, it } from 'vitest';
import { LIMITS } from './report';
import { createErrorLog } from './errorLog';

describe('createErrorLog', () => {
  it('keeps the last 5', () => {
    const log = createErrorLog();
    for (let i = 0; i < 8; i++) log.record(new Error(`boom ${i}`));
    expect(log.list()).toEqual([
      'Error: boom 3',
      'Error: boom 4',
      'Error: boom 5',
      'Error: boom 6',
      'Error: boom 7',
    ]);
  });

  it('writes name: message, cut to 300 characters', () => {
    const log = createErrorLog();
    log.record(new TypeError('x'.repeat(1000)));
    const [entry] = log.list();
    expect(entry?.startsWith('TypeError: xxx')).toBe(true);
    expect(entry).toHaveLength(LIMITS.errorChars);
  });

  it('strips the query string and hash from URLs', () => {
    const log = createErrorLog();
    log.record(new Error('failed https://example.com/game/app.js?token=abc#frag and more'));
    expect(log.list()[0]).toBe('Error: failed https://example.com/game/app.js and more');
  });

  it('replaces anything that looks like an email address', () => {
    const log = createErrorLog();
    log.record(new Error('bad input from player@example.com today'));
    const [entry] = log.list();
    expect(entry).toBe('Error: bad input from [email] today');
    expect(entry).not.toContain('example.com');
  });

  it('records values that are not errors without throwing', () => {
    const log = createErrorLog();
    expect(() => {
      log.record('plain words');
      log.record({ code: 7 });
      log.record(undefined);
      log.record(null);
      log.record(Symbol('s'));
    }).not.toThrow();
    expect(log.list()).toHaveLength(5);
    expect(log.list()[0]).toBe('plain words');
  });

  it('survives an object that cannot be turned into text', () => {
    const log = createErrorLog();
    const hostile = {
      toString() {
        throw new Error('no');
      },
    };
    expect(() => log.record(hostile)).not.toThrow();
    expect(log.list()).toHaveLength(1);
  });

  it('records error and unhandledrejection events once attached', () => {
    const handlers = new Map<string, (event: unknown) => void>();
    const target = {
      addEventListener: (type: string, fn: (event: unknown) => void) => handlers.set(type, fn),
    } as unknown as Pick<Window, 'addEventListener'>;
    const log = createErrorLog();
    log.attach(target);
    handlers.get('error')?.({ error: new RangeError('out of range'), message: 'ignored' });
    handlers.get('unhandledrejection')?.({ reason: new Error('lost promise') });
    handlers.get('error')?.({ message: 'Script error.' });
    expect(log.list()).toEqual([
      'RangeError: out of range',
      'Error: lost promise',
      'Script error.',
    ]);
  });

  it('returns a copy from list', () => {
    const log = createErrorLog();
    log.record(new Error('a'));
    log.list().push('tamper');
    expect(log.list()).toEqual(['Error: a']);
  });
});
