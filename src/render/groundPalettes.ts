import { hash2, valueNoise } from './noise';
import { PALETTE } from './palette';
import { zoneWeights, type GroundId, type SceneryTable, type ZoneWeight } from './sceneryZones';

/*
 * Ground colors by zone: each ground id is a small palette of vertex colors, picked by position.
 * A palette is [base, pale, deep, steep] except the field patchwork's own list. The real
 * course's colors (late August), lifted a little so riders still read against them.
 */
export const GROUND_COLORS: Readonly<Record<GroundId, readonly number[]>> = {
  coastalFields: [0x628b55, 0x81a565, 0x4b7547, 0x687558],
  redwoodFloor: [0x35483a, 0x425844, 0x293c32, 0x4c4c3d],
  // Dry gold grass: the look the game began with.
  dryGold: [PALETTE.grassGold, PALETTE.grassPale, PALETTE.grassDeep, PALETTE.grassShadow],
  // Bare orchard floor: dusty green-brown dirt, gravel dust, shade.
  orchardFloor: [0x8a8458, 0x9c9468, 0x948c64, 0x7f7c52],
  // Hill grass, with darker gullies in the folds.
  // [base, pale, deep, steep, gully band]
  hillGrass: [0xd2a84e, 0xe3bd62, 0xbc9a46, 0xb08c44, 0xaf8a40],
  // Hill grass in spring (Berkeley Hills): fresh green, a paler green, deep green in the folds.
  // [base, pale, deep, steep, gully band]
  springGrass: [0x6f9a3a, 0x86ae4a, 0x5a8530, 0x6b7f3c, 0x4b7229],
  // Open dry pasture: gold grass, a paler gold, patches of bare tan, the steep faces.
  dryPasture: [0xcfa857, 0xdcb868, 0xbf9a64, 0xaa8847],
  // The town's lots and sidewalks: dusty tan, a paler tan, worn concrete, the steep faces.
  cityPaving: [0xaaa9a3, 0xb7b6b0, 0x999a96, 0x8d8e8b],
  parkingPaving: [0x737779, 0x808486, 0x686d70, 0x606568],
  townLot: [0xc9bfa6, 0xd3c9b1, 0xb9b09a, 0xa59c88],
  // Hay and grain fields: dry grass gold, a green hay field, stubble gold, bare tan, the steep faces.
  hayGrain: [0xc8a24e, 0x7a9440, 0xd2b062, 0xb8965e, 0xa0814a],
  // The valley floor's fields: orchard dirt, irrigated green, stubble, plowed brown, furrow shadow.
  fieldPatchwork: [0x8f8a5a, 0x6a8a3e, 0xc2a35c, 0x93704a, 0x7c5c3c],
};

const STEEP = 0.86;

/** Which field a point is in: a patchwork of blocks about 220 by 180 m, their edges wavering. */
export function fieldAt(x: number, z: number): number {
  const u = x + (valueNoise(x / 300, z / 300, 31) - 0.5) * 140;
  const v = z + (valueNoise(x / 300, z / 300, 32) - 0.5) * 140;
  const bx = Math.floor(u / 220);
  const bz = Math.floor(v / 180);
  return Math.imul(bx, 73856093) ^ Math.imul(bz, 19349663);
}

/** The share of blocks that may grow irrigated green, before the spacing rule thins them. */
const GREEN_CANDIDATES = 0.3;
/** Blocks that cannot also be green around a green one: 1 either side along x (220 m), 2 along z (180 m). */
const KEEP_APART = { x: 1, z: 2 };

/** A block's first draw: orchard dirt below 0.22, the green candidates after it. */
const draw = (bx: number, bz: number): number => hash2(bx, bz, 33);
const isCandidate = (bx: number, bz: number): boolean => {
  const h = draw(bx, bz);
  return h >= 0.22 && h < 0.22 + GREEN_CANDIDATES;
};

/**
 * What a block of the patchwork is: 0 orchard dirt, 1 irrigated green, 2 stubble, 3 plowed. Late
 * August: little is irrigated, and the green blocks are spread out. A candidate is green only if it
 * has the lowest draw among the candidates around it, so two greens are never side by side and are
 * 440 m or more apart along x and 540 m along z (at most one to 400 m of road). Losers are fallow.
 */
export function fieldKindOfBlock(bx: number, bz: number): number {
  const h = draw(bx, bz);
  if (h < 0.22) return 0;
  if (isCandidate(bx, bz)) {
    let wins = true;
    for (let dx = -KEEP_APART.x; dx <= KEEP_APART.x && wins; dx++) {
      for (let dz = -KEEP_APART.z; dz <= KEEP_APART.z; dz++) {
        if (dx === 0 && dz === 0) continue;
        if (!isCandidate(bx + dx, bz + dz)) continue;
        const other = draw(bx + dx, bz + dz);
        if (other < h || (other === h && (dx < 0 || (dx === 0 && dz < 0)))) {
          wins = false;
          break;
        }
      }
    }
    if (wins) return 1;
  }
  return hash2(bx, bz, 35) < 0.5 ? 2 : 3;
}

/** What a field is, at a point: the kind of the block it is in. */
export function fieldKindAt(x: number, z: number): number {
  const u = x + (valueNoise(x / 300, z / 300, 31) - 0.5) * 140;
  const v = z + (valueNoise(x / 300, z / 300, 32) - 0.5) * 140;
  return fieldKindOfBlock(Math.floor(u / 220), Math.floor(v / 180));
}

function fieldColor(x: number, z: number, slopeY: number): number {
  const palette = GROUND_COLORS.fieldPatchwork;
  const kind = fieldKindAt(x, z);
  if (slopeY < STEEP) return palette[4] as number;
  // Plowed ground shows its furrows: stripes of shadow every 12 m.
  if (kind === 3 && Math.floor(x / 12) % 2 === 0) return palette[4] as number;
  return palette[kind] as number;
}

/** What a hay-and-grain block is: 1 a green hay field (few), 2 stubble gold, 0 dry grass, 3 bare tan. */
export function hayKindAt(x: number, z: number): number {
  const u = x + (valueNoise(x / 300, z / 300, 31) - 0.5) * 140;
  const v = z + (valueNoise(x / 300, z / 300, 32) - 0.5) * 140;
  const h = hash2(Math.floor(u / 220), Math.floor(v / 180), 49);
  return h < 0.05 ? 1 : h < 0.45 ? 2 : h < 0.84 ? 0 : 3;
}

/** The color of ground of palette `id` at (x, z), on a face whose normal's up component is `slopeY`. */
export function groundColor(id: GroundId, x: number, z: number, slopeY: number): number {
  if (id === 'coastalFields')
    return slopeY < STEEP ? 0xb5a78b : GROUND_COLORS.coastalFields[Math.abs(fieldAt(x, z)) % 3]!;
  if (id === 'fieldPatchwork') return fieldColor(x, z, slopeY);
  if (id === 'hayGrain') {
    const palette = GROUND_COLORS.hayGrain;
    return palette[slopeY < STEEP ? 4 : hayKindAt(x, z)] as number;
  }
  const [base, pale, deep, steep, gully] = GROUND_COLORS[id] as [
    number,
    number,
    number,
    number,
    number,
  ];
  if (slopeY < STEEP) return steep;
  if (id === 'hillGrass' || id === 'springGrass') {
    // Gullies run down the slope as dark bands, wandering with the noise.
    const along = (x * 0.8 + z * 0.6) / 48 + valueNoise(x / 80, z / 80, 9) * 1.4;
    if (along - Math.floor(along) < 0.14) return gully;
    if (valueNoise(x / 45, z / 45, 7) < 0.36) return deep;
    return valueNoise(x / 90, z / 90, 5) > 0.62 ? pale : base;
  }
  const patch = valueNoise(x / 90, z / 90, 5);
  if (patch > 0.66) return pale;
  if (patch < 0.3) return deep;
  return base;
}

const channel = (c: number, shift: number): number => (c >> shift) & 255;

/** Ground color under the zones' `weights` (from `zoneWeights`): their palettes mixed by share. */
export function groundColorWith(
  weights: readonly ZoneWeight[],
  x: number,
  z: number,
  slopeY: number,
): number {
  const first = weights[0];
  if (weights.length === 1 && first) return groundColor(first.zone.recipe.ground, x, z, slopeY);
  let r = 0;
  let g = 0;
  let b = 0;
  for (const { zone, weight } of weights) {
    const c = groundColor(zone.recipe.ground, x, z, slopeY);
    r += channel(c, 16) * weight;
    g += channel(c, 8) * weight;
    b += channel(c, 0) * weight;
  }
  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b);
}

/** Ground color at lap distance `s`: the zones' palettes, mixed by how much of each is in force. */
export function groundColorAt(
  table: SceneryTable,
  s: number,
  x: number,
  z: number,
  slopeY: number,
): number {
  return groundColorWith(zoneWeights(table, s), x, z, slopeY);
}
