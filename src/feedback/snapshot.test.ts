import { describe, expect, it } from 'vitest';
import type { Snapshot } from './report';
import { buildSnapshot, type SnapshotSource } from './snapshot';

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';
const CHROME_MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
const FIREFOX_WIN =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:131.0) Gecko/20100101 Firefox/131.0';

function source(extra: Partial<SnapshotSource> = {}): SnapshotSource {
  return {
    build: 'abc123',
    screen: 'pause',
    userAgent: CHROME_MAC,
    viewport: [1280, 720],
    dpr: 2,
    input: 'keys',
    ...extra,
  };
}

describe('buildSnapshot', () => {
  it('is version 1 and carries the plain facts', () => {
    const snap = buildSnapshot(source());
    expect(snap).toMatchObject({
      v: 1,
      build: 'abc123',
      screen: 'pause',
      input: 'keys',
      viewport: [1280, 720],
      dpr: 2,
    });
  });

  it('names the browser and system family with a major version', () => {
    expect(buildSnapshot(source({ userAgent: IPHONE }))).toMatchObject({
      browser: 'Safari 17',
      os: 'iOS 17',
    });
    expect(buildSnapshot(source({ userAgent: CHROME_MAC }))).toMatchObject({
      browser: 'Chrome 130',
      os: 'macOS',
    });
    expect(buildSnapshot(source({ userAgent: FIREFOX_WIN }))).toMatchObject({
      browser: 'Firefox 131',
      os: 'Windows',
    });
    expect(buildSnapshot(source({ userAgent: 'who knows' }))).toMatchObject({
      browser: 'unknown',
      os: 'unknown',
    });
  });

  it('never carries the raw user agent', () => {
    for (const ua of [IPHONE, CHROME_MAC, FIREFOX_WIN, 'who knows']) {
      const text = JSON.stringify(buildSnapshot(source({ userAgent: ua })));
      expect(text).not.toContain('Mozilla');
      expect(text).not.toContain('AppleWebKit');
      expect(text).not.toContain(ua);
    }
  });

  it('has no race fields without a race', () => {
    const snap: Record<string, unknown> = { ...buildSnapshot(source()) };
    for (const key of ['course', 'seed', 'tick', 'distanceM', 'position', 'fieldSize', 'busts']) {
      expect(key in snap).toBe(false);
    }
    expect('gapAheadS' in snap).toBe(false);
  });

  it('rounds the race numbers', () => {
    const snap: Snapshot = buildSnapshot(
      source({
        race: {
          course: 'slice',
          seed: 42,
          tick: 1200,
          distanceM: 1234.56,
          position: 3,
          fieldSize: 12,
          gapAheadS: 1.26,
          gapBehindS: 0.04,
          busts: 1,
        },
      }),
    );
    expect(snap).toMatchObject({
      course: 'slice',
      seed: 42,
      tick: 1200,
      distanceM: 1235,
      position: 3,
      fieldSize: 12,
      gapAheadS: 1.3,
      gapBehindS: 0,
      busts: 1,
    });
  });

  it('leaves out a gap that is not known', () => {
    const snap: Record<string, unknown> = {
      ...buildSnapshot(
        source({
          race: {
            course: 'slice',
            seed: 1,
            tick: 0,
            distanceM: 0,
            position: 1,
            fieldSize: 8,
            busts: 0,
          },
        }),
      ),
    };
    expect('gapAheadS' in snap).toBe(false);
    expect('gapBehindS' in snap).toBe(false);
  });

  it('carries the group facts, rounding the ref gap to 0.1 s', () => {
    const snap = buildSnapshot(
      source({
        race: {
          course: 'slice',
          seed: 1,
          tick: 0,
          distanceM: 0,
          position: 2,
          fieldSize: 8,
          busts: 0,
          groupSize: 3,
          groupsAhead: 1,
          groupsBehind: 2,
          aheadSize: 2,
          behindSize: 1,
          refGapS: -2.46,
          refWatching: false,
        },
      }),
    );
    expect(snap).toMatchObject({
      groupSize: 3,
      groupsAhead: 1,
      groupsBehind: 2,
      aheadSize: 2,
      behindSize: 1,
      refGapS: -2.5,
      refWatching: false,
    });
  });

  it('leaves out group facts it was not given', () => {
    const snap: Record<string, unknown> = {
      ...buildSnapshot(
        source({
          race: {
            course: 'slice',
            seed: 1,
            tick: 0,
            distanceM: 0,
            position: 1,
            fieldSize: 8,
            busts: 0,
          },
        }),
      ),
    };
    for (const key of ['groupSize', 'aheadSize', 'behindSize', 'refGapS', 'refWatching']) {
      expect(key in snap).toBe(false);
    }
  });

  it('summarizes frame times as median and worst, to 0.1 ms', () => {
    expect(buildSnapshot(source({ frameTimesMs: [16.04, 33.37, 16.66] })).frameMs).toEqual({
      median: 16.7,
      worst: 33.4,
    });
    expect(buildSnapshot(source({ frameTimesMs: [10, 20] })).frameMs).toEqual({
      median: 15,
      worst: 20,
    });
  });

  it('has no frame summary without frame times', () => {
    expect('frameMs' in buildSnapshot(source({ frameTimesMs: [] }))).toBe(false);
    expect('frameMs' in buildSnapshot(source())).toBe(false);
  });

  it('passes settings through', () => {
    expect(buildSnapshot(source({ settings: { sound: false, laps: 2 } })).settings).toEqual({
      sound: false,
      laps: 2,
    });
  });
});
