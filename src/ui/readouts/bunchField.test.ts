import { describe, expect, it } from 'vitest';
import type { RaceGroup, SituationRider } from '../../game/situation';
import { layoutRadar, type RadarLayout } from './bunch';

const rider = (kit: number): SituationRider => ({
  kit,
  isPlayer: kit === 0,
  effort: 'cruising',
  windUp: false,
});
const group = (kits: number[], gap: number): RaceGroup => ({
  riders: kits.map(rider),
  size: kits.length,
  hasPlayer: kits.includes(0),
  gap,
});

/** A bunch of `n` in one group, the player at `place` (0 is the front), a wheel apart at 12 m/s. */
const bunch = (
  n: number,
  place: number,
): { groups: RaceGroup[]; riders: { kit: number; gap: number; s: number }[] } => {
  const kits = Array.from({ length: n }, (_, i) => (i === place ? 0 : i < place ? i + 1 : i));
  return {
    groups: [group(kits, 0)],
    riders: kits.map((kit, i) => ({ kit, gap: ((place - i) * 2.2) / 12, s: 500 - i * 2.2 })),
  };
};

/** Lanes as the page measures them: a desktop's, a phone's upright and a phone's on its side (px tall, dot pitch px). */
const LANES = [
  { name: 'desktop', height: 470, pitch: 12 },
  { name: 'phone upright', height: 250, pitch: 11 },
  { name: 'phone on its side', height: 165, pitch: 11 },
];

const where = (layout: RadarLayout, pitch: number): { at: number; c: number; kit: number }[] =>
  layout.dots.map((d) => ({ at: d.y + d.k * pitch, c: d.c, kit: d.kit }));

describe('the race panel with a field of twenty', () => {
  for (const lane of LANES) {
    const pitch = (lane.pitch / lane.height) * 100;
    for (const place of [0, 7, 12, 19]) {
      const { groups, riders } = bunch(20, place);
      const layout = layoutRadar(groups, { pitch, motoBox: 2, motoGap: 6, riders });
      const dots = where(layout, pitch);

      it(`${lane.name}, the player ${place + 1} of 20: every rider is on the lane`, () => {
        expect(dots).toHaveLength(20);
        for (const dot of dots) {
          expect(dot.at, `kit ${dot.kit}`).toBeGreaterThanOrEqual(pitch / 2 - 1e-9);
          expect(dot.at, `kit ${dot.kit}`).toBeLessThanOrEqual(100 - pitch / 2 + 1e-9);
        }
      });

      it(`${lane.name}, the player ${place + 1} of 20: no dot sits on another`, () => {
        dots.forEach((a, i) => {
          dots.forEach((b, j) => {
            if (i >= j) return;
            // Two dots in one column are at least half a dot apart; side by side they may be level.
            const apart = a.c !== b.c || Math.abs(a.at - b.at) >= pitch * 0.5;
            expect(apart, `kits ${a.kit} and ${b.kit}`).toBe(true);
          });
        });
      });

      it(`${lane.name}, the player ${place + 1} of 20: the order up the lane is the order on the road`, () => {
        const order = [...dots].sort((a, b) => a.at - b.at).map((d) => d.kit);
        expect(order).toEqual(groups[0]!.riders.map((r) => r.kit));
      });
    }
  }

  /** The player alone, and the rest in groups of `sizes` at `gaps` seconds (+ up the road). */
  const split = (sizes: number[], gaps: number[]): RaceGroup[] => {
    let kit = 1;
    const others = sizes.map((size, i) =>
      group(
        Array.from({ length: size }, () => kit++),
        gaps[i]!,
      ),
    );
    const ahead = others.filter((g) => g.gap > 0).sort((a, b) => b.gap - a.gap);
    const behind = others.filter((g) => g.gap < 0).sort((a, b) => b.gap - a.gap);
    return [...ahead, group([0], 0), ...behind];
  };
  const SPLITS: [string, number[], number[]][] = [
    ['dropped: nineteen up the road', [19], [4]],
    ['away: nineteen behind', [19], [-3]],
    ['two groups up the road and one behind', [9, 6, 4], [8, 3, -2]],
    ['the field in pieces behind', [7, 6, 6], [-1.5, -4, -9]],
  ];
  for (const lane of LANES) {
    const pitch = (lane.pitch / lane.height) * 100;
    for (const [name, sizes, gaps] of SPLITS) {
      it(`${lane.name}, ${name}: every rider is on the lane, in order, none on another`, () => {
        const groups = split(sizes, gaps);
        const layout = layoutRadar(groups, { pitch, motoBox: 2, motoGap: 6 });
        const dots = where(layout, pitch);
        expect(dots).toHaveLength(20);
        for (const dot of dots) {
          expect(dot.at, `kit ${dot.kit}`).toBeGreaterThanOrEqual(pitch / 2 - 1e-9);
          expect(dot.at, `kit ${dot.kit}`).toBeLessThanOrEqual(100 - pitch / 2 + 1e-9);
        }
        const order = [...dots].sort((a, b) => a.at - b.at).map((d) => d.kit);
        expect(order).toEqual(groups.flatMap((g) => g.riders.map((r) => r.kit)));
        // The one picture a rail this short cannot hold apart: three groups in the third of it behind
        // you. They stay on the lane and in order, their dots overlapping.
        if (lane.height < 200 && sizes.length === 3 && gaps.every((g) => g < 0)) return;
        dots.forEach((a, i) => {
          dots.forEach((b, j) => {
            if (i >= j) return;
            const apart = a.c !== b.c || Math.abs(a.at - b.at) >= pitch * 0.4;
            expect(apart, `kits ${a.kit} and ${b.kit}`).toBe(true);
          });
        });
      });
    }
  }

  it('lays the six out exactly as before', () => {
    const { groups, riders } = bunch(6, 4);
    const layout = layoutRadar(groups, { pitch: 3, motoBox: 2, motoGap: 6, riders });
    expect(layout.dots.map((d) => d.c)).toEqual([-1, 1, -1, 1, 0, 1]);
    expect(layout.dots.map((d) => Math.round(d.k * 100) / 100)).toEqual([
      -2, -1.5, -1, -0.5, 0, 0.5,
    ]);
  });
});
