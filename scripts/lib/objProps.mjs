/*
 * Turns a pack's OBJ and MTL text into the animals module (see ../import-obj-props.mjs). Everything here is a
 * pure function of strings: the files are read as text and never run.
 */

/** The diffuse color (linear 0..1) of each named material in an MTL file. */
export function parseMtl(text) {
  const out = {};
  let name = null;
  for (const raw of text.split(/\r?\n/)) {
    const [key, ...rest] = raw.trim().split(/\s+/);
    if (key === 'newmtl') {
      name = rest.join(' ');
      out[name] = [0.5, 0.5, 0.5];
    } else if (key === 'Kd' && name !== null) {
      const rgb = rest.slice(0, 3).map(Number);
      if (rgb.length === 3 && rgb.every(Number.isFinite)) out[name] = rgb;
    }
  }
  return out;
}

/** Vertices and faces of an OBJ file: a face is its corner indices (0-based) and the material in force. */
export function parseObj(text) {
  const vertices = [];
  const faces = [];
  let material = null;
  for (const raw of text.split(/\r?\n/)) {
    const [key, ...rest] = raw.trim().split(/\s+/);
    if (key === 'v') {
      const p = rest.slice(0, 3).map(Number);
      if (p.length < 3 || !p.every(Number.isFinite)) throw new RangeError(`bad vertex: ${raw}`);
      vertices.push(p);
    } else if (key === 'usemtl') {
      material = rest.join(' ');
    } else if (key === 'f') {
      const ids = rest.map((corner) => {
        const n = Number.parseInt(corner.split('/')[0], 10);
        const id = n < 0 ? vertices.length + n : n - 1;
        if (!Number.isInteger(id) || id < 0 || id >= vertices.length)
          throw new RangeError(`face corner outside the vertices: ${raw}`);
        return id;
      });
      if (ids.length >= 3) faces.push({ material, ids });
    }
  }
  return { vertices, faces };
}

/** Faces fanned into triangles from their first corner. */
export function triangulate(faces) {
  const out = [];
  for (const { material, ids } of faces)
    for (let i = 1; i + 1 < ids.length; i++)
      out.push({ material, ids: [ids[0], ids[i], ids[i + 1]] });
  return out;
}

/** A linear 0..1 color as the display's 0xRRGGBB (the pack's Kd values are linear). */
export function srgbHex([r, g, b]) {
  const channel = (c) => {
    const k = Math.min(1, Math.max(0, c));
    const s = k <= 0.0031308 ? 12.92 * k : 1.055 * k ** (1 / 2.4) - 0.055;
    return Math.round(s * 255);
  };
  return (channel(r) << 16) | (channel(g) << 8) | channel(b);
}

/**
 * Which end of z the head is at (1 for +z, -1 for -z): an animal's neck and head rise above its back,
 * while the other end is the rump and legs, so the end whose vertices stand higher on average is the head's.
 */
export function headDirection(vertices) {
  const zs = vertices.map((p) => p[2]);
  const [lo, hi] = [Math.min(...zs), Math.max(...zs)];
  const reach = (hi - lo) * 0.2;
  const mean = (pick) => {
    const ys = vertices.filter(pick).map((p) => p[1]);
    return ys.reduce((a, b) => a + b, 0) / ys.length;
  };
  return mean((p) => p[2] >= hi - reach) >= mean((p) => p[2] <= lo + reach) ? 1 : -1;
}

/**
 * Stand the animal on y = 0, centered in x and z, facing +z, scaled so its length (z) or its height (y) is the
 * stated number of meters.
 */
export function normalizeVertices(vertices, target) {
  if (target.length === undefined && target.height === undefined)
    throw new RangeError('a target needs a length or height');
  const extent = (axis) => {
    const v = vertices.map((p) => p[axis]);
    return Math.max(...v) - Math.min(...v);
  };
  if (extent(2) < extent(0)) throw new RangeError('the model is not longest along z');
  const flipped = headDirection(vertices) < 0;
  const turned = vertices.map(([x, y, z]) => (flipped ? [-x, y, -z] : [x, y, z]));
  const bound = (axis, f) => f(...turned.map((p) => p[axis]));
  const scale = target.length !== undefined ? target.length / extent(2) : target.height / extent(1);
  const cx = (bound(0, Math.min) + bound(0, Math.max)) / 2;
  const cz = (bound(2, Math.min) + bound(2, Math.max)) / 2;
  const y0 = bound(1, Math.min);
  return {
    vertices: turned.map(([x, y, z]) => [(x - cx) * scale, (y - y0) * scale, (z - cz) * scale]),
    flipped,
    scale,
  };
}

/**
 * A coarser copy of a model, by vertex clustering: vertices that fall in the same cell of a grid (`cell` mm) become one
 * (their mean), triangles that collapse or repeat are dropped, and each survivor keeps its color and its winding. The cell
 * is the one that leaves the most triangles within `max` (and at least `min`). The result stands on y = 0 again.
 */
export function simplify({ positions, tris, triColor }, { min, max }) {
  const count = positions.length / 3;
  const at = (i, axis) => positions[i * 3 + axis];
  const run = (cell) => {
    const slots = new Map();
    const owner = [];
    const sums = [];
    for (let i = 0; i < count; i++) {
      const key = [0, 1, 2].map((a) => Math.floor(at(i, a) / cell)).join(',');
      let slot = slots.get(key);
      if (slot === undefined) {
        slot = sums.length;
        slots.set(key, slot);
        sums.push([0, 0, 0, 0]);
      }
      owner.push(slot);
      for (let a = 0; a < 3; a++) sums[slot][a] += at(i, a);
      sums[slot][3]++;
    }
    const seen = new Set();
    const keep = [];
    const color = [];
    for (let t = 0; t < tris.length / 3; t++) {
      const ids = [0, 1, 2].map((k) => owner[tris[t * 3 + k]]);
      if (new Set(ids).size < 3) continue;
      const key = [...ids].sort((a, b) => a - b).join(',');
      if (seen.has(key)) continue;
      seen.add(key);
      keep.push(...ids);
      color.push(triColor[t]);
    }
    return { sums, keep, color };
  };
  let best = null;
  let cell = 0;
  for (let c = 20; c <= 600; c += 5) {
    const r = run(c);
    const n = r.keep.length / 3;
    if (n <= max && n >= min && (best === null || n > best.keep.length / 3)) {
      best = r;
      cell = c;
    }
  }
  if (best === null)
    throw new RangeError(`no cell size gives ${min} to ${max} triangles (the range)`);
  // Only the vertices a triangle still uses, renumbered.
  const used = [...new Set(best.keep)].sort((a, b) => a - b);
  const slot = new Map(used.map((id, i) => [id, i]));
  const out = used.flatMap((id) => {
    const [x, y, z, n] = best.sums[id];
    return [Math.round(x / n), Math.round(y / n), Math.round(z / n)];
  });
  const floor = Math.min(...out.filter((_, i) => i % 3 === 1));
  return {
    positions: out.map((v, i) => (i % 3 === 1 ? v - floor : v)),
    tris: best.keep.map((id) => slot.get(id)),
    triColor: best.color,
    cell,
  };
}

/** One animal from its files: millimeter positions, triangle indices, a color index per triangle, sRGB colors. */
export function buildAnimal(objText, mtlText, target, farRange) {
  const { vertices, faces } = parseObj(objText);
  const materials = parseMtl(mtlText);
  const tris = triangulate(faces);
  const used = [...new Set(tris.flatMap((t) => t.ids))].sort((a, b) => a - b);
  const slot = new Map(used.map((id, i) => [id, i]));
  const {
    vertices: placed,
    flipped,
    scale,
  } = normalizeVertices(
    used.map((i) => vertices[i]),
    target,
  );
  const positions = placed.flatMap((p) => p.map((c) => Math.round(c * 1000) + 0));
  const colors = [];
  const triColor = [];
  for (const { material } of tris) {
    if (material !== null && !(material in materials))
      throw new RangeError(`material ${material} is not in the MTL`);
    const hex = srgbHex(material === null ? [0.5, 0.5, 0.5] : materials[material]);
    let i = colors.indexOf(hex);
    if (i < 0) i = colors.push(hex) - 1;
    triColor.push(i);
  }
  const span = (axis) => {
    const v = positions.filter((_, i) => i % 3 === axis);
    return (Math.max(...v) - Math.min(...v)) / 1000;
  };
  const model = {
    positions,
    tris: tris.flatMap((t) => t.ids.map((id) => slot.get(id))),
    triColor,
    colors,
    size: [span(0), span(1), span(2)],
    flipped,
    scale,
  };
  return farRange
    ? { ...model, far: simplify({ positions, tris: model.tris, triColor }, farRange) }
    : model;
}

/** The generated TypeScript module: each animal by name, as plain arrays. */
export function emitModule(animals, source) {
  const list = (a) => `[${a.join(',')}]`;
  const body = Object.entries(animals)
    .map(
      ([name, a]) =>
        `  ${name}: {\n    size: ${list(a.size)},\n    colors: ${list(a.colors.map((c) => `0x${c.toString(16).padStart(6, '0')}`))},\n    positions: ${list(a.positions)},\n    tris: ${list(a.tris)},\n    triColor: ${list(a.triColor)},${a.far ? `\n    far: { positions: ${list(a.far.positions)}, tris: ${list(a.far.tris)}, triColor: ${list(a.far.triColor)} },` : ''}\n  },`,
    )
    .join('\n');
  return `
// GENERATED by scripts/import-obj-props.mjs: do not edit by hand.
// Source: ${source}, license Creative Commons Zero 1.0 (public domain); see ASSETS.md.
// Meters, origin at ground contact, centered in x and z, front facing +z. positions are millimeters
// (x, y, z per vertex), tris are vertex indices (three per triangle), triColor indexes colors (0xRRGGBB).
// far is a coarser copy made by clustering the vertices on a grid.

export interface AnimalMesh {
  readonly positions: readonly number[];
  readonly tris: readonly number[];
  readonly triColor: readonly number[];
}

export interface AnimalData extends AnimalMesh {
  readonly size: readonly [number, number, number];
  readonly colors: readonly number[];
  /** A simplified copy of the same animal for the far distance (vertex clustering), in the same colors. */
  readonly far?: AnimalMesh;
}

export const ANIMAL_DATA: Readonly<Record<string, AnimalData>> = {
${body}
};
`;
}
