import { expect, it } from 'vitest';
import { createRefPaint, refBeacon } from './refPaint';
import { loadTrack } from '../track';
const winters = loadTrack('slice');

it('maps all three moto states to distinct steady beacon colors', () => {
  expect(refBeacon('WATCHING')).toBe(0xff3344);
  expect(refBeacon('APPROACHING')).toBe(0xffbf36);
  expect(refBeacon('CLEAR')).toBe(0x54eea2);
});
it('reuses a short double-paint mesh and hides it outside danger', () => {
  const paint = createRefPaint();
  expect(paint.mesh.visible).toBe(false);
  paint.update(winters, 100, true);
  expect(paint.mesh.visible).toBe(true);
  expect(paint.mesh.geometry.getAttribute('position').count).toBe(144);
  paint.mesh.geometry.computeVertexNormals();
  expect(paint.mesh.geometry.getAttribute('normal').getY(0)).toBeGreaterThan(0.9);
  const geometry = paint.mesh.geometry;
  paint.update(winters, 110, true);
  expect(paint.mesh.geometry).toBe(geometry);
  paint.update(winters, 110, false);
  expect(paint.mesh.visible).toBe(false);
});
