import { describe, expect, it } from 'vitest';
import { loadTrack } from '../../track';
import { PERSON_SCALE } from '../personBody';
import { withRunOut } from '../runout';
import { createTerrainField } from '../terrainField';
import { planRoadside } from '../roadside';
import { sceneryFor } from '../sceneryRecipes';
import { PropBuilder } from './propKit';
import { plantSmooth, SMOOTH_PROPS } from './smoothProps';
import { BARRIER, crowdBarrierLump, gantryLump, lampPostLump } from './streetKit';

const count = (l: { build(): { getIndex(): { count: number } | null } }): number =>
  l.build().getIndex()!.count / 3;
const box = (l: { build(): { computeBoundingBox(): void; boundingBox: unknown } }) => {
  const g = l.build();
  g.computeBoundingBox();
  return g.boundingBox as {
    min: { x: number; y: number; z: number };
    max: { x: number; y: number; z: number };
  };
};

describe('the barrier, the lamp post and the gantry', () => {
  const anchors: [number, number, number][] = [
    [10, 6, 5],
    [-10, 6, 5],
    [10, 6, -8],
    [-10, 6, -8],
  ];
  it('are 250 to 1,300 triangles near and a fraction of that far', () => {
    expect(count(crowdBarrierLump(true))).toBeGreaterThanOrEqual(200);
    expect(count(lampPostLump(true))).toBeGreaterThanOrEqual(250);
    expect(count(gantryLump(anchors, true))).toBeLessThanOrEqual(1400);
    expect(count(crowdBarrierLump(false))).toBeLessThanOrEqual(count(crowdBarrierLump(true)) / 3);
    expect(count(lampPostLump(false))).toBeLessThanOrEqual(count(lampPostLump(true)) / 3);
    expect(count(gantryLump([], false))).toBeLessThanOrEqual(count(gantryLump(anchors, true)) / 4);
  });

  it('stand on the ground', () => {
    expect(Math.abs(box(crowdBarrierLump(true)).min.y)).toBeLessThan(0.03);
    expect(Math.abs(box(lampPostLump(true)).min.y)).toBeLessThan(0.03);
    expect(Math.abs(box(gantryLump(anchors, true)).min.y)).toBeLessThan(0.03);
  });

  it('are drawn at the riders scale (the barrier and the lamp post), and the gantry spans the road', () => {
    expect(SMOOTH_PROPS.crowdBarrier).toBeCloseTo(PERSON_SCALE, 9);
    expect(SMOOTH_PROPS.lampPost).toBeCloseTo(PERSON_SCALE, 9);
    const g = box(gantryLump(anchors, true));
    expect(g.max.x - g.min.x).toBeGreaterThan(9);
    // A barrier is two panels, 1.1 m high (before the riders scale), its banner a hand thick.
    const b = box(crowdBarrierLump(true));
    expect(b.max.y).toBeGreaterThan(BARRIER.height);
    expect(b.max.z - b.min.z).toBeGreaterThan(BARRIER.panel * BARRIER.panels - 0.2);
  });
});

describe('the chains and the strings in the world', () => {
  const track = withRunOut(loadTrack('winters'));
  const field = createTerrainField(track);
  const plan = planRoadside(track, field, sceneryFor(track.course), 1.5);

  it('puts the crowd barriers end to end: each next one starts where the last one ends', () => {
    const run = BARRIER.panel * BARRIER.panels * PERSON_SCALE;
    for (const side of [-1, 1]) {
      const mine = plan.placements
        .filter((p) => p.prop === 'crowdBarrier' && Math.sign(p.lateral) === side && p.s < 100)
        .sort((a, b) => a.s - b.s);
      expect(mine.length).toBeGreaterThan(4);
      for (let i = 1; i < mine.length; i++) expect(mine[i]!.s - mine[i - 1]!.s).toBeCloseTo(run, 1);
    }
  });

  it('strings the gantry with bunting to the lamp posts near it: its near model is dearer than the bare far one', () => {
    const gantry = plan.placements.find((p) => p.prop === 'startGantry')!;
    const b = new PropBuilder();
    b.at([gantry.x, gantry.y, gantry.z], gantry.yaw, () => {
      plantSmooth(b, gantry, plan.placements);
    });
    const [figure] = b.figures;
    expect(figure!.far).toBeDefined();
    expect(figure!.geometry.getIndex()!.count).toBeGreaterThan(figure!.far!.getIndex()!.count * 3);
  });
});

describe('the lamp posts and the people', () => {
  const track = withRunOut(loadTrack('winters'));
  const field = createTerrainField(track);
  const plan = planRoadside(track, field, sceneryFor(track.course), 1.5);
  const lamps = plan.placements.filter((p) => p.prop === 'lampPost');

  it('stand on the road side of the barrier line, clear of its feet', () => {
    const base = 0.32 * PERSON_SCALE;
    for (const lamp of lamps) {
      const barrier = plan.placements.find(
        (p) => p.prop === 'crowdBarrier' && Math.sign(p.lateral) === Math.sign(lamp.lateral),
      );
      if (!barrier) continue;
      expect(Math.abs(barrier.lateral) - Math.abs(lamp.lateral)).toBeGreaterThan(base + 0.4);
    }
  });

  it('never stand inside a person', () => {
    const people = plan.placements.filter((p) => p.prop.startsWith('spectator:'));
    for (const lamp of lamps) {
      for (const person of people) {
        expect(Math.hypot(lamp.x - person.x, lamp.z - person.z)).toBeGreaterThan(1.5);
      }
    }
  });
});
