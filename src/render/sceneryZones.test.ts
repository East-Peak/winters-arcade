import { describe, expect, it } from 'vitest';
import { COURSE_IDS, courseDefinition, lapLength } from '../track';
import { sceneryFor } from './sceneryRecipes';
import {
  blendedDensity,
  hillsShare,
  makeTable,
  pickTreeKind,
  roadsideSlots,
  rowShare,
  rowStretch,
  scrubDensity,
  shoulderAt,
  zoneAt,
  zoneWeights,
  type ZoneRecipe,
} from './sceneryZones';

const recipe = (id: string, over: Partial<ZoneRecipe> = {}): ZoneRecipe => ({
  id,
  ground: 'dryGold',
  trees: { density: 1, mix: { valleyOak: 1 } },
  rows: {},
  roadside: [],
  backdrop: 'valley',
  ...over,
});

const a = recipe('a', { trees: { density: 1, mix: { valleyOak: 1 } } });
const b = recipe('b', { trees: { density: 0.2, mix: { riparian: 1 } }, rows: { orchard: 1 } });
const c = recipe('c', { trees: { density: 0, mix: {} } });
const table = makeTable(
  [
    { from: 0, to: 100, recipe: a },
    { from: 100, to: 300, recipe: b },
    { from: 300, to: 400, recipe: c },
  ],
  60,
);

describe('row fades, sizes and scrub', () => {
  const fading = recipe('f', {
    rows: { orchard: 1 },
    rowsEnd: { orchard: 0 },
    rowsFade: 100,
    rowSize: { width: 1.3, height: 1.9 },
    scrub: 0.4,
  });
  const plain = recipe('p');
  const t = makeTable(
    [
      { from: 0, to: 300, recipe: fading },
      { from: 300, to: 600, recipe: plain },
    ],
    60,
  );

  it('thins a row share from the start value to the end value over the fade distance', () => {
    expect(rowShare(t, 0, 'orchard')).toBeCloseTo(1, 6);
    expect(rowShare(t, 50, 'orchard')).toBeCloseTo(0.5, 6);
    expect(rowShare(t, 100, 'orchard')).toBeCloseTo(0, 6);
    expect(rowShare(t, 200, 'orchard')).toBeCloseTo(0, 6);
  });

  it('blends the size of the rows across a boundary and is one by default', () => {
    expect(rowStretch(t, 150)).toEqual({ width: 1.3, height: 1.9 });
    expect(rowStretch(t, 500)).toEqual({ width: 1, height: 1 });
    const mid = rowStretch(t, 300);
    expect(mid.width).toBeCloseTo(1.15, 6);
    expect(mid.height).toBeCloseTo(1.45, 6);
  });

  it('blends the scrub density and has none by default', () => {
    expect(scrubDensity(t, 100)).toBeCloseTo(0.4, 6);
    expect(scrubDensity(t, 500)).toBe(0);
    expect(scrubDensity(t, 300)).toBeCloseTo(0.2, 6);
  });
});

describe('the shoulder by zone', () => {
  const gravel = recipe('g', { shoulder: { color: 0xb0a090, out: 6 } });
  const tan = recipe('t', { shoulder: { color: 0xc8a060, out: 9 } });
  const t = makeTable(
    [
      { from: 0, to: 300, recipe: gravel },
      { from: 300, to: 600, recipe: tan },
      { from: 600, to: 900, recipe: recipe('d') },
    ],
    60,
  );

  it('is the zone own color and width away from a boundary', () => {
    expect(shoulderAt(t, 100)).toEqual({ color: 0xb0a090, out: 6 });
    expect(shoulderAt(t, 450)).toEqual({ color: 0xc8a060, out: 9 });
  });

  it('is today dirt, 8.5 m out, when a zone says nothing', () => {
    expect(shoulderAt(t, 800)).toEqual({ color: 0xb48a56, out: 8.5 });
  });

  it('blends color and width across a boundary', () => {
    const mid = shoulderAt(t, 300);
    expect(mid.out).toBeCloseTo(7.5, 6);
    expect((mid.color >> 16) & 255).toBe(Math.round((0xb0 + 0xc8) / 2));
  });
});

describe('side-bound trees and roadside slots', () => {
  const creek = recipe('creek', {
    trees: { density: 1, mix: { riparian: 1, valleyOak: 1 }, sideOnly: { riparian: -1 } },
    roadside: [
      { id: 'pole', every: 50, side: 1, lateral: 6 },
      { id: 'post', every: 20, side: 0, lateral: 5 },
    ],
  });
  const t = makeTable([{ from: 0, to: 400, recipe: creek }]);

  it('keeps a side-bound kind to its side', () => {
    expect(pickTreeKind(t, 100, 0.9, -1)).toBe('riparian');
    expect(pickTreeKind(t, 100, 0.1, 1)).toBe('valleyOak');
    expect(pickTreeKind(t, 100, 0.9, 1)).toBe('valleyOak');
    expect(pickTreeKind(t, 100, 0.9)).toBe('riparian');
  });

  it('lists the slots of every set with the same id, each on its own side and lateral', () => {
    const r = recipe('r', {
      roadside: [
        { id: 'home', every: 0, side: -1, lateral: 25, at: [10, 50] },
        { id: 'home', every: 0, side: 1, lateral: 40, at: [30] },
      ],
    });
    const zone = makeTable([{ from: 0, to: 100, recipe: r }]).zones[0]!;
    expect(roadsideSlots(zone, 'home')).toEqual([
      { id: 'home', s: 10, side: -1, lateral: 25 },
      { id: 'home', s: 50, side: -1, lateral: 25 },
      { id: 'home', s: 30, side: 1, lateral: 40 },
    ]);
  });

  it('lists the slots of a roadside set in a zone: in range, on its side, the same every time', () => {
    const zone = t.zones[0]!;
    const poles = roadsideSlots(zone, 'pole');
    expect(poles.length).toBe(8);
    for (const p of poles) {
      expect(p.s).toBeGreaterThanOrEqual(0);
      expect(p.s).toBeLessThan(400);
      expect(p.side).toBe(1);
      expect(p.lateral).toBe(6);
    }
    expect(roadsideSlots(zone, 'pole')).toEqual(poles);
    const posts = roadsideSlots(zone, 'post');
    expect(posts.filter((p) => p.side === 1)).toHaveLength(posts.length / 2);
    expect(posts.filter((p) => p.side === -1)).toHaveLength(posts.length / 2);
    expect(roadsideSlots(zone, 'missing')).toEqual([]);
  });
});

describe('one-off positions and spans of a roadside set', () => {
  const r = recipe('r', {
    roadside: [
      { id: 'gantry', every: 0, side: 0, lateral: 5, at: [40] },
      { id: 'lamp', every: 15, side: 1, lateral: 11, span: [100, 160] },
      { id: 'barn', every: 0, side: -1, lateral: 50, at: [120, 700] },
    ],
  });
  const t = makeTable([{ from: 0, to: 400, recipe: r }]);
  const zone = t.zones[0]!;

  it('puts a one-off set exactly where it says, on its side or both', () => {
    expect(roadsideSlots(zone, 'gantry')).toEqual([
      { id: 'gantry', s: 40, side: -1, lateral: 5 },
      { id: 'gantry', s: 40, side: 1, lateral: 5 },
    ]);
  });

  it('drops one-off places that fall outside the zone', () => {
    expect(roadsideSlots(zone, 'barn').map((p) => p.s)).toEqual([120]);
  });

  it('keeps a spanned set inside its span', () => {
    const lamps = roadsideSlots(zone, 'lamp');
    expect(lamps.length).toBeGreaterThanOrEqual(3);
    for (const p of lamps) {
      expect(p.s).toBeGreaterThanOrEqual(100);
      expect(p.s).toBeLessThanOrEqual(160);
    }
  });
});

describe('scenery zone lookup', () => {
  it('finds the zone a distance is in, and clamps outside the ends', () => {
    expect(zoneAt(table, 10).recipe.id).toBe('a');
    expect(zoneAt(table, 100).recipe.id).toBe('b');
    expect(zoneAt(table, 399).recipe.id).toBe('c');
    expect(zoneAt(table, -50).recipe.id).toBe('a');
    expect(zoneAt(table, 9000).recipe.id).toBe('c');
  });

  it('is wholly one zone away from a boundary', () => {
    expect(zoneWeights(table, 40)).toEqual([{ zone: table.zones[0], weight: 1 }]);
    expect(zoneWeights(table, 200)).toEqual([{ zone: table.zones[1], weight: 1 }]);
  });

  it('is half and half on a boundary, and ramps over the blend distance', () => {
    const w = (s: number): Record<string, number> =>
      Object.fromEntries(zoneWeights(table, s).map((z) => [z.zone.recipe.id, z.weight]));
    expect(w(100)['a']).toBeCloseTo(0.5, 6);
    expect(w(100)['b']).toBeCloseTo(0.5, 6);
    expect(w(65)['b']).toBeUndefined();
    expect(w(135)['a']).toBeUndefined();
    expect(w(90)['b']!).toBeGreaterThan(0);
    expect(w(90)['b']!).toBeLessThan(0.5);
    expect(w(110)['b']!).toBeGreaterThan(0.5);
  });

  it('weights always sum to one and are never negative', () => {
    for (let s = -20; s <= 420; s += 0.5) {
      const ws = zoneWeights(table, s);
      expect(ws.reduce((t, z) => t + z.weight, 0)).toBeCloseTo(1, 9);
      for (const z of ws) expect(z.weight).toBeGreaterThan(0);
    }
  });

  it('keeps summing to one when zones are shorter than the blend', () => {
    const tight = makeTable(
      [
        { from: 0, to: 20, recipe: a },
        { from: 20, to: 40, recipe: b },
        { from: 40, to: 200, recipe: c },
      ],
      100,
    );
    for (let s = 0; s <= 200; s += 1) {
      expect(zoneWeights(tight, s).reduce((t, z) => t + z.weight, 0)).toBeCloseTo(1, 9);
    }
  });

  it('blends density, row share and tree kind across a boundary', () => {
    expect(blendedDensity(table, 40)).toBe(1);
    expect(blendedDensity(table, 100)).toBeCloseTo(0.6, 6);
    expect(rowShare(table, 100, 'orchard')).toBeCloseTo(0.5, 6);
    expect(rowShare(table, 40, 'orchard')).toBe(0);
    expect(pickTreeKind(table, 40, 0.5)).toBe('valleyOak');
    expect(pickTreeKind(table, 200, 0.5)).toBe('riparian');
    expect(pickTreeKind(table, 100, 0.1)).toBe('valleyOak');
    expect(pickTreeKind(table, 100, 0.9)).toBe('riparian');
    expect(pickTreeKind(table, 350, 0.5)).toBeNull();
  });

  it('is deterministic: the same question twice has the same answer', () => {
    for (let s = 0; s < 400; s += 7.3) {
      expect(pickTreeKind(table, s, 0.37)).toBe(pickTreeKind(table, s, 0.37));
      expect(zoneWeights(table, s)).toEqual(zoneWeights(table, s));
    }
  });

  it('refuses zones that leave a gap or run backward', () => {
    expect(() =>
      makeTable([
        { from: 0, to: 10, recipe: a },
        { from: 12, to: 20, recipe: b },
      ]),
    ).toThrow();
    expect(() => makeTable([{ from: 5, to: 5, recipe: a }])).toThrow();
    expect(() => makeTable([])).toThrow();
  });
});

describe.each(COURSE_IDS)('the scenery table of %s', (id) => {
  const course = courseDefinition(id);
  const table = sceneryFor(course);
  const length = lapLength(course);

  it('has a zone at every metre of the lap, and starts and ends with it', () => {
    expect(table.zones[0]!.from).toBe(0);
    expect(table.zones[table.zones.length - 1]!.to).toBe(length);
    for (let s = 0; s <= length; s += 5) {
      expect(zoneWeights(table, s).reduce((t, z) => t + z.weight, 0)).toBeCloseTo(1, 9);
    }
  });
});

describe('the table of the full lap, as the open-map study has it', () => {
  const course = courseDefinition('winters');
  const table = sceneryFor(course);
  const ground = (s: number) => zoneAt(table, s).recipe.ground;

  it('runs from the start to the end of the lap, zones cut at game meters', () => {
    expect(table.zones[0]!.from).toBe(0);
    expect(table.zones.at(-1)!.to).toBe(lapLength(course));
    expect(table.zones.length).toBeGreaterThan(course.sectors.length);
  });

  it('plants no row-crop patchwork anywhere on the lap', () => {
    for (const z of table.zones) expect(z.recipe.ground).not.toBe('fieldPatchwork');
  });

  it('starts downtown on town lots with no orchard, which comes in over about 80 m and stands at the road edge to about 460', () => {
    for (const s of [40, 70]) expect(rowShare(table, s, 'orchard')).toBeLessThan(0.1);
    // The lap is a circuit: over its first 30 m the orchard behind the finish is still giving way to the
    // town (whose paved lot keeps the trees off it).
    expect(rowShare(table, 10, 'orchard')).toBeLessThan(0.3);
    expect(rowShare(table, 30, 'orchard')).toBe(0);
    for (const s of [10, 40]) expect(ground(s)).toBe('townLot');
    expect(rowShare(table, 110, 'orchard')).toBeGreaterThan(0.2);
    expect(rowShare(table, 110, 'orchard')).toBeLessThan(0.8);
    for (const s of [170, 250, 400]) expect(rowShare(table, s, 'orchard')).toBeGreaterThan(0.9);
    for (const s of [540, 700, 900, 1040]) expect(rowShare(table, s, 'orchard')).toBeLessThan(0.02);
    for (const s of [540, 800, 1040]) expect(ground(s)).toBe('dryPasture');
  });

  it('is open pasture from the corner to the end of the first stretch of houses, with no orchard', () => {
    for (const s of [1150, 1250, 1380]) {
      expect(rowShare(table, s, 'orchard')).toBeLessThan(0.02);
      expect(ground(s)).toBe('dryPasture');
    }
  });

  it('has no tall walnut walls: orchard under 12% of the frontage and drawn at its natural size', () => {
    for (let s = 1460; s <= 1940; s += 40) {
      expect(rowShare(table, s, 'orchard') + rowShare(table, s, 'almond')).toBeLessThanOrEqual(
        0.12,
      );
      expect(rowStretch(table, s).height).toBeLessThan(1.05);
    }
  });

  it('keeps the climb mostly open, with one real oak woodland at 2778 to 3008 and a small patch at 3117 to 3142', () => {
    const open = [2650, 3060, 3200, 3330].map((s) => blendedDensity(table, s));
    const wood = [2830, 2900, 2960].map((s) => blendedDensity(table, s));
    const small = blendedDensity(table, 3130);
    for (const w of wood) for (const o of open) expect(w).toBeGreaterThan(o * 3);
    expect(small).toBeGreaterThan(Math.max(...open) * 2);
    for (const o of open) expect(o).toBeLessThan(0.3);
  });

  it('puts the woodland denser on the left: more oak kinds are left-only there', () => {
    const left = new Set<string | null>();
    const right = new Set<string | null>();
    for (let k = 0; k < 200; k++) {
      left.add(pickTreeKind(table, 2900, k / 200, -1));
      right.add(pickTreeKind(table, 2900, k / 200, 1));
    }
    expect(left.has('foothillOak')).toBe(true);
    expect(right.has('foothillOak')).toBe(false);
  });

  it('thins the gray pines to a few and keeps the descent an open oak-grass hillside', () => {
    let pines = 0;
    let n = 0;
    for (let s = 2650; s < 3400; s += 10) {
      for (let k = 0; k < 50; k++) {
        const kind = pickTreeKind(table, s, k / 50);
        if (kind) n++;
        if (kind === 'grayPine') pines++;
      }
    }
    expect(pines / n).toBeLessThan(0.08);
    for (const s of [3600, 3900, 4200]) {
      expect(blendedDensity(table, s)).toBeGreaterThan(0.2);
      expect(blendedDensity(table, s)).toBeLessThan(0.9);
      expect(ground(s)).toBe('hillGrass');
    }
  });

  it('puts the creek trees on the left only, along the creek and at the last creek trees', () => {
    for (const s of [4800, 5420]) {
      for (let k = 0; k < 100; k++) {
        expect(pickTreeKind(table, s, k / 100, 1)).not.toBe('riparian');
      }
    }
  });
});

describe('the table of the slice', () => {
  it('is one zone', () => {
    expect(sceneryFor(courseDefinition('slice')).zones).toHaveLength(1);
  });
});

describe('the table of Berkeley Hills', () => {
  const table = sceneryFor(courseDefinition('berkeley'));

  it('is one zone of green spring hill grass under foothill and valley oaks, not the slice’s gold', () => {
    expect(table.zones).toHaveLength(1);
    const { recipe: r } = table.zones[0]!;
    expect(r.id).toBe('east-bay-oaks');
    expect(r.ground).toBe('springGrass');
    expect(Object.keys(r.trees.mix).sort()).toEqual(['foothillOak', 'grayPine', 'valleyOak']);
    expect(r.backdrop).toBe('hills');
  });
});

describe('the backdrop share', () => {
  const t = makeTable(
    [
      { from: 0, to: 100, recipe: recipe('v', { backdrop: 'valley' }) },
      { from: 100, to: 200, recipe: recipe('h', { backdrop: 'hills' }) },
    ],
    60,
  );
  it('is none in a valley zone, all in a hills zone, and half on the boundary', () => {
    expect(hillsShare(t, 20)).toBe(0);
    expect(hillsShare(t, 180)).toBe(1);
    expect(hillsShare(t, 100)).toBeCloseTo(0.5, 6);
  });
});

describe('the zones of a circuit', () => {
  const round = makeTable(table.zones, 60, true);
  const w = (s: number): Record<string, number> =>
    Object.fromEntries(zoneWeights(round, s).map((z) => [z.zone.recipe.id, z.weight]));

  it('blend across the join: the last zone gives way to the first over the blend distance', () => {
    expect(w(0)['a']).toBeCloseTo(0.5, 6);
    expect(w(0)['c']).toBeCloseTo(0.5, 6);
    expect(w(400)).toEqual(w(0));
    expect(w(390)['a']!).toBeGreaterThan(0);
    expect(w(390)['a']!).toBeLessThan(0.5);
    expect(w(10)['c']!).toBeGreaterThan(0);
    expect(w(10)['c']!).toBeLessThan(0.5);
    expect(w(31)['c']).toBeUndefined();
    expect(w(369)['a']).toBeUndefined();
  });

  it('still sum to one everywhere, and an open table is as it was', () => {
    for (let s = 0; s <= 400; s += 0.5) {
      const ws = zoneWeights(round, s);
      expect(ws.reduce((t, z) => t + z.weight, 0)).toBeCloseTo(1, 9);
      for (const z of ws) expect(z.weight).toBeGreaterThan(0);
    }
    expect(zoneWeights(table, 0)).toEqual([{ zone: table.zones[0], weight: 1 }]);
    expect(zoneWeights(table, 400)).toEqual([{ zone: table.zones[2], weight: 1 }]);
  });
});
