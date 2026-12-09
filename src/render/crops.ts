import { type Track } from '../track/types';
import { fieldAt, fieldKindAt } from './groundPalettes';
import { MeshBuilder } from './meshBuilder';
import { hash2 } from './noise';
import { zoneWeights, type SceneryTable } from './sceneryZones';
import type { TerrainField } from './terrainField';
import { orchardNear, sideOf } from './treePlan';

/** The crops that stand in the valley floor's irrigated green fields. */
export const CROP_KINDS = ['tomato', 'sunflower', 'corn'] as const;
export type CropKind = (typeof CROP_KINDS)[number];

/** Crop blocks are only built this near the road (metres): far fields stay colored ground. */
export const CROP_REACH = 120;
const CELL = 24;
const BLOCK = 22;
const NEAREST = 11;
/** Within this of the road an orchard block keeps the ground to its trees. */
const ORCHARD_ROOM = 75;
/** The ground under a block may differ this much in height, metres: the block is a levelled pad. */
const MAX_RELIEF = 5;
/** Corn and sunflower blocks stand at most one to this much road (metres of lap) on a side. */
const TALL_SPACING = 250;

export interface PlannedCrop {
  readonly kind: CropKind;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly s: number;
  readonly yaw: number;
  /** How far the pad reaches down below `y` to meet the ground on its low side, metres. */
  readonly depth: number;
}

/** Which crop a point grows, if its field is an irrigated green one: a third each, by field. Tall crops are thinned by `planCrops`. */
export function cropAt(x: number, z: number): CropKind | null {
  if (fieldKindAt(x, z) !== 1) return null;
  // The field's own draw: the same for every point of one field.
  return CROP_KINDS[Math.min(2, Math.floor(hash2(fieldAt(x, z), 0, 34) * 3))] ?? 'tomato';
}

/**
 * Blocks of crop on the valley floor's green fields near the road: on level ground, off the
 * orchard rows, one block to a 24 m cell.
 */
export function planCrops(
  field: TerrainField,
  table: SceneryTable,
  track: Track,
  keepClear: (x: number, z: number) => boolean = () => false,
): PlannedCrop[] {
  const { minX, maxX, minZ, maxZ } = field.bounds;
  const out: PlannedCrop[] = [];
  const tall: PlannedCrop[] = [];
  for (let gz = minZ; gz < maxZ; gz += CELL) {
    for (let gx = minX; gx < maxX; gx += CELL) {
      const kind = cropAt(gx, gz);
      if (!kind) continue;
      const probe = field.probe(gx, gz);
      if (probe.distance < NEAREST || probe.distance > CROP_REACH) continue;
      const patchwork = zoneWeights(table, probe.s)
        .filter((w) => w.zone.recipe.ground === 'fieldPatchwork' || w.zone.recipe.crops === true)
        .reduce((t, w) => t + w.weight, 0);
      if (patchwork < 0.95) continue;
      if (keepClear(gx, gz)) continue;
      if (probe.distance < ORCHARD_ROOM && orchardNear(table, probe.s, 14)) continue;
      const h = [-11, 11].flatMap((dx) => [-11, 11].map((dz) => field.heightAt(gx + dx, gz + dz)));
      if (Math.max(...h) - Math.min(...h) > MAX_RELIEF) continue;
      const crop: PlannedCrop = {
        kind,
        x: gx,
        y: Math.max(...h) - 0.15,
        depth: Math.max(...h) - Math.min(...h),
        z: gz,
        s: probe.s,
        yaw: hash2(Math.floor(gx / 220), Math.floor(gz / 180), 36) > 0.5 ? 0 : Math.PI / 2,
      };
      (kind === 'tomato' ? out : tall).push(crop);
    }
  }
  // Corn and sunflower stand tall and read as crop blocks: keep one to 250 m of road on a side
  // (which also keeps two from standing side by side), chosen by a hash so the pick is not
  // always a field's first cell. The rest of those cells grow low tomato rows.
  const kept: { side: number; s: number }[] = [];
  const byHash = [...tall].sort((a, b) => hash2(a.x, a.z, 37) - hash2(b.x, b.z, 37));
  const keep = new Set<PlannedCrop>();
  for (const crop of byHash) {
    const side = sideOf(track, crop.s, crop.x, crop.z);
    if (kept.some((k) => k.side === side && Math.abs(k.s - crop.s) < TALL_SPACING)) continue;
    kept.push({ side, s: crop.s });
    keep.add(crop);
  }
  for (const crop of tall) out.push(keep.has(crop) ? crop : { ...crop, kind: 'tomato' });
  return out;
}

/** One block of crop: flat rows of tomato, a low sunflower band, or a tall block of corn. */
export function addCrop(b: MeshBuilder, crop: PlannedCrop): void {
  const { kind, x, y, z, yaw, depth } = crop;
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const at = (dx: number, dy: number, dz: number): [number, number, number] => [
    x + dx * cos + dz * sin,
    y + dy,
    z - dx * sin + dz * cos,
  ];
  // A levelled pad down to the ground on the low side, in the field's own color.
  if (depth > 0.3) {
    b.box(at(0, -depth / 2, 0), [BLOCK, depth + 0.2, BLOCK], 0x6a8a3e, yaw);
  }
  if (kind === 'tomato') {
    // Dark green rows, a hand high: two raised, two flat between them.
    for (const dz of [-7, 7]) b.box(at(0, 0.3, dz), [BLOCK, 0.6, 2], 0x2f5a28, yaw);
    for (const dz of [-0.5, 0.5]) {
      b.quad(
        at(-BLOCK / 2, 0.2, dz * 3),
        at(BLOCK / 2, 0.2, dz * 3),
        at(BLOCK / 2, 0.2, dz * 3 + 1.4),
        at(-BLOCK / 2, 0.2, dz * 3 + 1.4),
        0x3a6a2e,
      );
    }
  } else if (kind === 'sunflower') {
    b.box(at(0, 0.45, 0), [BLOCK, 0.9, BLOCK - 2], 0x5a8a30, yaw);
    b.box(at(0, 1.02, 0), [BLOCK - 1, 0.24, BLOCK - 3], 0xe0a812, yaw);
  } else {
    // Corn: a darker skirt row half the height, then a 2.2 m block whose top is two greens in strips.
    b.box(at(0, 0.55, 0), [BLOCK + 2, 1.1, BLOCK + 2], 0x44702a, yaw);
    b.box(at(0, 1.1, 0), [BLOCK, 2.2, BLOCK], 0x5f8f34, yaw);
    for (let i = 0; i < 4; i++) {
      const x = -BLOCK / 2 + (i + 0.5) * (BLOCK / 4);
      const w = BLOCK / 8;
      b.quad(
        at(x - w, 2.22, -BLOCK / 2),
        at(x - w, 2.22, BLOCK / 2),
        at(x + w, 2.22, BLOCK / 2),
        at(x + w, 2.22, -BLOCK / 2),
        i % 2 === 0 ? 0x7aa642 : 0x66963a,
      );
    }
  }
}
