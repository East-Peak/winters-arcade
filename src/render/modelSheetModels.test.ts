import { expect, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { MODEL_ENTRIES } from './modelSheetPlan';
import { buildSheetModel, measureModel } from './modelSheetModels';

it('builds every inspection entry through production builders with finite measurable bounds', () => {
  const rows = MODEL_ENTRIES.map((entry) => {
    const model = buildSheetModel(entry);
    const { triangles, size, min, max } = measureModel(model);
    const measured = { triangles, size, min, max };
    expect(measured.triangles, entry.id).toBeGreaterThan(0);
    expect([...measured.min, ...measured.max].every(Number.isFinite), entry.id).toBe(true);
    return { ...entry, ...measured };
  });
  // Optional audit artifact, no assertions about model appearance or desired proportions.
  if (process.env.MODEL_MEASURE_OUT)
    writeFileSync(process.env.MODEL_MEASURE_OUT, JSON.stringify(rows, null, 2));
});

it('measures transformed vertices rather than inflated rotated local boxes', async () => {
  const { BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial } =
    await import('three');
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
  const root = new Group();
  const mesh = new Mesh(g, new MeshBasicMaterial());
  mesh.rotation.z = Math.PI / 4;
  root.add(mesh);
  const hidden = new Mesh(g, new MeshBasicMaterial());
  hidden.position.x = 100;
  hidden.visible = false;
  root.add(hidden);
  const result = measureModel(root);
  expect(result.max[1]).toBeCloseTo(Math.SQRT1_2);
  expect(result.triangles).toBe(1);
});

it('can export contact measurements without judging their appearance', async () => {
  if (!process.env.MODEL_MEASURE_OUT) return;
  const { createRider } = await import('./actors');
  const { BIKE, GRIPS } = await import('./riderRound');
  const { Mesh, Ray, Vector3 } = await import('three');
  const actor = createRider(0, false, 'round', 0.5);
  const samples = [];
  // Vertical line through the pedal center: actual triangle surfaces, not bounding boxes.
  const hitsAt = (root: import('three').Object3D, x: number, z: number) => {
    const ray = new Ray(new Vector3(x, 10, z), new Vector3(0, -1, 0));
    const hits: number[] = [];
    root.traverseVisible((node) => {
      if (!(node instanceof Mesh)) return;
      const g = node.geometry,
        p = g.getAttribute('position');
      const vertex = (i: number) =>
        new Vector3()
          .fromBufferAttribute(p, g.index ? g.index.getX(i) : i)
          .applyMatrix4(node.matrixWorld);
      for (let i = 0; i < (g.index?.count ?? p.count); i += 3) {
        const hit = ray.intersectTriangle(
          vertex(i),
          vertex(i + 1),
          vertex(i + 2),
          false,
          new Vector3(),
        );
        if (hit) hits.push(hit.y);
      }
    });
    return hits.length ? { min: Math.min(...hits), max: Math.max(...hits) } : null;
  };
  for (const grip of ['hoods', 'drops'] as const)
    for (const crank of [0, 120, 240]) {
      actor.pedal!((crank * Math.PI) / 180, { effort: 'cruising', windUp: false, lean: 0, grip });
      actor.root.updateWorldMatrix(true, true);
      const joints = actor.joints!;
      const contacts = joints.pedals.map((pedal, i) => {
        const center = pedal.getWorldPosition(new Vector3());
        const shoe = hitsAt(joints.ankles[i]!, center.x, center.z);
        const platform = hitsAt(pedal, center.x, center.z);
        return {
          shoe,
          pedal: platform,
          clearance: shoe && platform ? shoe.min - platform.max : null,
        };
      });
      const hands = joints.hands.map((hand, i) => {
        const target = new Vector3(...GRIPS[grip]).multiplyScalar(actor.rig!.bike);
        target.x *= i === 0 ? -1 : 1;
        actor.lean.localToWorld(target);
        return hand.getWorldPosition(new Vector3()).distanceTo(target);
      });
      samples.push({ grip, crank, contacts, hands });
    }
  const named = ['fork crown', 'derailleur', 'cassette', 'frame'].map((name) => ({
    name,
    ...measureModel(actor.lean.getObjectByName(name)!),
  }));
  const scale = actor.lean.scale.x * actor.rig!.bike;
  writeFileSync(
    `${process.env.MODEL_MEASURE_OUT}.contacts.json`,
    JSON.stringify({ samples, named, bikeScale: scale, BIKE }, null, 2),
  );
});

it('uses production wheel visibility for each inspection camera', async () => {
  const { OrthographicCamera } = await import('three');
  const { faceSheetCamera } = await import('./modelSheetModels');
  for (const entry of [MODEL_ENTRIES[0]!, MODEL_ENTRIES.find((m) => m.id === 'wheels')!]) {
    const model = buildSheetModel(entry);
    const camera = new OrthographicCamera();
    camera.position.set(10, 2, 0);
    faceSheetCamera(model, camera);
    const side = measureModel(model).triangles;
    camera.position.set(0, 2, -10);
    faceSheetCamera(model, camera);
    expect(measureModel(model).triangles).toBe(side - 80);
    camera.position.set(10, 2, 0);
    faceSheetCamera(model, camera);
    expect(measureModel(model).triangles).toBe(side);
  }
});
