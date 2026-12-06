import { type BufferGeometry, Vector3 } from 'three';
import type { Vec3 } from '../meshBuilder';
import { withMotion } from './motionKit';
import { ANIMAL_DATA, type AnimalData } from './animals.generated';
import type { PropSpec } from './propHarness';
import { PROP } from './propPalette';
import { nth, PropBuilder, shadeOf } from './propKit';

/**
 * Detailed farm animals (about ten times the triangles of the hand-built sheep and cattle), drawn flat-shaded from the
 * generated data (see scripts/import-obj-props.mjs): a few close to the road, never a herd. Facing +z, origin at the
 * ground under the middle of the animal, real meters.
 */

/** The palette color for each color of an animal's data, in the data's order (the pack's layout, nudged to the props'). */
export const ANIMAL_COLORS: Readonly<Record<string, readonly number[]>> = {
  cow: [PROP.cowWhite, PROP.cowBlack, PROP.cowPink],
  horse: [PROP.horseBay, PROP.horseDark],
  sheep: [PROP.wool, PROP.sheepFace],
  pig: [PROP.pigPink, PROP.pigBrown],
  llama: [PROP.llamaBrown, PROP.llamaCream, PROP.llamaGray],
  pug: [PROP.pugFawn, PROP.pugDark],
};

const point = (data: AnimalData, i: number): Vec3 => [
  nth(data.positions, i * 3) / 1000,
  nth(data.positions, i * 3 + 1) / 1000,
  nth(data.positions, i * 3 + 2) / 1000,
];

/** Draw the animal `name` of the generated data, each triangle lit by the way it faces; a flat sliver is left out. */
function draw(b: PropBuilder, name: string): void {
  const data = ANIMAL_DATA[name];
  const colors = ANIMAL_COLORS[name];
  if (!data || !colors) throw new RangeError(`no animal ${name}`);
  for (let t = 0; t < data.tris.length / 3; t++) {
    const [p, q, r] = [0, 1, 2].map((k) => point(data, nth(data.tris, t * 3 + k)));
    const [a, c, d] = [p!, q!, r!];
    const u: Vec3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const v: Vec3 = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    const n: Vec3 = [
      u[1] * v[2] - u[2] * v[1],
      u[2] * v[0] - u[0] * v[2],
      u[0] * v[1] - u[1] * v[0],
    ];
    const length = Math.hypot(n[0], n[1], n[2]);
    if (length < 1e-9) continue;
    b.tri(
      a,
      c,
      d,
      nth(colors, nth(data.triColor, t)),
      shadeOf([n[0] / length, n[1] / length, n[2] / length]),
    );
  }
}

/** A cow, black and white with a pink nose and udder: 2.4 m nose to tail. */
export const cow = (b: PropBuilder): void => draw(b, 'cow');
/** A bay horse with a dark mane, tail and hooves: 2.4 m nose to tail, 1.8 m with its head up. */
export const horse = (b: PropBuilder): void => draw(b, 'horse');
/** A woolly sheep with a dark face and legs, in detail: 1.2 m nose to tail. */
export const sheepDetail = (b: PropBuilder): void => draw(b, 'sheep');
/** A pink pig with darker patches: 1.3 m long. */
export const pig = (b: PropBuilder): void => draw(b, 'pig');
/** A brown llama with a cream patch: 1.7 m to the top of its head. */
export const llama = (b: PropBuilder): void => draw(b, 'llama');
/** A fawn pug with a dark face: 0.3 m tall, 0.4 m long. */
export const dog = (b: PropBuilder): void => draw(b, 'pug');

const family = 'animals';
const spec = (id: string, name: string, budget: number, build: PropSpec['build']): PropSpec => ({
  id,
  family,
  budget,
  size: ANIMAL_DATA[name]!.size as Vec3,
  build,
});

export const animalProps: PropSpec[] = [
  spec('cow', 'cow', 800, cow),
  spec('horse', 'horse', 700, horse),
  spec('sheepDetail', 'sheep', 620, sheepDetail),
  spec('pig', 'pig', 570, pig),
  spec('llama', 'llama', 670, llama),
  spec('dog', 'pug', 650, dog),
];

/** Where a head turns from and how far along z it reaches: the neck's base, the first z the turn takes hold, the lowest y it does. */
const HEADS = {
  cow: { pivot: new Vector3(0, 1.15, 0.5), from: 0.55, above: 0.75 },
  horse: { pivot: new Vector3(0, 1.4, 0.45), from: 0.5, above: 1.05 },
} as const;
/** How far the head turns toward +x, radians: the range cattle's (see ranchKit.ts). */
const TURN = 1.0;

const smooth01 = (x: number): number => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

/**
 * A copy of `g` (a cow or a horse, flat-shaded as an indexed geometry) whose head and neck carry the motion of kind 3,
 * the same as the range cattle's: the head swings about the neck's base to the +x side, toward the rider as he comes up.
 * Legs and body stay.
 */
export function headTurned(g: BufferGeometry, name: keyof typeof HEADS): BufferGeometry {
  const { pivot, from, above } = HEADS[name];
  return withMotion(g, 3, (v) => {
    const w = v.y > above ? smooth01((v.z - from) / 0.4) : 0;
    if (w <= 0) return null;
    const rel = v.clone().sub(pivot);
    const a = TURN * w;
    const turned = new Vector3(
      rel.x * Math.cos(a) + rel.z * Math.sin(a),
      rel.y,
      -rel.x * Math.sin(a) + rel.z * Math.cos(a),
    );
    return turned.sub(rel);
  });
}
