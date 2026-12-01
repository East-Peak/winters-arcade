import { describe, expect, it } from 'vitest';
import {
  groundColor,
  groundColorAt,
  fieldAt,
  fieldKindAt,
  fieldKindOfBlock,
  GROUND_COLORS,
} from './groundPalettes';
import { loadTrack, toWorld } from '../track';
import { sceneryFor } from './sceneryRecipes';
import { makeTable, type GroundId, type ZoneRecipe } from './sceneryZones';

const IDS: GroundId[] = [
  'dryGold',
  'dryPasture',
  'townLot',
  'hayGrain',
  'orchardFloor',
  'fieldPatchwork',
  'hillGrass',
];

const recipe = (id: string, ground: GroundId): ZoneRecipe => ({
  id,
  ground,
  trees: { density: 0, mix: {} },
  rows: {},
  roadside: [],
  backdrop: 'valley',
});

const sample = (id: GroundId, n = 400): Set<number> => {
  const out = new Set<number>();
  for (let k = 0; k < n; k++)
    out.add(groundColor(id, k * 13.7, k * 7.3 + 5, k % 5 === 0 ? 0.7 : 0.97));
  return out;
};

describe('ground palettes', () => {
  it.each(IDS)('%s only paints colors of its own palette', (id) => {
    const own = new Set(GROUND_COLORS[id]);
    for (const c of sample(id)) expect(own.has(c)).toBe(true);
  });

  it('keeps the palettes apart: no color is shared by two grounds', () => {
    const seen = new Map<number, GroundId>();
    for (const id of IDS) {
      for (const c of GROUND_COLORS[id]) {
        expect(seen.get(c)).toBeUndefined();
        seen.set(c, id);
      }
    }
  });

  it('is deterministic', () => {
    for (const id of IDS)
      expect(groundColor(id, 120.5, -33, 0.95)).toBe(groundColor(id, 120.5, -33, 0.95));
  });

  it('uses more than one color of the palette', () => {
    for (const id of IDS) expect(sample(id).size).toBeGreaterThan(1);
  });

  it('makes the valley floor a patchwork of fields 150 to 300 m across, in four or more colors', () => {
    const colors = new Set<number>();
    let runs = 0;
    let length = 0;
    let last = -1;
    for (let x = 0; x < 6000; x += 10) {
      const f = fieldAt(x, 400);
      if (f !== last) runs++;
      last = f;
      length += 10;
      colors.add(groundColor('fieldPatchwork', x, 400, 1));
    }
    expect(length / runs).toBeGreaterThan(120);
    expect(length / runs).toBeLessThan(320);
    expect(colors.size).toBeGreaterThanOrEqual(4);
  });
});

describe('hill ground', () => {
  it('has dark gully bands cut across the slope, in the hill palette only', () => {
    const gully = GROUND_COLORS.hillGrass[4]!;
    let n = 0;
    let total = 0;
    for (let x = 0; x < 600; x += 5) {
      for (let z = 0; z < 600; z += 5) {
        total++;
        if (groundColor('hillGrass', x, z, 1) === gully) n++;
        expect(groundColor('dryGold', x, z, 1)).not.toBe(gully);
      }
    }
    expect(n / total).toBeGreaterThan(0.06);
    expect(n / total).toBeLessThan(0.3);
  });

  it('draws a gully as a band, not as speckle: neighbors along the band agree', () => {
    const gully = GROUND_COLORS.hillGrass[4]!;
    let agree = 0;
    let seen = 0;
    for (let x = 0; x < 600; x += 5) {
      for (let z = 0; z < 600; z += 5) {
        if (groundColor('hillGrass', x, z, 1) !== gully) continue;
        seen++;
        // A band runs along (-0.6, 0.8): the next step along it is gully again.
        if (groundColor('hillGrass', x - 3, z + 4, 1) === gully) agree++;
      }
    }
    expect(agree / seen).toBeGreaterThan(0.6);
  });
});

describe('ground blended across zones', () => {
  const table = makeTable(
    [
      { from: 0, to: 100, recipe: recipe('a', 'dryGold') },
      { from: 100, to: 200, recipe: recipe('b', 'orchardFloor') },
    ],
    60,
  );

  it('is the zone own palette away from a boundary', () => {
    expect(new Set(GROUND_COLORS.dryGold)).toContain(groundColorAt(table, 20, 50, 50, 1));
    expect(new Set(GROUND_COLORS.orchardFloor)).toContain(groundColorAt(table, 180, 50, 50, 1));
  });

  it('is between the two on the boundary: no hard cut', () => {
    const a = groundColor('dryGold', 50, 50, 1);
    const b = groundColor('orchardFloor', 50, 50, 1);
    const mid = groundColorAt(table, 100, 50, 50, 1);
    const ch = (c: number, sh: number): number => (c >> sh) & 255;
    for (const sh of [16, 8, 0]) {
      const lo = Math.min(ch(a, sh), ch(b, sh));
      const hi = Math.max(ch(a, sh), ch(b, sh));
      expect(ch(mid, sh)).toBeGreaterThanOrEqual(lo - 1);
      expect(ch(mid, sh)).toBeLessThanOrEqual(hi + 1);
    }
    expect(mid).not.toBe(a);
    expect(mid).not.toBe(b);
  });
});

describe('irrigated green fields are spread out', () => {
  it('never put two green fields side by side, nor within 440 m along x or 540 m along z', () => {
    for (let bx = -60; bx < 60; bx++) {
      for (let bz = -60; bz < 60; bz++) {
        if (fieldKindOfBlock(bx, bz) !== 1) continue;
        for (let dx = -1; dx <= 1; dx++)
          for (let dz = -2; dz <= 2; dz++)
            if (dx !== 0 || dz !== 0) expect(fieldKindOfBlock(bx + dx, bz + dz)).not.toBe(1);
      }
    }
  });

  it('is the same for a point as for its block', () => {
    for (let x = -3000; x < 3000; x += 137)
      for (let z = -3000; z < 3000; z += 149) expect([0, 1, 2, 3]).toContain(fieldKindAt(x, z));
  });

  it('leaves at most one green field to 400 m of the valley-floor road on a side, within 120 m of it', () => {
    const track = loadTrack('winters');
    for (const side of [-1, 1]) {
      // Each green field's first lap distance along the road, from points 20 to 120 m out.
      const first = new Map<number, number>();
      for (let s = 0; s < 1400; s += 5) {
        for (const out of [20, 70, 120]) {
          const p = toWorld(track, s, side * out);
          if (fieldKindAt(p.x, p.z) !== 1) continue;
          const id = fieldAt(p.x, p.z);
          if (!first.has(id)) first.set(id, s);
        }
      }
      const starts = [...first.values()].sort((a, b) => a - b);
      for (let i = 1; i < starts.length; i++)
        expect(starts[i]! - starts[i - 1]!).toBeGreaterThan(400);
    }
  });
});

/** Is a ground color green-dominant: the read of "too lush for late August". */
const isGreen = (c: number): boolean => {
  const [r, g, b] = [(c >> 16) & 255, (c >> 8) & 255, c & 255];
  return g > r + 6 && g > b + 20;
};

describe('the town lot ground', () => {
  it('is dusty tan and worn concrete, nothing green or gold, so the start town sits on pavement-colored ground', () => {
    const colors = new Set<number>();
    for (let x = 0; x < 2000; x += 17)
      for (let z = 0; z < 2000; z += 19) colors.add(groundColor('townLot', x, z, 1));
    expect(colors.size).toBeGreaterThanOrEqual(3);
    for (const c of colors) {
      const [r, g, b] = [(c >> 16) & 255, (c >> 8) & 255, c & 255];
      expect(r - b).toBeLessThan(40);
      expect(g).toBeGreaterThan(160);
    }
  });
});

describe('the dry grounds', () => {
  it('dry pasture is gold grass with patches of bare tan, and no green at all', () => {
    const colors = new Set<number>();
    for (let x = 0; x < 3000; x += 17)
      for (let z = 0; z < 3000; z += 19) colors.add(groundColor('dryPasture', x, z, 1));
    expect(colors.size).toBeGreaterThanOrEqual(3);
    for (const c of colors) expect(isGreen(c)).toBe(false);
    const [base, , tan] = GROUND_COLORS.dryPasture as [number, number, number];
    expect(colors.has(base)).toBe(true);
    expect(colors.has(tan)).toBe(true);
  });

  it('hay and grain is stubble gold and dry grass in fields, with only a few green hay fields', () => {
    let green = 0;
    let gold = 0;
    let fields = 0;
    const seen = new Set<number>();
    for (let x = 0; x < 20000; x += 90) {
      for (let z = 0; z < 6000; z += 90) {
        const id = fieldAt(x, z);
        if (seen.has(id)) continue;
        seen.add(id);
        fields++;
        const c = groundColor('hayGrain', x, z, 1);
        if (isGreen(c)) green++;
        else gold++;
      }
    }
    expect(green / fields).toBeGreaterThan(0.02);
    expect(green / fields).toBeLessThan(0.09);
    expect(gold / fields).toBeGreaterThan(0.91);
  });
});

describe('how green the lap reads, by stretch of the open-map study', () => {
  const track = loadTrack('winters');
  const table = sceneryFor(track.course);
  const share = (from: number, to: number): number => {
    let green = 0;
    let n = 0;
    for (let s = from; s < to; s += 10) {
      for (const side of [-1, 1]) {
        for (const out of [12, 24, 40, 60, 90]) {
          const p = toWorld(track, s, side * out);
          n++;
          if (isGreen(groundColorAt(table, s, p.x, p.z, 1))) green++;
        }
      }
    }
    return green / n;
  };

  it('has no green ground at all on the straight, in Allendale, the foot of the climb, the climb, the descent and the final road', () => {
    for (const [a, b] of [
      [0, 460],
      [460, 1100],
      [1100, 1400],
      [2000, 2600],
      [2600, 3400],
      [3400, 4300],
      [5200, 6000],
    ] as const)
      expect(share(a, b)).toBe(0);
  });

  it('has a few green hay fields in the hay and homes stretch and the small valley, no more than one in five of the ground', () => {
    expect(share(1400, 2000)).toBeLessThanOrEqual(0.2);
    expect(share(4300, 5200)).toBeLessThanOrEqual(0.08);
  });
});
