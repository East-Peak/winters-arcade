import { BufferGeometry, Color, Float32BufferAttribute } from 'three';

export type Vec3 = readonly [number, number, number];

/**
 * Accumulates flat-shaded, per-face-colored triangles into one BufferGeometry.
 * Non-indexed on purpose: each face owns its vertices, so colors and normals
 * stay faceted — the whole low-poly look in one draw call per mesh.
 */
export class MeshBuilder {
  private readonly positions: number[] = [];
  private readonly colors: number[] = [];
  private readonly scratch = new Color();
  /** The last color asked for, already converted: neighbouring faces mostly share one. */
  private lastHex = -1;
  private lastR = 0;
  private lastG = 0;
  private lastB = 0;

  tri(a: Vec3, b: Vec3, c: Vec3, color: number, shade = 1): this {
    this.positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    if (color !== this.lastHex) {
      this.scratch.setHex(color);
      this.lastHex = color;
      this.lastR = this.scratch.r;
      this.lastG = this.scratch.g;
      this.lastB = this.scratch.b;
    }
    const r = this.lastR * shade;
    const g = this.lastG * shade;
    const blue = this.lastB * shade;
    this.colors.push(r, g, blue, r, g, blue, r, g, blue);
    return this;
  }

  /** Quad a→b→c→d, counter-clockwise when seen from the front. */
  quad(a: Vec3, b: Vec3, c: Vec3, d: Vec3, color: number, shade = 1): this {
    return this.tri(a, b, c, color, shade).tri(a, c, d, color, shade);
  }

  /**
   * Axis-aligned box in its own frame, then rotated by `yaw` about Y and moved to `center`.
   * `taper` < 1 narrows the top (x and z), which reads as "character" at low poly counts.
   */
  box(center: Vec3, size: Vec3, color: number, yaw = 0, taper = 1): this {
    const [hx, hy, hz] = [size[0] / 2, size[1] / 2, size[2] / 2];
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const at = (x: number, y: number, z: number): Vec3 => {
      const k = y > 0 ? taper : 1;
      const lx = x * k;
      const lz = z * k;
      return [center[0] + lx * cos + lz * sin, center[1] + y, center[2] - lx * sin + lz * cos];
    };
    const p = {
      lbf: at(-hx, -hy, hz),
      rbf: at(hx, -hy, hz),
      rtf: at(hx, hy, hz),
      ltf: at(-hx, hy, hz),
      lbb: at(-hx, -hy, -hz),
      rbb: at(hx, -hy, -hz),
      rtb: at(hx, hy, -hz),
      ltb: at(-hx, hy, -hz),
    };
    return this.quad(p.lbf, p.rbf, p.rtf, p.ltf, color, 0.92)
      .quad(p.rbb, p.lbb, p.ltb, p.rtb, color, 0.8)
      .quad(p.rbf, p.rbb, p.rtb, p.rtf, color, 0.86)
      .quad(p.lbb, p.lbf, p.ltf, p.ltb, color, 0.86)
      .quad(p.ltf, p.rtf, p.rtb, p.ltb, color, 1)
      .quad(p.lbb, p.rbb, p.rbf, p.lbf, color, 0.6);
  }

  /** Upright n-sided cone/frustum from `base` (radius r0) to height h (radius r1). */
  cone(
    base: Vec3,
    r0: number,
    r1: number,
    h: number,
    sides: number,
    color: number,
    spin = 0,
  ): this {
    const ring = (r: number, y: number, i: number): Vec3 => {
      const a = spin + (i / sides) * Math.PI * 2;
      return [base[0] + Math.cos(a) * r, base[1] + y, base[2] + Math.sin(a) * r];
    };
    const apex: Vec3 = [base[0], base[1] + h, base[2]];
    for (let i = 0; i < sides; i++) {
      const shade = 0.78 + 0.22 * ((i * 7) % sides) * (1 / sides);
      const a0 = ring(r0, 0, i);
      const a1 = ring(r0, 0, i + 1);
      if (r1 <= 0) this.tri(a1, a0, apex, color, shade);
      else this.quad(a1, a0, ring(r1, h, i), ring(r1, h, i + 1), color, shade);
    }
    if (r1 > 0) {
      for (let i = 1; i < sides - 1; i++)
        this.tri(ring(r1, h, 0), ring(r1, h, i + 1), ring(r1, h, i), color);
    }
    return this;
  }

  get triangleCount(): number {
    return this.positions.length / 9;
  }

  build(): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('color', new Float32BufferAttribute(this.colors, 3));
    geometry.computeVertexNormals();
    return geometry;
  }
}
