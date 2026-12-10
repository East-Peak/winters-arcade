import { rigFor } from './riderRound';
import { Box3, BufferAttribute, Mesh, Vector3 } from 'three';
import { writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { createRoundMoto } from './motoRound';

it('has an elongated full-face profile, upper-front visor, and flat collar contact', () => {
  const moto = createRoundMoto(0.5);
  const helmet = moto.ref.getObjectByName('ref') as Mesh;
  const p = helmet.geometry.getAttribute('position');
  const c = helmet.geometry.getAttribute('color');
  const box = new Box3().setFromBufferAttribute(p as BufferAttribute);
  const size = box.getSize(new Vector3());
  expect(size.z / size.x).toBeGreaterThanOrEqual(1.27);
  expect(size.z / size.x).toBeLessThanOrEqual(1.37);
  const visor = new Box3();
  for (let i = 0; i < p.count; i++) {
    if (c.getX(i) < 0.006 && c.getY(i) < 0.006 && p.getY(i) > size.y * 0.4)
      visor.expandByPoint(new Vector3().fromBufferAttribute(p, i));
  }
  expect(visor.isEmpty()).toBe(false);
  expect(visor.getCenter(new Vector3()).y / size.y).toBeGreaterThan(0.65);
  expect(visor.max.z).toBeLessThan(0.01);
  expect(Math.abs(box.min.y)).toBeLessThan(1e-6);
  const driver = moto.lean.getObjectByName('driver') as Mesh;
  const body = new Box3().setFromBufferAttribute(
    driver.geometry.getAttribute('position') as BufferAttribute,
  );
  expect(Math.abs(body.max.y - moto.ref.position.y)).toBeLessThan(1e-6);
  expect(helmet.geometry.index!.count / 3).toBeLessThan(400);
  if (process.env.MODEL_MEASURE_OUT)
    writeFileSync(
      `${process.env.MODEL_MEASURE_OUT}.helmet.json`,
      JSON.stringify(
        {
          size: size.toArray(),
          ratio: size.z / size.x,
          visorFraction: visor.getCenter(new Vector3()).y / size.y,
          collarGap: box.min.y + moto.ref.position.y - body.max.y,
          triangles: helmet.geometry.index!.count / 3,
        },
        null,
        2,
      ),
    );
});

it('keeps the chin projection and rear taper at both detail levels within the helmet triangle budget', async () => {
  const { motoHelmet } = await import('./motoHelmet');
  for (const style of [0, 0.5, 1])
    for (const far of [false, true]) {
      const g = motoHelmet(style, far).build();
      const p = g.getAttribute('position');
      const sc = rigFor(style).head;
      const chin = new Box3(),
        visor = new Box3(),
        rearLow = new Box3(),
        rearMid = new Box3();
      for (let i = 0; i < p.count; i++) {
        const v = new Vector3().fromBufferAttribute(p, i).divideScalar(sc);
        if (v.y > 0.04 && v.y < 0.1) chin.expandByPoint(v);
        if (v.y > 0.14 && v.y < 0.23) visor.expandByPoint(v);
        if (v.z > 0 && v.y < 0.04) rearLow.expandByPoint(v);
        if (v.z > 0 && v.y > 0.14 && v.y < 0.16) rearMid.expandByPoint(v);
      }
      expect(chin.min.z).toBeLessThan(visor.min.z - 0.02);
      expect(rearLow.max.z).toBeLessThan(rearMid.max.z - 0.03);
      expect(g.index!.count / 3).toBeLessThanOrEqual(far ? 132 : 196);
    }
});

it('has only one cap at the rotating neck contact plane', () => {
  const moto = createRoundMoto(0.5);
  const g = (moto.lean.getObjectByName('driver') as Mesh).geometry;
  const p = g.getAttribute('position');
  let caps = 0;
  for (let i = 0; i < g.index!.count; i += 3)
    if ([0, 1, 2].every((k) => Math.abs(p.getY(g.index!.getX(i + k)) - moto.ref.position.y) < 1e-6))
      caps++;
  expect(caps).toBe(0);
});
