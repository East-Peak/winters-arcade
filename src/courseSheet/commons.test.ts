import { describe, expect, it } from 'vitest';
import {
  commonsGeosearchUrl,
  commonsInfoUrl,
  commonsPageUrl,
  isFreeLicense,
  reduceGeosearch,
  reduceImageInfo,
} from './commons';

const enc = (o: unknown): Uint8Array => new TextEncoder().encode(JSON.stringify(o));

describe('photo search answers', () => {
  it('keeps only page id and position, never the title', () => {
    const raw = {
      query: {
        geosearch: [
          { pageid: 11, ns: 6, title: 'File:Some name.jpg', lat: 1.5, lon: 2.5, dist: 4 },
        ],
      },
    };
    const out = reduceGeosearch(enc(raw));
    expect(JSON.parse(out)).toEqual([[11, 1.5, 2.5]]);
    expect(out).not.toContain('Some name');
  });
  it('accepts an explicit empty result', () => {
    expect(JSON.parse(reduceGeosearch(enc({ query: { geosearch: [] } })))).toEqual([]);
  });
  it('rejects error envelopes and missing structures, so nothing is cached', () => {
    expect(() =>
      reduceGeosearch(enc({ error: { code: 'ratelimited', info: 'slow down' } })),
    ).toThrow();
    expect(() => reduceGeosearch(enc({ batchcomplete: '' }))).toThrow();
    expect(() => reduceGeosearch(enc({ query: {} }))).toThrow();
    expect(() => reduceGeosearch(new TextEncoder().encode('<html>'))).toThrow();
  });
});

describe('photo info answers', () => {
  const raw = {
    query: {
      pages: {
        '11': {
          pageid: 11,
          title: 'File:Some name.jpg',
          imageinfo: [
            {
              extmetadata: {
                LicenseShortName: { value: 'CC BY 3.0' },
                Artist: { value: '<a>A Person</a>' },
              },
            },
          ],
        },
        '12': { pageid: 12, title: 'File:Other.jpg', missing: '' },
      },
    },
  };
  it('keeps the license by page id and nothing else', () => {
    const out = reduceImageInfo(enc(raw));
    expect(JSON.parse(out)).toEqual({ '11': 'CC BY 3.0', '12': '' });
    expect(out).not.toMatch(/Person|Some name|Other/);
  });
  it('rejects error envelopes and missing structures', () => {
    expect(() => reduceImageInfo(enc({ error: { code: 'x' } }))).toThrow();
    expect(() => reduceImageInfo(enc({ query: {} }))).toThrow();
  });
});

describe('requests and links', () => {
  it('asks by page id and for the license alone', () => {
    const u = new URL(commonsInfoUrl([11, 12]));
    expect(u.searchParams.get('pageids')).toBe('11|12');
    expect(u.searchParams.get('titles')).toBeNull();
    expect(u.searchParams.get('iiextmetadatafilter')).toBe('LicenseShortName');
  });
  it('searches within 1 km of a point', () => {
    const u = new URL(commonsGeosearchUrl({ lat: 1.5, lon: 2.5 }));
    expect(u.searchParams.get('gscoord')).toBe('1.50000|2.50000');
  });
  it('links to the page by id', () => {
    expect(commonsPageUrl(11)).toBe('https://commons.wikimedia.org/?curid=11');
  });
  it('knows a reusable license', () => {
    expect(isFreeLicense('CC BY 3.0')).toBe(true);
    expect(isFreeLicense('Public domain')).toBe(true);
    expect(isFreeLicense('All rights reserved')).toBe(false);
    expect(isFreeLicense('')).toBe(false);
  });
});
