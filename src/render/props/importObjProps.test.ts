import { describe, expect, it } from 'vitest';
import {
  buildAnimal,
  emitModule,
  headDirection,
  normalizeVertices,
  parseMtl,
  parseObj,
  srgbHex,
  triangulate,
} from '../../../scripts/lib/objProps.mjs';

/*
 * The converter that turns a pack's OBJ and MTL text into the animals module: read as text only, so the
 * parser is a pure function of strings and these fixtures are small inline models.
 */

const MTL = `# a comment
newmtl Hide
Kd 0.64 0.64 0.64
Ks 0.5 0.5 0.5

newmtl Spot
Kd 0 0 0
d 1.0
`;

describe('parseMtl', () => {
  it('reads the diffuse color of each named material', () => {
    expect(parseMtl(MTL)).toEqual({ Hide: [0.64, 0.64, 0.64], Spot: [0, 0, 0] });
  });

  it('gives a material with no Kd a mid gray rather than nothing', () => {
    expect(parseMtl('newmtl Bare\nNs 10\n')).toEqual({ Bare: [0.5, 0.5, 0.5] });
  });
});

describe('parseObj', () => {
  const OBJ = `# Exported
mtllib x.mtl
o Thing
v 0 0 0
v 1 0 0
v 1 1 0
v 0 1 0
v 0 0 1
vn 0 0 1
usemtl Hide
s off
f 1//1 2//1 3//1 4//1
usemtl Spot
f 1/1/1 2/1/1 5/1/1
f -5 -4 -1
`;

  it('reads vertices and faces, whichever of v, v/t, v//n or v/t/n each corner uses', () => {
    const { vertices, faces } = parseObj(OBJ);
    expect(vertices).toHaveLength(5);
    expect(vertices[4]).toEqual([0, 0, 1]);
    expect(faces.map((f: { ids: number[] }) => f.ids)).toEqual([
      [0, 1, 2, 3],
      [0, 1, 4],
      [0, 1, 4],
    ]);
  });

  it('carries the material in force to each face (null before any usemtl)', () => {
    const { faces } = parseObj('v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\nusemtl Spot\nf 1 2 3\n');
    expect(faces.map((f: { material: string | null }) => f.material)).toEqual([null, 'Spot']);
  });

  it('ignores lines it does not know, and refuses a face that points outside the vertices', () => {
    expect(parseObj('g x\nvt 0 0\nl 1 2\n').faces).toEqual([]);
    expect(() => parseObj('v 0 0 0\nf 1 2 9\n')).toThrow(RangeError);
  });

  it('refuses a vertex with a coordinate that is not a number', () => {
    expect(() => parseObj('v 0 nope 0\n')).toThrow(/vertex/);
  });
});

describe('triangulate', () => {
  it('leaves a triangle, fans a quad into two and a pentagon into three, keeping the material', () => {
    const faces = [
      { material: 'A', ids: [0, 1, 2] },
      { material: 'B', ids: [0, 1, 2, 3] },
      { material: 'C', ids: [0, 1, 2, 3, 4] },
    ];
    expect(triangulate(faces)).toEqual([
      { material: 'A', ids: [0, 1, 2] },
      { material: 'B', ids: [0, 1, 2] },
      { material: 'B', ids: [0, 2, 3] },
      { material: 'C', ids: [0, 1, 2] },
      { material: 'C', ids: [0, 2, 3] },
      { material: 'C', ids: [0, 3, 4] },
    ]);
  });
});

describe('srgbHex', () => {
  it('turns linear 0..1 channels into a display-ready 0xRRGGBB', () => {
    expect(srgbHex([0, 0, 0])).toBe(0x000000);
    expect(srgbHex([1, 1, 1])).toBe(0xffffff);
    // Linear 0.2159 is the middle of the display's range.
    expect(srgbHex([0.2159, 0.2159, 0.2159])).toBe(0x808080);
    expect(srgbHex([1, 0, 0])).toBe(0xff0000);
  });
});

/** A long thin body along z with a tall head at one end: legs under the rump at the other. */
const body = (headAtPlusZ: boolean): [number, number, number][] => {
  const sign = headAtPlusZ ? 1 : -1;
  return [
    // the barrel
    [-1, 1, -2 * sign],
    [1, 1, -2 * sign],
    [-1, 2, 1 * sign],
    [1, 2, 1 * sign],
    // the head, high above the back
    [-0.4, 3, 3 * sign],
    [0.4, 3, 3 * sign],
    // the hind legs, down to the ground
    [-1, 0, -2 * sign],
    [1, 0, -2 * sign],
  ];
};

describe('headDirection', () => {
  it('finds the head at the end of the long axis that stands higher', () => {
    expect(headDirection(body(true))).toBe(1);
    expect(headDirection(body(false))).toBe(-1);
  });
});

describe('normalizeVertices', () => {
  const bounds = (v: readonly (readonly number[])[], axis: number): [number, number] => [
    Math.min(...v.map((p) => p[axis]!)),
    Math.max(...v.map((p) => p[axis]!)),
  ];

  it('stands the animal on y = 0, centered in x and z, scaled to the stated length', () => {
    const raw = body(true).map(([x, y, z]): [number, number, number] => [x + 5, y + 7, z - 3]);
    const { vertices, scale } = normalizeVertices(raw, { length: 2.4 });
    expect(bounds(vertices, 1)[0]).toBeCloseTo(0, 9);
    const [z0, z1] = bounds(vertices, 2);
    expect(z1 - z0).toBeCloseTo(2.4, 9);
    expect(z0 + z1).toBeCloseTo(0, 9);
    const [x0, x1] = bounds(vertices, 0);
    expect(x0 + x1).toBeCloseTo(0, 9);
    expect(scale).toBeCloseTo(2.4 / 5, 9);
  });

  it('turns an animal whose head is at -z round so that it faces +z', () => {
    const { vertices, flipped } = normalizeVertices(body(false), { length: 5 });
    expect(flipped).toBe(true);
    // the head (the highest vertices) is now at the front
    const top = Math.max(...vertices.map((p: number[]) => p[1]!));
    const head = vertices.filter((p: number[]) => p[1] === top);
    expect(head.every((p: number[]) => p[2]! > 0)).toBe(true);
  });

  it('leaves one already facing +z unflipped, and can size by height instead', () => {
    const { vertices, flipped } = normalizeVertices(body(true), { height: 1.5 });
    expect(flipped).toBe(false);
    expect(bounds(vertices, 1)[1]).toBeCloseTo(1.5, 9);
  });

  it('refuses a target with no size, and a model that is not longest along z', () => {
    expect(() => normalizeVertices(body(true), {})).toThrow(/length or height/);
    expect(() =>
      normalizeVertices(
        [
          [0, 0, 0],
          [9, 1, 1],
        ],
        { length: 1 },
      ),
    ).toThrow(/along z/);
  });
});

describe('buildAnimal', () => {
  const OBJ = `mtllib x.mtl
v -1 0 -2
v 1 0 -2
v 1 2 -2
v -1 2 -2
v 0 0 2
v 0 4 3
usemtl Hide
f 1 2 3 4
usemtl Spot
f 3 4 6
f 1 2 5
`;

  it('gives millimeter integers, triangles as indices, one color index per triangle', () => {
    const a = buildAnimal(OBJ, MTL, { length: 5 });
    expect(a.positions.every(Number.isInteger)).toBe(true);
    expect(a.positions.length % 3).toBe(0);
    expect(a.tris.length).toBe(12);
    expect(a.triColor).toEqual([0, 0, 1, 1]);
    expect(a.colors).toEqual([0xd1d1d1, 0x000000]);
    // 5 m long, so the z extent is 5000 mm
    const zs = a.positions.filter((_: number, i: number) => i % 3 === 2);
    expect(Math.max(...zs) - Math.min(...zs)).toBe(5000);
    expect(a.size[2]).toBeCloseTo(5, 3);
  });

  it('drops vertices no face uses and keeps every index inside the list', () => {
    const a = buildAnimal(`${OBJ}v 9 9 9\n`, MTL, { length: 5 });
    expect(a.positions.length / 3).toBe(6);
    expect(Math.max(...a.tris)).toBeLessThan(a.positions.length / 3);
  });

  it('refuses a face whose material the MTL does not define', () => {
    expect(() =>
      buildAnimal('v 0 0 0\nv 0 0 1\nv 0 1 0\nusemtl Nope\nf 1 2 3\n', MTL, { length: 1 }),
    ).toThrow(/Nope/);
  });
});

describe('emitModule', () => {
  it('writes a TypeScript module with each animal by name, and says where it came from', () => {
    const a = buildAnimal('v 0 0 0\nv 0 0 2\nv 0 1 1\nusemtl Hide\nf 1 2 3\n', MTL, { length: 2 });
    const text = emitModule({ cow: a }, 'Some Pack');
    expect(text).toContain('Some Pack');
    expect(text).toContain('export const ANIMAL_DATA');
    expect(text).toContain('cow:');
    expect(text.endsWith('\n')).toBe(true);
    // Deterministic: the same input gives the same text.
    expect(emitModule({ cow: a }, 'Some Pack')).toBe(text);
  });
});
