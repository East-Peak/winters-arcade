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

  it('strips queries and fragments from relative URLs and paths too', () => {
    const log = createErrorLog();
    log.record(new Error('at /assets/app.js?v=3&token=abc line 4'));
    log.record(new Error('at assets/app.js?token=abc#frag'));
    log.record(new Error('at /play/#/race/12'));
    log.record(new Error('Error #5 happened. Really?'));
    expect(log.list()).toEqual([
      'Error: at /assets/app.js line 4',
      'Error: at assets/app.js',
      'Error: at /play/',
      'Error: Error #5 happened. Really?',
    ]);
  });

  it('records a string as it is', () => {
    const log = createErrorLog();
    log.record('plain words');
    expect(log.list()).toEqual(['plain words']);
  });

  it('records an error-like object by its name and message only', () => {
    const log = createErrorLog();
    log.record({ name: 'FetchError', message: 'no route', userAgent: 'Mozilla/5.0 secret', x: 1 });
    log.record({ message: 'just words' });
    expect(log.list()).toEqual(['FetchError: no route', 'Error: just words']);
    expect(log.list().join()).not.toContain('Mozilla');
  });

  it('never stringifies other values: it says only what kind they were', () => {
    const log = createErrorLog();
    log.record({ code: 7, userAgent: 'Mozilla/5.0 secret' });
    log.record(undefined);
    log.record(null);
    log.record(42);
    log.record(Symbol('s'));
    expect(log.list()).toEqual([
      'non-error value (object)',
      'non-error value (undefined)',
      'non-error value (object)',
      'non-error value (number)',
      'non-error value (symbol)',
    ]);
  });

  it('survives an object whose properties throw', () => {
    const log = createErrorLog();
    const hostile = {
      get message(): string {
        throw new Error('no');
      },
    };
    expect(() => log.record(hostile)).not.toThrow();
    expect(log.list()).toHaveLength(1);
  });

  it('cleans a plain string too', () => {
    const log = createErrorLog();
    log.record('mail me at someone@example.com via https://example.com/a?x=1');
    expect(log.list()).toEqual(['mail me at [email] via https://example.com/a']);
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
