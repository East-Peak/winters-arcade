import { expect, it } from 'vitest';
import { compiledRegistry } from './courses/catalog';
import { roadWidthAt } from './roadWidth';
import { toWorld } from './query';

it('grants nonfolding edges on every activated criterium and records inside-only exceptions', async () => {
  let count = 0;
  for (const id of compiledRegistry.ids) {
    const course = (await compiledRegistry.load(id))!;
    if (course.course.kind !== 'criterium') continue;
    count++;
    const track = course.build(1);
    for (let s = 0; s < track.length; s += 0.5) {
      const end = Math.min(s + 0.5, track.length);
      const a = toWorld(track, s, 0),
        b = toWorld(track, end, 0);
      const w0 = roadWidthAt(track, s),
        w1 = roadWidthAt(track, end);
      expect(w0.width, `${id} at ${s}`).toBeGreaterThanOrEqual(5 - 1e-9);
      for (const edge of ['left', 'right'] as const) {
        const p = toWorld(track, s, w0[edge]),
          q = toWorld(track, end, w1[edge]);
        expect(
          (q.x - p.x) * (b.x - a.x) + (q.z - p.z) * (b.z - a.z),
          `${id} ${s} ${edge}`,
        ).toBeGreaterThanOrEqual(-1e-9);
        expect(
          Math.abs(w1[edge] - w0[edge]) / (end - s),
          `${id} slope ${s} ${edge}`,
        ).toBeLessThanOrEqual(0.201);
      }
    }
    for (const e of track.widthProfile!.exceptions ?? [])
      expect(e.grantedWidth, `${id} exception ${e.at}`).toBeCloseTo(
        roadWidthAt(track, e.at).width,
        8,
      );
    if (id === 'cats-hill-classic') expect(track.widthProfile!.exceptions ?? []).toEqual([]);
    if (id === 'golden-state-criterium') {
      // The split seam now aligns the narrow source interval with the sharp turn.
      expect(track.widthProfile!.exceptions).toEqual([]);
      expect(roadWidthAt(track, 0).right).toBeLessThanOrEqual(5);
      expect(roadWidthAt(track, 0).left).toBeGreaterThan(-5);
    }
  }
  expect(count).toBe(22);
}, 60000);

it('keeps seven meters and records a route-look flag if an inside correction needs below six', async () => {
  const { grantRoadWidth } = await import('./widthExceptions');
  const base = (await compiledRegistry.load('cats-hill-classic'))!.build(1);
  const track = {
    ...base,
    length: 1,
    step: 1,
    samples: [
      { ...base.samples[0]!, s: 0, x: 0, z: 0, heading: 0 },
      { ...base.samples[0]!, s: 1, x: 1 - Math.cos(1), z: -Math.sin(1), heading: 1 },
    ],
    widthProfile: {
      lengthM: 1,
      knots: [
        { atM: 0, widthM: 10 },
        { atM: 1, widthM: 10 },
      ],
      mapping: [{ gameStart: 0, gameEnd: 1, realStartM: 0, realEndM: 1 }],
    },
  };
  const granted = grantRoadWidth(track);
  expect(granted.widthProfile!.exceptions![0]!.routeLook).toBe(true);
  expect(granted.widthProfile!.exceptions![0]!.reason).toBe('below-6m-retain-7m');
  expect(roadWidthAt(granted, 0.5).width).toBe(7);
  expect(roadWidthAt(granted, 0.5).left).toBe(-5);
});

it('retains seven meters throughout a flagged fallback even as the requested width changes', async () => {
  const base = (await compiledRegistry.load('cats-hill-classic'))!.build(1);
  const profile = base.widthProfile!;
  const track = {
    ...base,
    widthProfile: {
      ...profile,
      knots: [
        { atM: 0, widthM: 10 },
        { atM: 100, widthM: 7 },
        { atM: profile.lengthM, widthM: 10 },
      ],
      exceptions: [
        {
          from: 0,
          to: 200,
          at: 0,
          side: 1 as const,
          requestedWidth: 10,
          grantedWidth: 7,
          reduction: 3,
          taper: 45,
          routeLook: true,
          reason: 'below-6m-retain-7m',
        },
      ],
    },
  };
  for (let s = 0; s < 200; s += 0.5) expect(roadWidthAt(track, s).width).toBeGreaterThanOrEqual(7);
  expect(roadWidthAt(track, 0)).toEqual(roadWidthAt(track, track.length));
});
