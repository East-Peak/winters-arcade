/** A point in the rider's side plane: [height, z], z negative toward the front of the bike. */
export type Point = readonly [number, number];

export interface LegSolution {
  knee: Point;
  ankle: Point;
}

/** Where a pedal is: one crank length from the bracket, at 0 straight up and swinging forward first. */
export function pedalPoint(angle: number, bracket: Point, crank: number): Point {
  return [bracket[0] + crank * Math.cos(angle), bracket[1] - crank * Math.sin(angle)];
}

/**
 * Two-bone inverse kinematics in the side plane: the knee that puts the ankle on `target` with
 * both bones their own length, bent toward the front of the bike. A target out of reach (or
 * on top of the hip) gives the nearest ankle the leg can make, straight along the line.
 */
export function solveLeg(hip: Point, target: Point, thigh: number, shin: number): LegSolution {
  let dy = target[0] - hip[0];
  let dz = target[1] - hip[1];
  let d = Math.hypot(dy, dz);
  if (d < 1e-9) {
    dy = -1;
    dz = 0;
    d = 1;
  }
  const reach = Math.min(thigh + shin - 1e-9, Math.max(Math.abs(thigh - shin) + 1e-9, d));
  const uy = dy / d;
  const uz = dz / d;
  const along = (thigh * thigh - shin * shin + reach * reach) / (2 * reach);
  const off = Math.sqrt(Math.max(0, thigh * thigh - along * along));
  // The two perpendiculars to the hip-to-ankle line; the knee takes the one facing forward (-z).
  let py = -uz;
  let pz = uy;
  if (pz > 0) {
    py = -py;
    pz = -pz;
  }
  const knee: Point = [hip[0] + uy * along + py * off, hip[1] + uz * along + pz * off];
  const ankle: Point = [hip[0] + uy * reach, hip[1] + uz * reach];
  return { knee, ankle };
}

export type Vec3 = readonly [number, number, number];

export interface ArmSolution {
  elbow: Vec3;
  /** Where the hand ends up: the grip, or the nearest point the arm can reach toward it. */
  hand: Vec3;
}

/**
 * Two-bone inverse kinematics in three dimensions: the elbow that puts the hand on `grip`, bent
 * toward `hint` (the direction the elbow points: down and out for a rider on the bars).
 */
export function solveArm(
  shoulder: Vec3,
  grip: Vec3,
  upper: number,
  fore: number,
  hint: Vec3,
): ArmSolution {
  const dx = grip[0] - shoulder[0];
  const dy = grip[1] - shoulder[1];
  const dz = grip[2] - shoulder[2];
  const d = Math.hypot(dx, dy, dz) || 1;
  const reach = Math.min(upper + fore - 1e-9, Math.max(Math.abs(upper - fore) + 1e-9, d));
  const u: Vec3 = [dx / d, dy / d, dz / d];
  const along = (upper * upper - fore * fore + reach * reach) / (2 * reach);
  const off = Math.sqrt(Math.max(0, upper * upper - along * along));
  // The hint with its part along the arm taken out: the way the elbow sticks out.
  const along_h = hint[0] * u[0] + hint[1] * u[1] + hint[2] * u[2];
  const p: [number, number, number] = [
    hint[0] - u[0] * along_h,
    hint[1] - u[1] * along_h,
    hint[2] - u[2] * along_h,
  ];
  const pl = Math.hypot(p[0], p[1], p[2]) || 1;
  const elbow: Vec3 = [
    shoulder[0] + u[0] * along + (p[0] / pl) * off,
    shoulder[1] + u[1] * along + (p[1] / pl) * off,
    shoulder[2] + u[2] * along + (p[2] / pl) * off,
  ];
  const hand: Vec3 = [
    shoulder[0] + u[0] * reach,
    shoulder[1] + u[1] * reach,
    shoulder[2] + u[2] * reach,
  ];
  return { elbow, hand };
}
