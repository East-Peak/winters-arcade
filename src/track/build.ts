import { DEFAULT_TRACK_CONFIG } from './config';
import { bearing, movingAverage, projectPoints, wrapAngle } from './geometry';
import type { CoursePoint, SectorConfig, Track, TrackConfig, TrackSample } from './types';

const SMOOTH_WINDOW = 5;

interface RealProfile {
  m: number[];
  heading: number[];
  turnRate: number[];
  grade: number[];
  ele: number[];
}

/** Steps 1-3: project, smooth, and derive heading / turn rate / grade per real point. */
function deriveRealProfile(points: readonly CoursePoint[]): RealProfile {
  const local = projectPoints(points);
  const x = movingAverage(
    local.map((p) => p.x),
    SMOOTH_WINDOW,
  );
  const n = movingAverage(
    local.map((p) => p.n),
    SMOOTH_WINDOW,
  );
  const ele = movingAverage(
    points.map((p) => p.ele),
    SMOOTH_WINDOW,
  );
  const m = points.map((p) => p.m);
  const last = points.length - 1;

  const heading: number[] = [];
  const turnRate: number[] = [];
  const grade: number[] = [];
  for (let i = 0; i < last; i++) {
    heading.push(bearing(x[i]!, n[i]!, x[i + 1]!, n[i + 1]!));
    grade.push((ele[i + 1]! - ele[i]!) / (m[i + 1]! - m[i]!));
  }
  // The final point has no outgoing segment: inherit the previous one.
  heading.push(heading[last - 1]!);
  grade.push(grade[last - 1]!);
  for (let i = 0; i < last; i++) {
    turnRate.push(wrapAngle(heading[i + 1]! - heading[i]!) / (m[i + 1]! - m[i]!));
  }
  turnRate.push(0);
  return { m, heading, turnRate, grade, ele };
}

/** Linear interpolation of a per-real-point series at real distance `realM`. */
function interpAtReal(m: readonly number[], values: readonly number[], realM: number): number {
  const last = m.length - 1;
  if (realM <= m[0]!) return values[0]!;
  if (realM >= m[last]!) return values[last]!;
  let lo = 0;
  let hi = last;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (m[mid]! <= realM) lo = mid;
    else hi = mid;
  }
  const t = (realM - m[lo]!) / (m[hi]! - m[lo]!);
  return values[lo]! + (values[hi]! - values[lo]!) * t;
}

function sectorFor(sectors: readonly SectorConfig[], s: number): SectorConfig {
  for (let i = sectors.length - 1; i > 0; i--) {
    if (s >= sectors[i]!.gameStart) return sectors[i]!;
  }
  return sectors[0]!;
}

const clamp = (v: number, limit: number) => Math.max(-limit, Math.min(limit, v));

export function buildTrack(
  points: readonly CoursePoint[],
  config: TrackConfig = DEFAULT_TRACK_CONFIG,
): Track {
  const real = deriveRealProfile(points);
  const { step, sectors } = config;
  const first = sectors[0]!;
  const length = sectors[sectors.length - 1]!.gameEnd;
  const count = Math.round(length / step) + 1;

  // Step 4: piecewise compression -> raw game curvature and grade, clamped per sector.
  const sectorOf: SectorConfig[] = [];
  let kappa: number[] = [];
  let grade: number[] = [];
  for (let i = 0; i < count; i++) {
    const s = i * step;
    const sec = sectorFor(sectors, s);
    const c = (sec.realEndM - sec.realStartM) / (sec.gameEnd - sec.gameStart);
    const realM = sec.realStartM + (s - sec.gameStart) * c;
    sectorOf.push(sec);
    kappa.push(
      clamp(interpAtReal(real.m, real.turnRate, realM) * c * sec.turnScale, sec.maxCurvature),
    );
    grade.push(clamp(interpAtReal(real.m, real.grade, realM) * sec.gradeScale, sec.maxGrade));
  }

  // Blur sector seams, then re-apply each sample's own caps so limits stay hard guarantees.
  kappa = movingAverage(kappa, SMOOTH_WINDOW).map((k, i) => clamp(k, sectorOf[i]!.maxCurvature));
  grade = movingAverage(grade, SMOOTH_WINDOW).map((g, i) => clamp(g, sectorOf[i]!.maxGrade));

  // Step 5: integrate. Trapezoid for heading/elevation, midpoint heading for position.
  const startHeading = interpAtReal(real.m, real.heading, first.realStartM);
  const startEle = interpAtReal(real.m, real.ele, first.realStartM);
  const samples: TrackSample[] = [];
  let heading = startHeading;
  let x = 0;
  let y = startEle;
  let z = 0;
  for (let i = 0; i < count; i++) {
    samples.push({
      s: i * step,
      x,
      y,
      z,
      heading,
      curvature: kappa[i]!,
      grade: grade[i]!,
    });
    if (i === count - 1) break;
    const nextHeading = heading + ((kappa[i]! + kappa[i + 1]!) / 2) * step;
    const mid = (heading + nextHeading) / 2;
    x += Math.sin(mid) * step;
    z -= Math.cos(mid) * step;
    y += ((grade[i]! + grade[i + 1]!) / 2) * step;
    heading = nextHeading;
  }

  return {
    length,
    step,
    roadWidth: config.roadWidth,
    samples,
    landmarks: config.landmarks,
    sectors,
  };
}
