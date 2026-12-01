import { toWorld } from '../track/query';
import type { Track } from '../track/types';
import type { CrossRoad } from './bank';
import type { Side } from './sceneryZones';
import type { TerrainField } from './terrainField';

/** A T where the road turns and a side road goes straight on: the stub of road, and its stop sign. */
export interface Junction {
  readonly road: CrossRoad;
  /** The side of the race road the stub lies on. */
  readonly side: Side;
  /** Lap distance, nearest the stub's mouth: where it meets the race road's shoulder. */
  readonly mouthS: number;
  /** The stop sign: beside the stub at its mouth, its face along the stub, toward whoever comes down it. */
  readonly sign: { readonly x: number; readonly z: number; readonly yaw: number };
}

/** The stub is this long beyond the point where it clears the race road, metres. */
const STUB = 80;
/** The sign stands this far to the side of the stub's centerline: just outside its pale shoulder. */
const SIGN_OFFSET = 5.4;

/**
 * The side road at a T. Where the race road bends (`bendStart` is where the bend begins), the
 * road straight on from there is the side road: it leaves from the race road's own edge (3.7 m from the
 * centerline), over its shoulder, and runs `STUB` m. Its stop sign stands at its mouth.
 */
export function planJunction(
  track: Track,
  field: TerrainField,
  bendStart: number,
  shoulder: number,
): Junction {
  const base = toWorld(track, bendStart, 0);
  const [dx, dz] = [Math.sin(base.heading), -Math.cos(base.heading)];
  const [rx, rz] = [Math.cos(base.heading), Math.sin(base.heading)];
  const at = (t: number): { x: number; z: number } => ({ x: base.x + dx * t, z: base.z + dz * t });
  // Where the straight line first clears the race road, and where it clears its shoulder.
  let start = 0;
  let mouth = 0;
  for (let t = 0; t < 200; t += 1) {
    const p = at(t);
    const d = field.probe(p.x, p.z).distance;
    if (start === 0 && d >= 3.7) start = t;
    if (d >= shoulder + 6) {
      mouth = t;
      break;
    }
  }
  const a = at(start);
  const b = at(start + STUB);
  const m = at(mouth);
  // Which side of the race road the stub lies on: its mouth's offset from the road's nearest point.
  const nearest = toWorld(track, field.probe(m.x, m.z).s, 0);
  const lateral =
    (m.x - nearest.x) * Math.cos(nearest.heading) + (m.z - nearest.z) * Math.sin(nearest.heading);
  const side: Side = lateral >= 0 ? 1 : -1;
  // Beside the stub on its left as it goes straight on (the right of whoever comes down it).
  const sign = { x: m.x - rx * SIGN_OFFSET, z: m.z - rz * SIGN_OFFSET };
  return {
    road: { ax: a.x, az: a.z, bx: b.x, bz: b.z, dx, dz, shoulder },
    side,
    mouthS: field.probe(m.x, m.z).s,
    sign: { ...sign, yaw: Math.atan2(dx, dz) },
  };
}
