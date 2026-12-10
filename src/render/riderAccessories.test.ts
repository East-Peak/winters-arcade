import { expect, it } from 'vitest';
import { appearanceFor, appearanceForField } from './riderAppearance';
it('balances four glasses items and mustaches in arbitrary twelve rider fields', () => {
  for (let seed = 0; seed < 100; seed++) {
    const ids = Array.from({ length: 12 }, (_, i) => `${seed}/r${i}`);
    const looks = [...appearanceForField(ids).values()];
    expect(
      new Set(looks.filter((l) => l.glasses !== 'none').map((l) => l.glasses)).size,
    ).toBeGreaterThanOrEqual(3);
    expect(looks.some((l) => l.facialHair === 'chevron' || l.facialHair === 'handlebar')).toBe(
      true,
    );
    expect(new Set(looks.map((l) => JSON.stringify(l))).size).toBe(12);
  }
});
it('hashes approximately 10% bare eyes, 15% mustaches and 30% facial hair', () => {
  const ls = Array.from({ length: 10000 }, (_, i) => appearanceFor(`sample-${i}`));
  const rate = (p: (l: (typeof ls)[number]) => boolean) => ls.filter(p).length / ls.length;
  expect(rate((l) => l.glasses === 'none')).toBeGreaterThan(0.08);
  expect(rate((l) => l.glasses === 'none')).toBeLessThan(0.12);
  expect(rate((l) => l.facialHair === 'chevron' || l.facialHair === 'handlebar')).toBeGreaterThan(
    0.13,
  );
  expect(rate((l) => l.facialHair === 'chevron' || l.facialHair === 'handlebar')).toBeLessThan(
    0.17,
  );
  expect(rate((l) => l.facialHair !== 'none')).toBeGreaterThan(0.27);
  expect(rate((l) => l.facialHair !== 'none')).toBeLessThan(0.33);
});

it('keeps shared mustaches forward of the lip and below lenses, with distinct outlines', async () => {
  const { mustache, eyewear } = await import('./faceAccessories');
  const shapes = [];
  for (const kind of ['chevron', 'handlebar'] as const) {
    const g = mustache(kind, 0x332211).build(),
      p = g.getAttribute('position');
    g.computeBoundingBox();
    expect(g.boundingBox!.max.y).toBeLessThan(-0.025);
    for (let i = 0; i < p.count; i++) expect(p.getZ(i)).toBeLessThan(-0.079);
    shapes.push(Array.from(p.array));
    for (const style of ['shield', 'sport', 'rimless', 'retro'] as const) {
      const lens = eyewear(style, 0xffffff, 0).build();
      lens.computeBoundingBox();
      expect(lens.boundingBox!.min.y - g.boundingBox!.max.y).toBeGreaterThan(0.015);
    }
  }
  expect(shapes[0]).not.toEqual(shapes[1]);
});
it('offers every eyewear style and both mustaches in roadside looks with mostly bare eyes', async () => {
  const { lookOf } = await import('./personBody');
  const looks = Array.from({ length: 120 }, (_, i) => lookOf(i));
  expect(new Set(looks.map((l) => l.glasses)).size).toBe(5);
  expect(looks.filter((l) => l.glasses === 'none').length).toBeGreaterThan(60);
  expect(looks.some((l) => l.facialHair === 'chevron')).toBe(true);
  expect(looks.some((l) => l.facialHair === 'handlebar')).toBe(true);
});
it('catalogs eight close faces and staggered two rows of riders', async () => {
  const { MODEL_ENTRIES, viewsFor } = await import('./modelSheetPlan');
  const { buildSheetModel } = await import('./modelSheetModels');
  const faces = MODEL_ENTRIES.find((e) => e.id === 'faces');
  expect(faces).toBeDefined();
  expect(buildSheetModel(faces!).children).toHaveLength(8);
  const variety = buildSheetModel(MODEL_ENTRIES.find((e) => e.id === 'variety')!);
  expect(new Set(variety.children.map((n) => n.position.z)).size).toBe(2);
  const views = viewsFor(MODEL_ENTRIES.find((e) => e.id === 'racer-near-hoods-0')!);
  expect(views).toEqual(expect.arrayContaining(['hip-profile', 'hands-left', 'hands-right']));
});
it('repairs an entirely bare-eyed twelve-rider hash clump', () => {
  const ids = [6, 8, 11, 22, 24, 33, 39, 48, 53, 59, 68, 101].map((i) => `all-bare-${i}`);
  expect(
    new Set(
      [...appearanceForField(ids).values()]
        .filter((l) => l.glasses !== 'none')
        .map((l) => l.glasses),
    ).size,
  ).toBeGreaterThanOrEqual(3);
});
it('keeps palette identity when repairing only the active field accessories', () => {
  const pool = Array.from({ length: 20 }, (_, i) => `pool-${i}`),
    base = appearanceForField(pool);
  const field = appearanceForField(pool.slice(3, 15), base);
  for (const [id, look] of field)
    for (const key of ['skin', 'hair', 'hairShape', 'helmet', 'sock', 'shoe'] as const)
      expect(look[key]).toEqual(base.get(id)![key]);
});
it('shows riders at least 220px tall and separates side-view wheel silhouettes', async () => {
  const { MODEL_ENTRIES, MODEL_CAMERAS, frameModel } = await import('./modelSheetPlan');
  const { buildSheetModel, measureModel, arrangeSheetModel } = await import('./modelSheetModels');
  const { Vector3 } = await import('three');
  const entry = MODEL_ENTRIES.find((e) => e.id === 'variety')!,
    model = buildSheetModel(entry);
  for (const id of ['front', 'front-three-quarter']) {
    arrangeSheetModel(model, entry, id);
    const direction = MODEL_CAMERAS.find((c) => c.id === id)!.direction;
    const fit = frameModel(measureModel(model).bounds, direction, 1100 / 850);
    const back = new Vector3(...direction).normalize(),
      right = fit.up.clone().cross(back).normalize(),
      up = back.clone().cross(right).normalize();
    for (const rider of model.children) {
      const b = measureModel(rider).bounds;
      const ps = [];
      for (const x of [b.min.x, b.max.x])
        for (const y of [b.min.y, b.max.y])
          for (const z of [b.min.z, b.max.z]) ps.push(new Vector3(x, y, z).dot(up));
      expect(
        ((Math.max(...ps) - Math.min(...ps)) * 850) / (2 * fit.halfHeight),
      ).toBeGreaterThanOrEqual(220);
    }
  }
  arrangeSheetModel(model, entry, 'right');
  const boxes = model.children.map((r) => measureModel(r).bounds).sort((a, b) => a.min.z - b.min.z);
  for (let i = 1; i < boxes.length; i++)
    expect(boxes[i]!.min.z).toBeGreaterThan(boxes[i - 1]!.max.z);
});
it('keeps a mixed far pack fixed in topology and within triangle/draw limits', async () => {
  const { createRider } = await import('./actors');
  const { farParts, FarPack } = await import('./riderFar');
  const { material } = await import('./riderRound');
  const { measureModel } = await import('./modelSheetModels');
  const { mergeStatic } = await import('./mergeStatic');
  const { Mesh } = await import('three');
  const actors = ['none', 'shield', 'sport', 'rimless', 'retro'].map((glasses, i) =>
    createRider(0, false, 'round', 0.5, {
      ...appearanceFor(`budget-${i}`),
      glasses: glasses as import('./riderAppearance').GlassesStyle,
      facialHair: i % 2 ? 'handlebar' : 'chevron',
    }),
  );
  const topology = farParts(actors[0]!).map((p) => Array.from(p.geometry.index!.array));
  for (const a of actors) {
    expect(measureModel(a.lean).triangles).toBeLessThanOrEqual(5722 * 1.04);
    expect(farParts(a).reduce((s, p) => s + p.geometry.index!.count / 3, 0)).toBeLessThanOrEqual(
      1094 * 1.02,
    );
    expect(farParts(a).map((p) => Array.from(p.geometry.index!.array))).toEqual(topology);
    mergeStatic(a.lean);
    let calls = 0;
    a.lean.traverse((n) => {
      if (n instanceof Mesh) calls++;
    });
    expect(calls).toBeLessThanOrEqual(26);
  }
  const pack = new FarPack(5, material(0.5));
  expect(() => pack.draw(actors)).not.toThrow();
  expect(() => pack.draw([...actors].reverse())).not.toThrow();
});
it('keeps new appearance modules isolated from simulation and random generators', async () => {
  const { readFileSync } = await import('node:fs');
  for (const name of ['riderAppearance', 'faceAccessories']) {
    const source = readFileSync(new URL(`./${name}.ts`, import.meta.url), 'utf8');
    expect(source).not.toMatch(/(?:from|import\s*\()\s*['"].*(?:sim|game|track)/);
    expect(source).not.toMatch(/Math\.random|\brng\b/);
  }
});
it('shows both mustache shapes as the frontmost hair surface from front and both quarters', async () => {
  const { createRider } = await import('./actors');
  const { Color, Vector3, Raycaster } = await import('three');
  for (const facialHair of ['chevron', 'handlebar'] as const)
    for (const glasses of ['shield', 'sport', 'rimless', 'retro'] as const) {
      const look = { ...appearanceFor('visibility'), glasses, facialHair, hair: 0x35251e };
      const actor = createRider(0, false, 'round', 0.5, look);
      actor.root.updateMatrixWorld(true);
      const head = actor.joints!.head;
      for (const side of [-1, 0, 1]) {
        const target = head.localToWorld(new Vector3(side < 0 ? -0.025 : 0.025, -0.044, -0.1));
        const origin = head.localToWorld(new Vector3(side * 0.5, 0.02, -1));
        const hits = new Raycaster(origin, target.clone().sub(origin).normalize()).intersectObjects(
          head.children,
          true,
        );
        expect(hits[0]!.object.name).toBe('head');
        const mesh = hits[0]!.object as import('three').Mesh;
        const color = mesh.geometry.getAttribute('color'),
          i = hits[0]!.face!.a,
          expected = new Color(look.hair);
        expect(color.getX(i)).toBeCloseTo(expected.r, 5);
        expect(color.getY(i)).toBeCloseTo(expected.g, 5);
        expect(color.getZ(i)).toBeCloseTo(expected.b, 5);
      }
    }
});
it('draws eyes on riders who wear no glasses', async () => {
  const { headLump, rigFor } = await import('./riderRound');
  const { Color } = await import('three');
  const rig = rigFor(0.5);
  rig.appearance = { ...appearanceFor('eyes'), glasses: 'none' };
  const g = headLump({ jersey: 0, helmet: 0, shorts: 0 }, rig).build(),
    p = g.getAttribute('position'),
    c = g.getAttribute('color'),
    eye = new Color(0x2a2018);
  let eyes = 0;
  for (let i = 0; i < p.count; i++)
    if (
      p.getY(i) > 0.015 &&
      p.getY(i) < 0.045 &&
      p.getZ(i) < -0.08 &&
      Math.abs(c.getX(i) - eye.r) < 1e-5
    )
      eyes++;
  expect(eyes).toBeGreaterThan(8);
});

it('keeps all eight selected faces above the floor and visible in profile', async () => {
  const { buildSheetModel, measureModel, arrangeSheetModel } = await import('./modelSheetModels');
  const { viewsFor } = await import('./modelSheetPlan');
  const entry = { id: 'faces', kind: 'faces' } as const;
  const root = buildSheetModel(entry);
  expect(viewsFor(entry)).toContain('right');
  for (const view of viewsFor(entry)) {
    arrangeSheetModel(root, entry, view);
    for (const head of root.children) expect(measureModel(head).bounds.min.y).toBeGreaterThan(0.02);
  }
  const looks = root.children.map((h) => appearanceFor(h.name));
  expect(new Set(looks.map((l) => l.glasses)).size).toBe(5);
  expect(new Set(looks.map((l) => l.facialHair))).toEqual(
    new Set(['none', 'chevron', 'handlebar', 'beard', 'stubble']),
  );
});
it('gives the mustache a readable 18 mm band under the nose', async () => {
  const { mustache } = await import('./faceAccessories');
  for (const kind of ['chevron', 'handlebar'] as const) {
    const p = mustache(kind, 0x191719).build().getAttribute('position');
    const ys = Array.from({ length: p.count }, (_, i) => i)
      .filter((i) => Math.abs(p.getX(i)) < 1e-6)
      .map((i) => p.getY(i));
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThanOrEqual(0.0179);
  }
});
it('seats the paired bridge against a raised nose instead of empty space', async () => {
  const { headLump, rigFor, material } = await import('./riderRound');
  const { Mesh, Raycaster, Vector3 } = await import('three');
  const head = new Mesh(
    headLump({ jersey: 0, shorts: 0, helmet: 0 }, rigFor(0.5)).build(),
    material(0.5),
  );
  const hits = new Raycaster(new Vector3(0, 0.035, -1), new Vector3(0, 0, 1)).intersectObject(head);
  expect(hits[0]!.point.z).toBeLessThanOrEqual(-0.101);
});

it('keeps blond and gray mustaches dark enough to read as facial hair', async () => {
  const { mustache } = await import('./faceAccessories');
  for (const hair of [0xc7a15c, 0xaaa7a0]) {
    const colors = mustache('chevron', hair).build().getAttribute('color');
    for (let i = 0; i < colors.count; i++)
      expect(Math.max(colors.getX(i), colors.getY(i), colors.getZ(i))).toBeLessThanOrEqual(
        0.130001,
      );
  }
});
