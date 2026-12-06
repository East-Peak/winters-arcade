import { describe, expect, it } from 'vitest';
import { LIMITS, newReportId, validateReport } from './report';

const JPEG = 'data:image/jpeg;base64,';

function good(): Record<string, unknown> {
  return {
    id: 'abcd2345',
    message: '  The hill is too steep.  ',
    contact: '  player@example.com ',
    snapshot: {
      v: 1,
      build: 'abc123',
      screen: 'pause',
      course: 'slice',
      seed: 7,
      input: 'keys',
      browser: 'Chrome 130',
      os: 'macOS 14',
      viewport: [1280, 720],
      dpr: 2,
    },
    errors: [],
    openMs: 5000,
    website: '',
  };
}

function reasonOf(raw: unknown): unknown {
  const verdict = validateReport(raw);
  return verdict.ok === true ? 'valid' : verdict.reason;
}

describe('validateReport', () => {
  it('accepts a good report and trims the message and contact', () => {
    const verdict = validateReport(good());
    expect(verdict.ok).toBe(true);
    if (verdict.ok !== true) return;
    expect(verdict.report.message).toBe('The hill is too steep.');
    expect(verdict.report.contact).toBe('player@example.com');
    expect(verdict.report.snapshot.course).toBe('slice');
  });

  it('rejects an empty or blank message', () => {
    expect(reasonOf({ ...good(), message: '' })).toBe('message');
    expect(reasonOf({ ...good(), message: ' \n\t ' })).toBe('message');
    expect(reasonOf({ ...good(), message: 5 })).toBe('message');
  });

  it('accepts exactly the message cap and rejects one over', () => {
    expect(reasonOf({ ...good(), message: 'a'.repeat(LIMITS.message) })).toBe('valid');
    expect(reasonOf({ ...good(), message: 'a'.repeat(LIMITS.message + 1) })).toBe('message');
  });

  it('rejects a contact that is not exactly one address', () => {
    expect(reasonOf({ ...good(), contact: 'a@example.com, b@example.com' })).toBe('contact');
    expect(reasonOf({ ...good(), contact: 'a@example.com\nBcc: b@example.com' })).toBe('contact');
    expect(reasonOf({ ...good(), contact: 'not an address' })).toBe('contact');
    expect(reasonOf({ ...good(), contact: `${'a'.repeat(250)}@example.com` })).toBe('contact');
  });

  it('treats a blank contact as absent', () => {
    const verdict = validateReport({ ...good(), contact: '   ' });
    expect(verdict.ok).toBe(true);
    if (verdict.ok === true) expect('contact' in verdict.report).toBe(false);
  });

  it('accepts a small JPEG data URL and rejects other images', () => {
    const image = `${JPEG}${btoa('x'.repeat(1000))}`;
    const verdict = validateReport({ ...good(), image });
    expect(verdict.ok).toBe(true);
    if (verdict.ok === true) expect(verdict.report.image).toBe(image);
    expect(reasonOf({ ...good(), image: `data:image/png;base64,${btoa('x')}` })).toBe('image');
    expect(reasonOf({ ...good(), image: `${JPEG}not base64 !!` })).toBe('image');
    expect(reasonOf({ ...good(), image: 7 })).toBe('image');
  });

  it('rejects an image that decodes to more than the byte cap', () => {
    const atCap = `${JPEG}${btoa('x'.repeat(LIMITS.imageBytes))}`;
    const over = `${JPEG}${btoa('x'.repeat(LIMITS.imageBytes + 1))}`;
    expect(reasonOf({ ...good(), image: atCap })).toBe('valid');
    expect(reasonOf({ ...good(), image: over })).toBe('image');
  });

  it('drops unknown keys at the top and in the snapshot', () => {
    const raw = good();
    raw.extra = 'nope';
    (raw.snapshot as Record<string, unknown>).userAgent = 'Mozilla/5.0';
    const verdict = validateReport(raw);
    expect(verdict.ok).toBe(true);
    if (verdict.ok !== true) return;
    expect('extra' in verdict.report).toBe(false);
    expect('userAgent' in verdict.report.snapshot).toBe(false);
    expect(JSON.stringify(verdict.report)).not.toContain('Mozilla');
  });

  it('does not pass through a polluting key', () => {
    const raw = JSON.parse(
      '{"__proto__": {"polluted": true}, "id":"abcd2345","message":"hi","errors":[],"openMs":9000,"website":"","snapshot":{"v":1,"build":"b","screen":"title","input":"keys","browser":"x","os":"y","viewport":[1,2],"dpr":1}}',
    ) as unknown;
    const verdict = validateReport(raw);
    expect(verdict.ok).toBe(true);
    if (verdict.ok === true) expect(Object.keys(verdict.report)).not.toContain('polluted');
  });

  it('rejects a wrong snapshot version or a non-object snapshot', () => {
    expect(reasonOf({ ...good(), snapshot: { ...(good().snapshot as object), v: 2 } })).toBe(
      'shape',
    );
    expect(reasonOf({ ...good(), snapshot: 'x' })).toBe('shape');
    expect(reasonOf({ ...good(), snapshot: null })).toBe('shape');
    expect(reasonOf('nope')).toBe('shape');
    expect(reasonOf(null)).toBe('shape');
    expect(reasonOf({ ...good(), snapshot: { ...(good().snapshot as object), screen: 'x' } })).toBe(
      'shape',
    );
  });

  it('cuts errors to 5 entries of 300 characters', () => {
    const errors = Array.from({ length: 9 }, (_, i) => `${i}${'e'.repeat(500)}`);
    const verdict = validateReport({ ...good(), errors });
    expect(verdict.ok).toBe(true);
    if (verdict.ok !== true) return;
    expect(verdict.report.errors).toHaveLength(LIMITS.errors);
    expect(verdict.report.errors.every((e) => e.length <= LIMITS.errorChars)).toBe(true);
  });

  it('answers a filled trap field with a drop', () => {
    expect(validateReport({ ...good(), website: 'x' })).toEqual({ ok: 'drop', reason: 'trap' });
  });

  it('answers a form open under 2 seconds with a drop', () => {
    expect(validateReport({ ...good(), openMs: 1999 })).toEqual({ ok: 'drop', reason: 'fast' });
    expect(reasonOf({ ...good(), openMs: 2000 })).toBe('valid');
  });

  it('rejects a bad id', () => {
    expect(reasonOf({ ...good(), id: 'short' })).toBe('shape');
    expect(reasonOf({ ...good(), id: 'ABCD2345' })).toBe('shape');
  });
});

describe('the group fields of the snapshot', () => {
  const withSnapshot = (extra: Record<string, unknown>): unknown => ({
    ...good(),
    snapshot: { ...(good().snapshot as object), ...extra },
  });
  const snapshotOf = (raw: unknown) => {
    const verdict = validateReport(raw);
    if (verdict.ok !== true) throw new Error('not valid');
    return verdict.report.snapshot as unknown as Record<string, unknown>;
  };

  it('keeps finite, sensible group numbers and the ref facts', () => {
    const kept = snapshotOf(
      withSnapshot({
        groupSize: 3,
        groupsAhead: 1,
        groupsBehind: 2,
        aheadSize: 4,
        behindSize: 1,
        refGapS: -2.5,
        refWatching: true,
      }),
    );
    expect(kept).toMatchObject({
      groupSize: 3,
      groupsAhead: 1,
      groupsBehind: 2,
      aheadSize: 4,
      behindSize: 1,
      refGapS: -2.5,
      refWatching: true,
    });
  });

  it('drops values that are not finite numbers, out of bounds, or the wrong type', () => {
    const kept = snapshotOf(
      withSnapshot({
        groupSize: Infinity,
        groupsAhead: -1,
        groupsBehind: 'two',
        aheadSize: 100_000,
        behindSize: NaN,
        refGapS: 1e9,
        refWatching: 'yes',
      }),
    );
    for (const key of [
      'groupSize',
      'groupsAhead',
      'groupsBehind',
      'aheadSize',
      'behindSize',
      'refGapS',
      'refWatching',
    ]) {
      expect(key in kept).toBe(false);
    }
  });
});

describe('newReportId', () => {
  it('is 8 characters from a-z and 2-9', () => {
    expect(newReportId()).toMatch(/^[a-z2-9]{8}$/);
  });

  it('differs between calls', () => {
    expect(newReportId()).not.toBe(newReportId());
  });

  it('uses the random source it is given', () => {
    expect(newReportId(() => 0)).toBe('aaaaaaaa');
  });
});
