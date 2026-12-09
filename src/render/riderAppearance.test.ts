import { readFileSync } from 'node:fs';
import { Color, Mesh, MeshLambertMaterial, MeshToonMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import {
  appearanceHash,
  appearanceForField,
  appearanceFor,
  SKIN_TONES,
  HAIR_COLORS,
  CAST_WEIGHTS,
} from './riderAppearance';
import { createRider } from './actors';
import { farParts, FarPack, FAR_TRIANGLE_LIMIT } from './riderFar';
import { mergeStatic } from './mergeStatic';
import { buildSheetModel, measureModel } from './modelSheetModels';
import { MODEL_ENTRIES } from './modelSheetPlan';
import { lookOf } from './personBody';
import { material } from './riderRound';
import { fieldPlan } from '../game/field';

const ids = Array.from({ length: 12 }, (_, i) => `rider-${i}`);
describe('render-only racer appearance', () => {
  it('hashes identity repeatably and balances independently of roster order', () => {
    expect(appearanceFor('player')).toEqual(appearanceFor('player'));
    expect(appearanceFor('player')).not.toEqual(appearanceFor('rival'));
    const a = appearanceForField(ids);
    const b = appearanceForField([...ids].reverse());
    for (const id of ids) expect(a.get(id)).toEqual(b.get(id));
  });
  it('keeps at least two skin tones in twelve-rider fields', () => {
    for (let seed = 0; seed < 100; seed++) {
      const field = [...appearanceForField(ids.map((id) => `${seed}/${id}`)).values()];
      expect(new Set(field.map((look) => look.skin)).size).toBeGreaterThanOrEqual(2);
    }
  });
  it('matches tunable skin and hair shares in the roster and 10,000 hashed identities', () => {
    const samples = [
      [...appearanceForField(fieldPlan(20).map((r) => r.id)).values()],
      Array.from({ length: 10000 }, (_, i) => appearanceFor(`sample-${i}`)),
      Array.from({ length: 10000 }, (_, i) => lookOf(i)),
    ];
    for (const looks of samples) {
      for (const [key, palette] of [
        ['skin', SKIN_TONES],
        ['hair', HAIR_COLORS],
      ] as const) {
        expect(CAST_WEIGHTS[key].reduce((a, b) => a + b, 0)).toBe(100);
        palette.forEach((color, i) => {
          const share = (looks.filter((l) => l[key] === color).length / looks.length) * 100;
          expect(Math.abs(share - CAST_WEIGHTS[key][i]!)).toBeLessThanOrEqual(3);
        });
      }
      for (const [indices, target] of [
        [[0, 1, 2], 75],
        [[3, 4], 15],
        [[5, 6, 7], 10],
      ] as const) {
        const share =
          (looks.filter((l) => indices.some((i) => l.skin === SKIN_TONES[i])).length /
            looks.length) *
          100;
        expect(Math.abs(share - target)).toBeLessThanOrEqual(3);
      }
    }
  });
  it('shares the palette with roadside look variants and keeps roughly 30% facial hair', () => {
    expect(SKIN_TONES).toHaveLength(8);
    expect(HAIR_COLORS).toHaveLength(6);
    const looks = Array.from({ length: 1000 }, (_, i) => appearanceFor(`person-${i}`));
    const beards = looks.filter((look) => look.facialHair !== 'none').length;
    expect(beards).toBeGreaterThan(250);
    expect(beards).toBeLessThan(350);
    for (let i = 0; i < 24; i++) {
      expect(SKIN_TONES).toContain(lookOf(i).skin);
      expect(HAIR_COLORS).toContain(lookOf(i).hair);
    }
  });
  it('does not import simulation, game state or random generators', () => {
    const source = readFileSync(new URL('./riderAppearance.ts', import.meta.url), 'utf8');
    expect(source).not.toMatch(/(?:from|import\s*\()\s*['"].*(?:sim|game|track)/);
    expect(source).not.toMatch(/Math\.random|\brng\b/);
    const main = readFileSync(new URL('../main.ts', import.meta.url), 'utf8');
    expect(main).toContain('riderAppearances:');
  });
  it('keeps near draw calls/materials and far triangle budget across all looks', () => {
    const baseline = createRider(0, false, 'round', 0.5);
    mergeStatic(baseline.root);
    const meshes = (actor: typeof baseline) => {
      const out: Mesh[] = [];
      actor.lean.traverse((n) => {
        if (n instanceof Mesh) out.push(n);
      });
      return out;
    };
    const count = meshes(baseline).length;
    const materials = new Set(meshes(baseline).map((m) => m.material));
    for (const look of appearanceForField(ids).values()) {
      const actor = createRider(0, false, 'round', 0.5, look);
      expect(actor.rig!.skin).toBe(look.skin);
      mergeStatic(actor.root);
      expect(meshes(actor)).toHaveLength(count);
      for (const mesh of meshes(actor))
        if (
          mesh.material instanceof MeshLambertMaterial ||
          mesh.material instanceof MeshToonMaterial
        )
          expect(materials.has(mesh.material)).toBe(true);
      const near = measureModel(actor.lean).triangles;
      expect(near).toBeLessThanOrEqual(measureModel(baseline.lean).triangles + 48);
      const far = farParts(actor).reduce(
        (sum, p) =>
          sum + (p.geometry.index?.count ?? p.geometry.getAttribute('position').count) / 3,
        0,
      );
      expect(far).toBeLessThanOrEqual(FAR_TRIANGLE_LIMIT);
    }
  });
  it('catalogs a single variety sheet with twelve side-by-side riders', () => {
    const entry = MODEL_ENTRIES.find((e) => e.id === 'variety');
    expect(entry).toBeDefined();
    const sheet = buildSheetModel(entry!);
    expect(sheet.children).toHaveLength(12);
    expect(new Set(sheet.children.map((n) => n.position.x)).size).toBe(12);
  });
});

it('keeps fixed far topology and batches mixed hair shapes in both orders', () => {
  const actors = [
    undefined,
    ...(['short', 'bun', 'none'] as const).map((hairShape) => ({
      ...appearanceFor('test'),
      hairShape,
    })),
  ].map((look) => createRider(0, false, 'round', 0.5, look));
  const topology = (actor: (typeof actors)[number]) =>
    farParts(actor).map((p) => ({
      vertices: p.geometry.getAttribute('position').count,
      indices: Array.from(p.geometry.index!.array),
    }));
  for (const actor of actors) expect(topology(actor)).toEqual(topology(actors[0]!));
  for (const order of [actors, [...actors].reverse()]) {
    const pack = new FarPack(4, material(0.5));
    expect(() => pack.draw(order)).not.toThrow();
    expect(() => pack.draw([...order].reverse())).not.toThrow();
    expect(
      Array.from(pack.mesh.geometry.getAttribute('position').array).every(Number.isFinite),
    ).toBe(true);
  }
});
it('keeps every canonical twelve-person subset from being all one tone', () => {
  const looks = appearanceForField(fieldPlan(20).map((r) => r.id));
  for (const tone of SKIN_TONES)
    expect([...looks.values()].filter((l) => l.skin === tone).length).toBeLessThan(12);
  for (const size of [6, 12, 20])
    for (const r of fieldPlan(size)) expect(looks.get(r.id)).toBeDefined();
});

it('pins portable hash vectors including a UTF-16 surrogate pair', () => {
  expect(appearanceHash('you')).toBe(1354289308);
  expect(appearanceHash('rider/🚲')).toBe(3447311383);
});
it('uses the same weighted identity picks for roadside skin and hair', () => {
  for (let shirt = 0; shirt < 100; shirt++) {
    const look = lookOf(shirt);
    const expected = appearanceFor(`fan-${shirt}`);
    expect(look.skin).toBe(expected.skin);
    expect(look.hair).toBe(expected.hair);
  }
});
it('keeps cached limb colors separate and consistent at both LODs', () => {
  for (const skin of [SKIN_TONES[0], SKIN_TONES[7]]) {
    const look = { ...appearanceFor('cache'), skin };
    const actor = createRider(0, false, 'round', 0.5, look);
    const colors = (geometry: import('three').BufferGeometry) => {
      const c = geometry.getAttribute('color');
      return new Set(
        Array.from({ length: c.count }, (_, i) => new Color().fromBufferAttribute(c, i).getHex()),
      );
    };
    for (const arm of actor.joints!.foreArms)
      expect(colors((arm as Mesh).geometry)).toContain(skin);
    for (const knee of actor.joints!.knees)
      expect(colors((knee.children[0] as Mesh).geometry)).toContain(look.sock);
    for (const ankle of actor.joints!.ankles)
      expect(colors((ankle.children[0] as Mesh).geometry)).toContain(look.shoe);
    const parts = farParts(actor);
    for (const arm of actor.joints!.foreArms)
      expect(colors(parts.find((p) => p.node === arm)!.geometry)).toContain(skin);
    for (const knee of actor.joints!.knees)
      expect(colors(parts.find((p) => p.node === knee)!.geometry)).toContain(look.sock);
    for (const ankle of actor.joints!.ankles)
      expect(colors(parts.find((p) => p.node === ankle)!.geometry)).toContain(look.shoe);
  }
});
