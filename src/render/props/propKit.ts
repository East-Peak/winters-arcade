import { MOTION_NONE, TURNS } from '../reaction';
import {
  BufferAttribute,
  BufferGeometry,
  Float32BufferAttribute,
  Matrix3,
  Matrix4,
  Vector3,
} from 'three';
import { MeshBuilder, type Vec3 } from '../meshBuilder';

/**
 * Building blocks for the prop library. Every prop is a pure function that draws into a
 * PropBuilder: origin at ground contact, +y up, the front facing +z, real-world meters.
 */

/** Element `i` of `a`, which must exist: a loud failure instead of an `undefined` in the geometry. */
export function nth<T>(a: readonly T[], i: number): T {
  const v = a[i];
  if (v === undefined) throw new RangeError(`no element ${i} of ${a.length}`);
  return v;
}

const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const unit = (a: Vec3): Vec3 => {
  const n = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / n, a[1] / n, a[2] / n];
};

interface Frame {
  /** Scale of the frame's own units (1 unless the prop is drawn at the riders' scale). */
  k: number;
  cos: number;
  sin: number;
  x: number;
  y: number;
  z: number;
}

/** A geometry, or what builds it (a figure's prototypes are built when something first needs them). */
export type Geometry = BufferGeometry | (() => BufferGeometry);

/** A smooth figure standing in a builder: its near and far models, built the first time they are asked for. */
export interface Figure {
  readonly geometry: BufferGeometry;
  readonly far: BufferGeometry | undefined;
  /** An even cheaper model for the far distance (a tree as a few blobs), if it has one. */
  readonly distant: BufferGeometry | undefined;
  /** Whether the near model has been built yet (a bake can wait for the slice that does it). */
  readonly nearBuilt: boolean;
  readonly scale: number;
  readonly matrix: Matrix4;
  /** What it is (people, tree, barrier...): the frame's triangle breakdown reads this. */
  readonly tag: string;
}

function lazyFigure(
  near: Geometry,
  far: Geometry | undefined,
  scale: number,
  matrix: Matrix4,
  tag: string,
  distant?: Geometry,
): Figure {
  let distantGeometry: BufferGeometry | null | undefined =
    distant === undefined ? undefined : typeof distant === 'function' ? null : distant;
  let nearGeometry: BufferGeometry | null = typeof near === 'function' ? null : near;
  let farGeometry: BufferGeometry | null | undefined =
    far === undefined ? undefined : typeof far === 'function' ? null : far;
  return {
    get geometry(): BufferGeometry {
      nearGeometry ??= (near as () => BufferGeometry)();
      return nearGeometry;
    },
    get far(): BufferGeometry | undefined {
      if (farGeometry === undefined) return undefined;
      farGeometry ??= (far as () => BufferGeometry)();
      return farGeometry;
    },
    get distant(): BufferGeometry | undefined {
      if (distantGeometry === undefined) return undefined;
      distantGeometry ??= (distant as () => BufferGeometry)();
      return distantGeometry;
    },
    get nearBuilt(): boolean {
      return nearGeometry !== null;
    },
    scale,
    matrix,
    tag,
  };
}

/**
 * A MeshBuilder with a placement stack: everything drawn inside `at(position, yaw, ...)` lands in
 * that frame, so a prop can be assembled from parts and then dropped anywhere.
 */
export class PropBuilder extends MeshBuilder {
  private frame: Frame = { k: 1, cos: 1, sin: 0, x: 0, y: 0, z: 0 };
  /**
   * Smooth, rider-built figures standing in this builder's frames: kept apart from the flat-shaded
   * triangles so the scene can draw them in the riders' own material (see `bakeFigures`).
   */
  readonly figures: Figure[] = [];
  /** The tag the next figures placed carry (set it before placing; it stays until it is set again). */
  tag = 'other';

  /** Where the current frame stands on the ground (x, z): a placed thing's own seed. */
  get place(): { readonly x: number; readonly z: number } {
    return { x: this.frame.x, z: this.frame.z };
  }

  /** Stand a figure (built facing -z, feet at y = 0) at the current frame, facing the frame's +z. */
  placeFigure(geometry: Geometry, scale: number, far?: Geometry): this {
    const f = this.frame;
    const matrix = new Matrix4()
      .makeTranslation(f.x, f.y, f.z)
      .multiply(new Matrix4().makeRotationY(Math.atan2(f.sin, f.cos) + Math.PI))
      .multiply(new Matrix4().makeScale(scale, scale, scale));
    this.figures.push(lazyFigure(geometry, far, scale, matrix, this.tag));
    return this;
  }

  /** Stand a smooth object (modelled facing the frame's +z, feet at y = 0) at the current frame. */
  placeObject(
    geometry: Geometry,
    scale: number | readonly [number, number, number],
    far?: Geometry,
    tilt: readonly [number, number] = [0, 0],
    distant?: Geometry,
  ): this {
    const f = this.frame;
    const matrix = new Matrix4()
      .makeTranslation(f.x, f.y, f.z)
      .multiply(new Matrix4().makeRotationY(Math.atan2(f.sin, f.cos)))
      .multiply(new Matrix4().makeRotationX(tilt[0]))
      .multiply(new Matrix4().makeRotationZ(tilt[1]))
      .multiply(
        typeof scale === 'number'
          ? new Matrix4().makeScale(scale * f.k, scale * f.k, scale * f.k)
          : new Matrix4().makeScale(scale[0] * f.k, scale[1] * f.k, scale[2] * f.k),
      );
    this.figures.push(
      lazyFigure(
        geometry,
        far,
        typeof scale === 'number' ? scale : scale[1],
        matrix,
        this.tag,
        distant,
      ),
    );
    return this;
  }

  /** The figures, in the world, as one smooth indexed geometry; null when there are none. */
  bakeFigures(
    far = false,
    distant = false,
    figures: readonly Figure[] = this.figures,
  ): BufferGeometry | null {
    if (figures.length === 0) return null;
    const pick = (figure: Figure): BufferGeometry =>
      distant
        ? (figure.distant ?? figure.far ?? figure.geometry)
        : far
          ? (figure.far ?? figure.geometry)
          : figure.geometry;
    // Only the near models carry motion; a tile with none keeps the plain material.
    const moves = !far && !distant && figures.some((f) => f.geometry.hasAttribute('motion'));
    // The friend's photo head: weights of the photographed views and the vertex's own place, as they are.
    const photo = !far && !distant && figures.some((f) => f.geometry.hasAttribute('photoPos'));
    // Sized first, then filled straight into typed arrays (this runs for every crowd before it is drawn).
    let vertices = 0;
    let indices = 0;
    for (const figure of figures) {
      const g = pick(figure);
      vertices += g.getAttribute('position').count;
      indices += g.getIndex()!.count;
    }
    const pos = new Float32Array(vertices * 3);
    const nor = new Float32Array(vertices * 3);
    const col = new Float32Array(vertices * 3);
    const idx = vertices > 65535 ? new Uint32Array(indices) : new Uint16Array(indices);
    const mot = moves ? new Float32Array(vertices * 4) : null;
    const turn = moves ? new Float32Array(vertices * 3) : null;
    const photoPos = photo ? new Float32Array(vertices * 3) : null;
    const v = new Vector3();
    const normalMatrix = new Matrix3();
    const linear = new Matrix3();
    let base = 0;
    let at = 0;
    for (const figure of figures) {
      const { matrix } = figure;
      const g = pick(figure);
      const p = g.getAttribute('position');
      const n = g.getAttribute('normal');
      const c = g.getAttribute('color');
      const count = p.count;
      const e = matrix.elements;
      normalMatrix.getNormalMatrix(matrix);
      const nm = normalMatrix.elements;
      for (let i = 0; i < count; i++) {
        const o = (base + i) * 3;
        const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
        pos[o] = e[0]! * x + e[4]! * y + e[8]! * z + e[12]!;
        pos[o + 1] = e[1]! * x + e[5]! * y + e[9]! * z + e[13]!;
        pos[o + 2] = e[2]! * x + e[6]! * y + e[10]! * z + e[14]!;
        const [a, b, d] = [n.getX(i), n.getY(i), n.getZ(i)];
        const nx = nm[0]! * a + nm[3]! * b + nm[6]! * d;
        const ny = nm[1]! * a + nm[4]! * b + nm[7]! * d;
        const nz = nm[2]! * a + nm[5]! * b + nm[8]! * d;
        const k = 1 / (Math.hypot(nx, ny, nz) || 1);
        nor[o] = nx * k;
        nor[o + 1] = ny * k;
        nor[o + 2] = nz * k;
        col[o] = c.getX(i);
        col[o + 1] = c.getY(i);
        col[o + 2] = c.getZ(i);
      }
      if (photoPos) {
        const pp = g.getAttribute('photoPos');
        if (pp)
          for (let i = 0; i < count; i++)
            photoPos.set([pp.getX(i), pp.getY(i), pp.getZ(i)], (base + i) * 3);
      }
      if (mot && turn) {
        const m = g.getAttribute('motion');
        const mt = g.getAttribute('motionTurn');
        // Each figure's own phase, so a crowd does not bounce as one.
        const phase = ((e[12]! * 12.9898 + e[14]! * 78.233) % 6.2) + 0.05;
        if (m) linear.setFromMatrix4(matrix);
        for (let i = 0; i < count; i++) {
          const o = base + i;
          if (!m) {
            mot.set([0, 0, 0, MOTION_NONE * 10], o * 4);
            continue;
          }
          const kind = Math.floor(m.getW(i) / 10);
          // A turning part's pivot is a place (it moves with the figure); a displacement only turns and scales.
          v.set(m.getX(i), m.getY(i), m.getZ(i));
          if (TURNS(kind)) v.applyMatrix4(matrix);
          else v.applyMatrix3(linear);
          mot.set(
            [v.x, v.y, v.z, kind * 10 + ((m.getW(i) - kind * 10 + Math.abs(phase)) % 9)],
            o * 4,
          );
          // The turn's axis turns with the figure; its length (the angle) stays.
          if (mt) {
            v.set(mt.getX(i), mt.getY(i), mt.getZ(i));
            const angle = v.length();
            if (angle > 0) v.applyMatrix3(linear).setLength(angle);
            turn.set([v.x, v.y, v.z], o * 3);
          }
        }
      }
      const index = g.getIndex()!;
      for (let i = 0; i < index.count; i++) idx[at++] = base + index.getX(i);
      base += count;
    }
    const out = new BufferGeometry();
    out.setAttribute('position', new BufferAttribute(pos, 3));
    out.setAttribute('normal', new BufferAttribute(nor, 3));
    out.setAttribute('color', new BufferAttribute(col, 3));
    if (mot && turn) {
      out.setAttribute('motion', new BufferAttribute(mot, 4));
      out.setAttribute('motionTurn', new BufferAttribute(turn, 3));
    }
    if (photoPos) out.setAttribute('photoPos', new BufferAttribute(photoPos, 3));
    out.setIndex(new BufferAttribute(idx, 1));
    out.computeBoundingSphere();
    return out;
  }

  /** Only the flat-shaded triangles (the scene draws the figures itself). */
  buildBase(): BufferGeometry {
    return super.build();
  }

  /** Everything, figures flattened into the same geometry (for the prop sheet and the tests). */
  override build(): BufferGeometry {
    const figures = this.bakeFigures();
    if (!figures) return super.build();
    const base = super.build();
    const flat = (g: BufferGeometry, name: string): number[] => {
      const a = g.getAttribute(name);
      const index = g.getIndex();
      const out: number[] = [];
      const take = (i: number): void => {
        out.push(a.getX(i), a.getY(i), a.getZ(i));
      };
      if (index) for (let i = 0; i < index.count; i++) take(index.getX(i));
      else for (let i = 0; i < a.count; i++) take(i);
      return out;
    };
    const merged = new BufferGeometry();
    merged.setAttribute(
      'position',
      new Float32BufferAttribute([...flat(base, 'position'), ...flat(figures, 'position')], 3),
    );
    merged.setAttribute(
      'color',
      new Float32BufferAttribute([...flat(base, 'color'), ...flat(figures, 'color')], 3),
    );
    merged.computeVertexNormals();
    merged.computeBoundingSphere();
    return merged;
  }

  override get triangleCount(): number {
    return (
      super.triangleCount +
      this.figures.reduce((n, f) => n + (f.geometry.getIndex()?.count ?? 0) / 3, 0)
    );
  }

  /** Draw `fn` moved to `position` and turned `yaw` radians about +y (the same sense as MeshBuilder.box). */
  at(position: Vec3, yaw: number, fn: () => void, scale = 1): this {
    const outer = this.frame;
    const [px, py, pz] = position;
    const total = Math.atan2(outer.sin, outer.cos) + yaw;
    this.frame = {
      k: outer.k * scale,
      cos: Math.cos(total),
      sin: Math.sin(total),
      x: outer.x + (px * outer.cos + pz * outer.sin) * outer.k,
      y: outer.y + py * outer.k,
      z: outer.z + (-px * outer.sin + pz * outer.cos) * outer.k,
    };
    try {
      fn();
    } finally {
      this.frame = outer;
    }
    return this;
  }

  override tri(a: Vec3, b: Vec3, c: Vec3, color: number, shade = 1): this {
    const f = this.frame;
    const k = f.k;
    const m = (p: Vec3): Vec3 => [
      f.x + (p[0] * f.cos + p[2] * f.sin) * k,
      f.y + p[1] * k,
      f.z + (-p[0] * f.sin + p[2] * f.cos) * k,
    ];
    return super.tri(m(a), m(b), m(c), color, shade);
  }
}

/** Light from above: the top of a form is brightest, the underside darkest, the sides between. */
export function shadeOf(normal: Vec3): number {
  const [nx, ny] = normal;
  return Math.min(1, Math.max(0.55, 0.8 + 0.22 * ny + 0.04 * nx));
}

export interface SolidOptions {
  /** Leave off faces that point straight down: the form rests on the ground or on something else. */
  hideBottom?: boolean;
  /** Leave off faces that point straight up: an open tub or bin. */
  hideTop?: boolean;
  /** Pick a color for each face by its outward normal (a roof's slopes against its gable ends). */
  colorOf?: (normal: Vec3) => number;
  /** One shade for every face, in place of the light's by the face's normal (ground-colored ground that must not darken). */
  shade?: number;
}

/**
 * A convex solid from vertices and faces (triangles or planar quads). Each face is wound outward
 * from the solid's center, so the vertex order you give does not matter.
 */
export function solid(
  b: PropBuilder,
  verts: readonly Vec3[],
  faces: readonly (readonly number[])[],
  color: number,
  options: SolidOptions = {},
): void {
  const centre = mul(
    verts.reduce<Vec3>((s, v) => add(s, v), [0, 0, 0]),
    1 / verts.length,
  );
  for (const face of faces) {
    let pts = face.map((i) => nth(verts, i));
    const mid = mul(
      pts.reduce<Vec3>((s, v) => add(s, v), [0, 0, 0]),
      1 / pts.length,
    );
    let n = unit(cross(sub(nth(pts, 1), nth(pts, 0)), sub(nth(pts, 2), nth(pts, 0))));
    if (dot(n, sub(mid, centre)) < 0) {
      pts = [...pts].reverse();
      n = mul(n, -1);
    }
    if (options.hideBottom && n[1] < -0.95) continue;
    if (options.hideTop && n[1] > 0.95) continue;
    const paint = options.colorOf ? options.colorOf(n) : color;
    const shade = options.shade ?? shadeOf(n);
    for (let i = 1; i < pts.length - 1; i++)
      b.tri(nth(pts, 0), nth(pts, i), nth(pts, i + 1), paint, shade);
  }
}

export const BOX_FACES = [
  [0, 1, 2, 3],
  [4, 5, 6, 7],
  [0, 1, 5, 4],
  [3, 2, 6, 7],
  [0, 3, 7, 4],
  [1, 2, 6, 5],
] as const;

/** An axis-aligned box from two corners. */
export function slab(b: PropBuilder, lo: Vec3, hi: Vec3, color: number, hideBottom = false): void {
  const [x0, y0, z0] = lo;
  const [x1, y1, z1] = hi;
  solid(
    b,
    [
      [x0, y0, z0],
      [x1, y0, z0],
      [x1, y1, z0],
      [x0, y1, z0],
      [x0, y0, z1],
      [x1, y0, z1],
      [x1, y1, z1],
      [x0, y1, z1],
    ],
    BOX_FACES,
    color,
    { hideBottom },
  );
}

/** Two unit vectors square to `dir`: `s1` sideways, `s2` as close to up as the member allows. */
function crossSection(from: Vec3, to: Vec3): { s1: Vec3; s2: Vec3 } {
  const d = unit(sub(to, from));
  const ref: Vec3 = Math.abs(d[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0];
  const s1 = unit(cross(d, ref));
  const s2 = unit(cross(s1, d));
  return { s1, s2 };
}

/** A closed rectangular member between two points: `w` across, `d` deep (vertical, when level). */
export function beam(
  b: PropBuilder,
  from: Vec3,
  to: Vec3,
  w: number,
  d: number,
  color: number,
  hideBottom = false,
): void {
  const { s1, s2 } = crossSection(from, to);
  const corner = (end: Vec3, i: number, j: number): Vec3 =>
    add(add(end, mul(s1, (i * w) / 2)), mul(s2, (j * d) / 2));
  const verts: Vec3[] = [];
  for (const end of [from, to]) {
    verts.push(corner(end, -1, -1), corner(end, 1, -1), corner(end, 1, 1), corner(end, -1, 1));
  }
  solid(b, verts, BOX_FACES, color, { hideBottom });
}

/** A thin three-sided member (no end caps): six triangles, readable from any direction. */
export function tube(b: PropBuilder, from: Vec3, to: Vec3, r: number, color: number): void {
  const { s1, s2 } = crossSection(from, to);
  const ring = (end: Vec3): Vec3[] =>
    [90, 210, 330].map((deg) => {
      const a = (deg * Math.PI) / 180;
      return add(end, add(mul(s2, Math.sin(a) * r), mul(s1, Math.cos(a) * r)));
    });
  const [a, c] = [ring(from), ring(to)];
  const mid = mul(add(from, to), 0.5);
  for (let i = 0; i < 3; i++) {
    const j = (i + 1) % 3;
    const quad = [nth(a, i), nth(a, j), nth(c, j), nth(c, i)];
    const n = unit(cross(sub(nth(quad, 1), nth(quad, 0)), sub(nth(quad, 3), nth(quad, 0))));
    const outward = dot(n, sub(mul(add(nth(quad, 0), nth(quad, 2)), 0.5), mid)) >= 0;
    const q = outward ? quad : [...quad].reverse();
    const nn = outward ? n : mul(n, -1);
    b.tri(nth(q, 0), nth(q, 1), nth(q, 2), color, shadeOf(nn));
    b.tri(nth(q, 0), nth(q, 2), nth(q, 3), color, shadeOf(nn));
  }
}

/** A flat strap seen from both sides: four triangles. `h` is its height across the run. */
export function ribbon(b: PropBuilder, from: Vec3, to: Vec3, h: number, color: number): void {
  const { s2 } = crossSection(from, to);
  const up = mul(s2, h / 2);
  const [a, c, d, e] = [sub(from, up), sub(to, up), add(to, up), add(from, up)];
  b.quad(a, c, d, e, color, 0.92);
  b.quad(a, e, d, c, color, 0.84);
}

/**
 * A flat convex polygon in the x-y plane at depth `z`, facing +z, with a plain back.
 * Points go counter-clockwise as seen from the front.
 */
export function plate(
  b: PropBuilder,
  pts: readonly (readonly [number, number])[],
  z: number,
  color: number,
  back?: number,
): void {
  const p = pts.map(([x, y]): Vec3 => [x, y, z]);
  for (let i = 1; i < p.length - 1; i++) {
    b.tri(nth(p, 0), nth(p, i), nth(p, i + 1), color);
    if (back !== undefined) b.tri(nth(p, 0), nth(p, i + 1), nth(p, i), back, 0.8);
  }
}

/** A regular polygon's points, counter-clockwise, `phase` radians in. */
export function ngon(
  cx: number,
  cy: number,
  r: number,
  sides: number,
  phase = 0,
): [number, number][] {
  return Array.from({ length: sides }, (_, i) => {
    const a = phase + (i / sides) * Math.PI * 2;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  });
}

/**
 * A sagging wire from one pole to another: a parabola `sag` meters below the straight line at the
 * middle, in `segments` straight pieces of thin three-sided tube.
 */
export function stringWire(
  b: PropBuilder,
  from: Vec3,
  to: Vec3,
  sag: number,
  segments: number,
  color: number,
  r = 0.03,
): void {
  const at = (t: number): Vec3 => {
    const p = add(from, mul(sub(to, from), t));
    return [p[0], p[1] - 4 * sag * t * (1 - t), p[2]];
  };
  for (let i = 0; i < segments; i++) tube(b, at(i / segments), at((i + 1) / segments), r, color);
}

/** A tapered upright with `sides` facets and a closed top, standing on `base`. */
export function post(
  b: PropBuilder,
  base: Vec3,
  r0: number,
  r1: number,
  h: number,
  sides: number,
  color: number,
): void {
  b.cone(base, r0, r1, h, sides, color);
}

/** A gable roof: ridge along z, eaves at `yEave`, ridge at `yRidge`, overhanging `over` on every side. */
export function gable(
  b: PropBuilder,
  lo: Vec3,
  hi: Vec3,
  yRidge: number,
  slope: number,
  gableEnd: number,
  over = 0,
): void {
  const [x0, yEave, z0] = [lo[0] - over, lo[1], lo[2] - over];
  const [x1, z1] = [hi[0] + over, hi[2] + over];
  const xm = (x0 + x1) / 2;
  solid(
    b,
    [
      [x0, yEave, z0],
      [x1, yEave, z0],
      [xm, yRidge, z0],
      [x0, yEave, z1],
      [x1, yEave, z1],
      [xm, yRidge, z1],
    ],
    [
      [0, 1, 2],
      [3, 4, 5],
      [0, 1, 4, 3],
      [0, 2, 5, 3],
      [1, 2, 5, 4],
    ],
    slope,
    { hideBottom: true, colorOf: (n) => (Math.abs(n[2]) > 0.9 ? gableEnd : slope) },
  );
}

/**
 * A wheel with its axle along x: a prism of `sides` facets in `tire`, with a cap in `cap` on the
 * +x face (`side` 1), the -x face (-1) or both (0). A wheel on a vehicle's flank needs only its
 * outer cap.
 */
export function wheel(
  b: PropBuilder,
  center: Vec3,
  r: number,
  width: number,
  sides: number,
  tire: number,
  cap: number,
  side: -1 | 0 | 1 = 0,
): void {
  const verts: Vec3[] = [];
  for (const dx of [-width / 2, width / 2]) {
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      verts.push([center[0] + dx, center[1] + Math.cos(a) * r, center[2] + Math.sin(a) * r]);
    }
  }
  const faces: number[][] = [];
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    faces.push([i, j, sides + j, sides + i]);
  }
  const ring = (offset: number): number[] => Array.from({ length: sides }, (_, i) => offset + i);
  if (side <= 0) faces.push(ring(0));
  if (side >= 0) faces.push(ring(sides));
  solid(b, verts, faces, tire, { colorOf: (n) => (Math.abs(n[0]) > 0.9 ? cap : tire) });
}

export type Wall = 'front' | 'back' | 'left' | 'right';

/**
 * A flat rectangle on a wall, facing out. `u0..u1` runs along the wall (x on front and back, z on
 * left and right), `y0..y1` up it, and `offset` is where the wall stands (z or x).
 */
export function panel(
  b: PropBuilder,
  wall: Wall,
  u0: number,
  u1: number,
  y0: number,
  y1: number,
  offset: number,
  color: number,
): void {
  // Bottom-left then bottom-right as seen from outside the wall.
  const at = (u: number, y: number): Vec3 => {
    switch (wall) {
      case 'front':
      case 'back':
        return [u, y, offset];
      default:
        return [offset, y, u];
    }
  };
  const [left, right] = wall === 'front' || wall === 'left' ? [u0, u1] : [u1, u0];
  b.quad(at(left, y0), at(right, y0), at(right, y1), at(left, y1), color);
}

/** A hex color scaled by `k` (below 1 darkens), kept in 0xRRGGBB. */
export function tint(hex: number, k: number): number {
  const part = (shift: number): number => Math.min(255, Math.floor(((hex >> shift) & 255) * k));
  return (part(16) << 16) | (part(8) << 8) | part(0);
}

type Pt2 = readonly [number, number];

/** A footprint polygon (x, z) stood up from `y0` to `y1`: walls and a roof, convex footprints only. */
export function prismOf(
  b: PropBuilder,
  footprint: readonly Pt2[],
  y0: number,
  y1: number,
  color: number,
  options: SolidOptions = {},
): void {
  const n = footprint.length;
  const verts: Vec3[] = [
    ...footprint.map(([x, z]): Vec3 => [x, y0, z]),
    ...footprint.map(([x, z]): Vec3 => [x, y1, z]),
  ];
  const faces: number[][] = [
    Array.from({ length: n }, (_, i) => i),
    Array.from({ length: n }, (_, i) => n + i),
  ];
  for (let i = 0; i < n; i++) faces.push([i, (i + 1) % n, n + ((i + 1) % n), n + i]);
  solid(b, verts, faces, color, options);
}

/** A cross-section (x, y) extruded along z from `z0` to `z1`, convex sections only. */
export function extrudeZ(
  b: PropBuilder,
  section: readonly Pt2[],
  z0: number,
  z1: number,
  color: number,
  options: SolidOptions = {},
): void {
  const n = section.length;
  const verts: Vec3[] = [
    ...section.map(([x, y]): Vec3 => [x, y, z0]),
    ...section.map(([x, y]): Vec3 => [x, y, z1]),
  ];
  const faces: number[][] = [
    Array.from({ length: n }, (_, i) => i),
    Array.from({ length: n }, (_, i) => n + i),
  ];
  for (let i = 0; i < n; i++) faces.push([i, (i + 1) % n, n + ((i + 1) % n), n + i]);
  solid(b, verts, faces, color, options);
}

/**
 * Draw in the frame of one wall of a footprint: local x runs along the wall from its middle,
 * local +z points out of the building (away from `centroid`), local y is up.
 */
export function onEdge(b: PropBuilder, a: Pt2, c: Pt2, centroid: Pt2, fn: () => void): void {
  const mid: Pt2 = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2];
  const dx = c[0] - a[0];
  const dz = c[1] - a[1];
  const len = Math.hypot(dx, dz) || 1;
  let n: Pt2 = [dz / len, -dx / len];
  if (n[0] * (mid[0] - centroid[0]) + n[1] * (mid[1] - centroid[1]) < 0) n = [-n[0], -n[1]];
  b.at([mid[0], 0, mid[1]], Math.atan2(n[0], n[1]), fn);
}

/** A flat convex polygon (x, z) at height `y`, facing up, whichever way round its points run. */
export function capUp(b: PropBuilder, pts: readonly Pt2[], y: number, color: number): void {
  let area = 0;
  pts.forEach(([x, z], i) => {
    const [nx, nz] = nth(pts, (i + 1) % pts.length);
    area += x * nz - nx * z;
  });
  // A positive shoelace sum in (x, z) winds so that the normal points down: turn it round.
  const ordered = area > 0 ? [...pts].reverse() : pts;
  const p = ordered.map(([x, z]): Vec3 => [x, y, z]);
  for (let i = 1; i < p.length - 1; i++) b.tri(nth(p, 0), nth(p, i), nth(p, i + 1), color);
}
