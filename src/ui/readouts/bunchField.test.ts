import { describe, expect, it } from 'vitest';
import type { RaceGroup, SituationRider } from '../../game/situation';
import { EDGE, layoutRadar, riderGap, YOU_Y } from './bunch';
import { ladderEntries, layoutLabels, type LabelInput } from './ladder';
import { fitRange } from './zoom';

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

interface Field {
  readonly groups: RaceGroup[];
  readonly riders: {
    id: string;
    kit: number;
    gap: number;
    s: number;
    name: string;
    isPlayer: boolean;
  }[];
}

/**
 * A field of `n` split into groups of `sizes` (the player's group included, the player at `place`
 * in it). `gaps` are each group's seconds up the road (+ ahead), one per group, you at 0.
 */
function field(n: number, sizes: number[], gaps: number[], place = 0): Field {
  let next = 1;
  const kitsOf = sizes.map((size) => Array.from({ length: size }, () => next++));
  // The player's group is the one at gap 0; the player is inserted at `place` among its riders.
  const mineAt = gaps.indexOf(0);
  const groups = kitsOf.map((kits, i) => {
    if (i !== mineAt) return group(kits, gaps[i] as number);
    const own = [...kits.slice(0, place), 0, ...kits.slice(place)];
    return group(own, 0);
  });
  const riders = groups.flatMap((g) =>
    g.riders.map((r, i) => ({
      id: `r${r.kit}`,
      kit: r.kit,
      gap: g.gap + (g.hasPlayer ? (g.riders.findIndex((x) => x.isPlayer) - i) * 0.2 : -i * 0.2),
      s: 500 - r.kit,
      name: `R${r.kit}`,
      isPlayer: r.isPlayer,
    })),
  );
  expect(riders).toHaveLength(n);
  return { groups, riders };
}

const PICTURES: [string, (n: number) => Field][] = [
  ['one bunch, you mid-pack', (n) => field(n, [n - 1], [0], Math.floor(n / 2))],
  ['one bunch, you on the front', (n) => field(n, [n - 1], [0], 0)],
  ['one bunch, you on the back', (n) => field(n, [n - 1], [0], n - 1)],
  ['you away alone, the field a minute back', (n) => field(n, [0, n - 1], [0, -60])],
  ['you dropped, the field three minutes up', (n) => field(n, [n - 1, 0], [170, 0])],
  ['the field in three pieces around you', (n) => field(n, [6, 1, n - 8], [12, 0, -8], 0)],
];

describe('the race tracker with shipped and experimental fields', () => {
  for (const n of [12, 20, 30, 40]) {
    for (const [name, make] of PICTURES) {
      const { groups, riders } = make(n);
      const gaps = groups.flatMap((g) =>
        g.riders
          .filter((r) => !r.isPlayer)
          .map((r) => riderGap(r.kit, g, new Map(riders.map((x) => [x.kit, x])))),
      );
      const range = fitRange(gaps);
      const layout = layoutRadar(groups, { range, pitch: 3, motoBox: 2, motoGap: 6, riders });

      it(`${n} riders, ${name}: every rider and the ref is on the lane, none NaN`, () => {
        expect(layout.dots).toHaveLength(n);
        for (const d of layout.dots) {
          expect(Number.isFinite(d.y), `kit ${d.kit}`).toBe(true);
          expect(d.y, `kit ${d.kit}`).toBeGreaterThanOrEqual(EDGE - 1e-9);
          expect(d.y, `kit ${d.kit}`).toBeLessThanOrEqual(100 - EDGE + 1e-9);
        }
        for (const g of layout.groups) {
          expect(Number.isFinite(g.y) && Number.isFinite(g.k) && Number.isFinite(g.span)).toBe(
            true,
          );
        }
        expect(Number.isFinite(layout.motoY)).toBe(true);
        expect(layout.motoY).toBeGreaterThanOrEqual(1);
        expect(layout.motoY).toBeLessThanOrEqual(99);
        expect(layout.dots.find((d) => d.isPlayer)?.y).toBe(YOU_Y);
      });

      it(`${n} riders, ${name}: the order up the lane is the order on the road`, () => {
        const byGap = [...riders].sort((a, b) => b.gap - a.gap).map((r) => r.kit);
        const byY = [...layout.dots].sort((a, b) => a.y - b.y).map((d) => d.kit);
        // Riders pinned at the lane's end may tie; everyone else is in order.
        const free = layout.dots
          .filter((d) => d.y > EDGE + 1e-9 && d.y < 100 - EDGE - 1e-9)
          .map((d) => d.kit);
        expect(byY.filter((k) => free.includes(k))).toEqual(byGap.filter((k) => free.includes(k)));
      });

      it(`${n} riders, ${name}: the labels stay inside a lane of any height`, () => {
        for (const laneH of [165, 250, 470]) {
          const entries = ladderEntries(groups, riders);
          const inputs: LabelInput[] = entries.map((e) => ({
            key: e.key,
            kind: e.kind,
            lines: e.lines,
            hasGap: e.hasGap,
            y:
              (e.kind === 'you'
                ? YOU_Y
                : e.kind === 'lone'
                  ? (layout.dots.find((d) => d.kit === e.kit)?.y ?? YOU_Y)
                  : e.kind === 'ref'
                    ? layout.motoY
                    : (layout.groups[e.groupIndex]?.y ?? YOU_Y)) *
              (laneH / 100),
          }));
          const out = layoutLabels(inputs, { line: 11, pad: 4, laneH, leader: 20 });
          for (const l of out.filter((o) => o.mode !== 'none')) {
            expect(Number.isFinite(l.top), `${l.key} at ${laneH}`).toBe(true);
            expect(l.top, `${l.key} at ${laneH}`).toBeGreaterThanOrEqual(-1e-6);
            expect(l.top + l.height, `${l.key} at ${laneH}`).toBeLessThanOrEqual(laneH + 1e-6);
          }
        }
      });
    }
  }
});
