import { BufferGeometry, Color, Float32BufferAttribute, Matrix4, Vector3 } from 'three';

export type V3 = [number, number, number];

/** One cross-section of a lofted shape: an ellipse (or circle) with its own color. */
export interface Ring {
  c: V3;
  /** The two half-axes of the ellipse (so a radius is baked in); both zero makes a pole. */
  u: V3;
  v: V3;
  /** A color, or a function of the angle around the ring (0 along `u`, a quarter turn toward `v`). */
  color: number | ((angle: number) => number);
  /**
   * The outline: for each angle, how far along `u` and `v` the vertex sits. The default is the
   * ellipse (cos, sin); a D, a box or a lobed rump bends it.
   */
  shape?: (angle: number) => readonly [number, number];
}

const scratch = new Color();

/**
 * Smooth-shaded geometry built from lofted rings, merged into one indexed BufferGeometry with
 * per-vertex colors and analytic-quality normals (averaged over each loft's faces). One mesh,
 * one draw call, rounded limbs: the 1996 character look.
 */
export class Lump {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly colors: number[] = [];
  private readonly indices: number[] = [];
  /** A per-vertex weight for whoever tints the mesh (1 unless a surface says otherwise). */
  private readonly tints: number[] = [];
  private tinted = false;

  /**
   * Skin a surface over `rings` (each `sides` vertices around). Ends are closed by giving the
   * first and last ring zero axes. `closed` joins the last ring back to the first (a torus).
   * `m` places the whole loft (rotation and translation only).
   */
  loft(rings: readonly Ring[], sides: number, m?: Matrix4, closed = false): this {
    const base = this.positions.length / 3;
    const count = rings.length;
    const local: Vector3[] = [];
    const rgb: number[] = [];
    rings.forEach((ring) => {
      for (let i = 0; i < sides; i++) {
        const a = (i / sides) * Math.PI * 2;
        const [cos, sin] = ring.shape ? ring.shape(a) : [Math.cos(a), Math.sin(a)];
        const p = new Vector3(
          ring.c[0] + ring.u[0] * cos + ring.v[0] * sin,
          ring.c[1] + ring.u[1] * cos + ring.v[1] * sin,
          ring.c[2] + ring.u[2] * cos + ring.v[2] * sin,
        );
        if (m) p.applyMatrix4(m);
        local.push(p);
        scratch.setHex(typeof ring.color === 'number' ? ring.color : ring.color(a));
        rgb.push(scratch.r, scratch.g, scratch.b);
      }
    });

    // Which way is out: the ring's turn direction against the way the loft progresses.
    let flip = false;
    for (let k = 0; k < count; k++) {
      const ring = rings[k]!;
      const cross = new Vector3(...ring.u).cross(new Vector3(...ring.v));
      if (cross.lengthSq() < 1e-12) continue;
      const next = rings[(k + 1) % count]!;
      const prev = rings[(k + count - 1) % count]!;
      const from = closed || k < count - 1 ? ring : prev;
      const to = closed || k < count - 1 ? next : ring;
      const progress = new Vector3(to.c[0] - from.c[0], to.c[1] - from.c[1], to.c[2] - from.c[2]);
      flip = cross.dot(progress) < 0;
      break;
    }

    const normals = local.map(() => new Vector3());
    const faces: number[] = [];
    const ab = new Vector3();
    const ac = new Vector3();
    const n = new Vector3();
    const addFace = (a: number, b: number, c: number): void => {
      ab.subVectors(local[b]!, local[a]!);
      ac.subVectors(local[c]!, local[a]!);
      n.crossVectors(ab, ac);
      if (n.lengthSq() < 1e-14) return; // a sliver at a pole: costs nothing
      normals[a]!.add(n);
      normals[b]!.add(n);
      normals[c]!.add(n);
      faces.push(a, b, c);
    };
    const last = closed ? count : count - 1;
    for (let k = 0; k < last; k++) {
      const k2 = (k + 1) % count;
      for (let i = 0; i < sides; i++) {
        const i2 = (i + 1) % sides;
        const a = k * sides + i;
        const b = k * sides + i2;
        const c = k2 * sides + i;
        const d = k2 * sides + i2;
        if (flip) {
          addFace(a, c, b);
          addFace(b, c, d);
        } else {
          addFace(a, b, c);
          addFace(b, d, c);
        }
      }
    }
    // A pole is `sides` vertices in one place: give them one shared normal.
    rings.forEach((ring, k) => {
      if (new Vector3(...ring.u).cross(new Vector3(...ring.v)).lengthSq() >= 1e-12) return;
      const sum = new Vector3();
      for (let i = 0; i < sides; i++) sum.add(normals[k * sides + i]!);
      for (let i = 0; i < sides; i++) normals[k * sides + i]!.copy(sum);
    });

    local.forEach((p, i) => {
      const nn = normals[i]!.normalize();
      this.positions.push(p.x, p.y, p.z);
      this.normals.push(nn.x, nn.y, nn.z);
      this.colors.push(rgb[i * 3]!, rgb[i * 3 + 1]!, rgb[i * 3 + 2]!);
      this.tints.push(1);
    });
    for (const f of faces) this.indices.push(base + f);
    return this;
  }

  /**
   * A smooth surface over a grid of points: shared vertices, a color per vertex (so a gradient is a
   * gradient, not steps), normals averaged across neighbors, wound to face `outward`. Meant for a
   * sheet that follows a form: a lens, a visor.
   */
  surface(
    grid: readonly (readonly V3[])[],
    color: (row: number, col: number) => number,
    outward: V3 = [0, 0, 1],
    tint = 1,
  ): this {
    if (tint !== 1) this.tinted = true;
    const rows = grid.length;
    const cols = grid[0]!.length;
    const base = this.positions.length / 3;
    const normals = grid.flatMap((row) => row.map(() => new Vector3()));
    const at = (r: number, c: number): Vector3 => new Vector3(...grid[r]![c]!);
    const faces: [number, number, number][] = [];
    const side = new Vector3(...outward);
    let facing = 0;
    for (let r = 0; r + 1 < rows; r++) {
      for (let c = 0; c + 1 < cols; c++) {
        const a = r * cols + c;
        const b = a + 1;
        const d = a + cols;
        const e = d + 1;
        for (const tri of [
          [a, b, d],
          [b, e, d],
        ] as const) {
          const pts = tri.map((k) => at(Math.floor(k / cols), k % cols));
          const n = new Vector3().crossVectors(
            pts[1]!.clone().sub(pts[0]!),
            pts[2]!.clone().sub(pts[0]!),
          );
          facing += n.dot(side);
          for (const k of tri) normals[k]!.add(n);
          faces.push([tri[0], tri[1], tri[2]]);
        }
      }
    }
    const flip = facing < 0;
    grid.forEach((row, r) =>
      row.forEach((p, c) => {
        const n = normals[r * cols + c]!.clone().normalize();
        if (flip) n.negate();
        scratch.setHex(color(r, c));
        this.positions.push(p[0], p[1], p[2]);
        this.normals.push(n.x, n.y, n.z);
        this.colors.push(scratch.r, scratch.g, scratch.b);
        this.tints.push(tint);
      }),
    );
    for (const [a, b, c] of faces) {
      if (flip) this.indices.push(base + a, base + c, base + b);
      else this.indices.push(base + a, base + b, base + c);
    }
    return this;
  }

  /**
   * A flat-shaded patch of cells on a surface: `grid[row][col]` are vertices, each cell takes its
   * own color and a single face normal, wound to face `outward` (a decal that lies on the cloth).
   */
  patch(
    grid: readonly (readonly V3[])[],
    color: (row: number, col: number) => number,
    outward: V3 = [0, 0, 1],
  ): this {
    for (let r = 0; r + 1 < grid.length; r++) {
      for (let c = 0; c + 1 < grid[r]!.length; c++) {
        const a = new Vector3(...grid[r]![c]!);
        const b = new Vector3(...grid[r]![c + 1]!);
        const d = new Vector3(...grid[r + 1]![c]!);
        const e = new Vector3(...grid[r + 1]![c + 1]!);
        const n = new Vector3().crossVectors(b.clone().sub(a), d.clone().sub(a)).normalize();
        const flip = n.dot(new Vector3(...outward)) < 0;
        if (flip) n.negate();
        scratch.setHex(color(r, c));
        const base = this.positions.length / 3;
        for (const p of [a, b, d, e]) {
          this.positions.push(p.x, p.y, p.z);
          this.normals.push(n.x, n.y, n.z);
          this.colors.push(scratch.r, scratch.g, scratch.b);
          this.tints.push(1);
        }
        // a b / d e: two triangles, wound for the chosen side.
        if (flip) this.indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
        else this.indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
      }
    }
    return this;
  }

  /** Takes in everything `other` holds: the two become one mesh. */
  add(other: Lump): this {
    const base = this.positions.length / 3;
    this.positions.push(...other.positions);
    this.normals.push(...other.normals);
    this.colors.push(...other.colors);
    this.tints.push(...other.tints);
    this.tinted ||= other.tinted;
    for (const i of other.indices) this.indices.push(base + i);
    return this;
  }

  get triangleCount(): number {
    return this.indices.length / 3;
  }

  build(): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('normal', new Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute('color', new Float32BufferAttribute(this.colors, 3));
    if (this.tinted) geometry.setAttribute('tint', new Float32BufferAttribute(this.tints, 1));
    geometry.setIndex(this.indices);
    geometry.computeBoundingSphere();
    return geometry;
  }
}

export interface Stop {
  /** Position along the tube, 0 at `from` to 1 at `to`. */
  t: number;
  /** Radius, or [x, z] radii for an oval section. */
  r: number | readonly [number, number];
  color: number | ((angle: number) => number);
}

/** A tapered tube between two points, optionally closed with a blunt cone at either end. Returns rings for `Lump.loft`. */
export function tubeRings(
  from: readonly number[],
  to: readonly number[],
  stops: readonly Stop[],
  caps: { start?: boolean | 'dome' | 'shallow'; end?: boolean | 'dome' } = {},
): Ring[] {
  const a = new Vector3(from[0], from[1], from[2]);
  const b = new Vector3(to[0], to[1], to[2]);
  const axis = b.clone().sub(a);
  const length = axis.length();
  const dir = axis.clone().divideScalar(length || 1);
  const hint = Math.abs(dir.y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0);
  const u0 = new Vector3().crossVectors(dir, hint).normalize();
  const v0 = new Vector3().crossVectors(dir, u0);
  const ring = (t: number, rx: number, rz: number, color: Stop['color'], shift = 0): Ring => {
    const c = a.clone().addScaledVector(dir, length * t + shift);
    const u = u0.clone().multiplyScalar(rx);
    const v = v0.clone().multiplyScalar(rz);
    return { c: [c.x, c.y, c.z], u: [u.x, u.y, u.z], v: [v.x, v.y, v.z], color };
  };
  const radii = (r: Stop['r']): [number, number] => (typeof r === 'number' ? [r, r] : [r[0], r[1]]);
  const out: Ring[] = [];
  const first = stops[0]!;
  const lastStop = stops[stops.length - 1]!;
  if (caps.start) {
    const [rx, rz] = radii(first.r);
    if (caps.start === 'dome') {
      out.push(ring(first.t, 0, 0, first.color, -Math.max(rx, rz) * 0.95));
      out.push(ring(first.t, rx * 0.8, rz * 0.8, first.color, -Math.max(rx, rz) * 0.55));
    } else {
      out.push(
        ring(
          first.t,
          0,
          0,
          first.color,
          -Math.max(rx, rz) * (caps.start === 'shallow' ? 0.35 : 0.8),
        ),
      );
    }
  }
  for (const s of stops) {
    const [rx, rz] = radii(s.r);
    out.push(ring(s.t, rx, rz, s.color));
  }
  if (caps.end) {
    const [rx, rz] = radii(lastStop.r);
    if (caps.end === 'dome') {
      out.push(ring(lastStop.t, rx * 0.8, rz * 0.8, lastStop.color, Math.max(rx, rz) * 0.55));
      out.push(ring(lastStop.t, 0, 0, lastStop.color, Math.max(rx, rz) * 0.95));
    } else {
      out.push(ring(lastStop.t, 0, 0, lastStop.color, Math.max(rx, rz) * 0.8));
    }
  }
  return out;
}

/** An ellipsoid's rings (poles at the top and bottom of y): `lat` bands between the poles. */
export function blobRings(
  center: readonly number[],
  radii: readonly [number, number, number],
  lat: number,
  color: Ring['color'],
  from = 0,
  to = Math.PI,
): Ring[] {
  const out: Ring[] = [];
  for (let k = 0; k <= lat; k++) {
    const th = from + ((to - from) * k) / lat;
    const s = Math.sin(th);
    out.push({
      c: [center[0]!, center[1]! + radii[1] * Math.cos(th), center[2]!],
      u: [radii[0] * s, 0, 0],
      v: [0, 0, radii[2] * s],
      color,
    });
  }
  return out;
}
