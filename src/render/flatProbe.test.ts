import { describe, expect, it } from 'vitest';
import { loadTrack } from '../track';
import { FLAT_PROBED, flatProbeItems } from './flatProbe';
import { probeItems } from './personLod';
import { planRoadside } from './roadside';
import { withRunOut } from './runout';
import { sceneryFor } from './sceneryRecipes';
import { createTerrainField } from './terrainField';
import { farLimit, FLICKER_KINDS } from '../../scripts/lib/popout.mjs';

const track = withRunOut(loadTrack('winters'));
const plan = planRoadside(track, createTerrainField(track), sceneryFor(track.course), 1.5);
const items = flatProbeItems(plan.placements);

describe('what the pop-out probe follows besides the crowds', () => {
  it('follows the signs, posts, ranch gear, stand, barns, mast, towers and boulders of the road, each by kind', () => {
    const kinds = new Set(items.map((i) => i.kind));
    for (const k of ['signs', 'posts', 'ranch', 'stand', 'barns', 'mast', 'tower', 'boulders'])
      expect(kinds.has(k), k).toBe(true);
    for (const i of items) {
      expect(i.height).toBeGreaterThan(0.1);
      expect(i.id).toMatch(/^[a-z]+@/);
    }
    expect(Object.keys(FLAT_PROBED).length).toBeGreaterThan(20);
  });

  it('gives every item a unique id and the place it stands', () => {
    expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
    const mast = items.find((i) => i.kind === 'mast')!;
    expect(mast.height).toBeGreaterThan(55);
  });

  it('follows the cattle and the mailboxes among the smooth figures', () => {
    const m = (e: number[]) => ({ elements: e });
    const e = new Array(16).fill(0);
    e[0] = e[5] = e[10] = e[15] = 1;
    const got = probeItems([
      { tag: 'cattle', matrix: m(e) },
      { tag: 'mailboxes', matrix: m(e) },
    ]);
    expect(got.map((g) => g.kind)).toEqual(['cattle', 'mailboxes']);
  });

  it('has a far-but-tall limit for each new kind, bigger for the tall ones, and cattle may not flicker', () => {
    const limits = {
      cattle: 36,
      mailboxes: 40,
      signs: 70,
      posts: 30,
      ranch: 40,
      stand: 60,
      barns: 90,
      mast: 220,
      tower: 160,
      boulders: 70,
    };
    for (const [k, px] of Object.entries(limits)) expect(farLimit(k), k).toBe(px);
    expect(farLimit('mast')).toBeGreaterThan(farLimit('tower'));
    expect(farLimit('tower')).toBeGreaterThan(farLimit('buildings'));
    expect(farLimit('cattle')).toBeLessThan(farLimit('buildings'));
    expect(FLICKER_KINDS).toContain('cattle');
  });
});
