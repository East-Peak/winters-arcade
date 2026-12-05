import { closeLap, meetAtSeam } from './close';
import { DEFAULT_TRACK_CONFIG } from './courses';
import { bearing, movingAverage, projectPoints, wrapAngle } from './geometry';
import { validateCourse, type Loop } from './course';
import { rideOut, type Profile } from './integrate';
import { assertClosedLoop } from './loop';
import { findSector } from './sectors';
import type { CoursePoint, SectorConfig, Track, TrackConfig, TrackSample } from './types';

const SMOOTH_WINDOW = 5;

interface RealProfile {
  /** Real distance of each segment midpoint; heading and grade are sampled here. */
  segM: number[];
  heading: number[];
  grade: number[];
  /** Real distance of each interior vertex; turn rate is sampled here. */
  vertexM: number[];
  turnRate: number[];
  /** Smoothed elevation at each real point (at `pointM`). */
  pointM: number[];
  ele: number[];
}

/**
 * Steps 1-3: project, smooth, derive. A segment's heading and grade belong at its midpoint;
 * a turn is the heading change at the vertex shared by two segments.
 */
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
  const pointM = points.map((p) => p.m);

  const segM: number[] = [];
  const heading: number[] = [];
  const grade: number[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    segM.push((pointM[i]! + pointM[i + 1]!) / 2);
    heading.push(bearing(x[i]!, n[i]!, x[i + 1]!, n[i + 1]!));
    grade.push((ele[i + 1]! - ele[i]!) / (pointM[i + 1]! - pointM[i]!));
  }
  const vertexM: number[] = [];
  const turnRate: number[] = [];
  for (let i = 1; i < heading.length; i++) {
    vertexM.push(pointM[i]!);
    turnRate.push(wrapAngle(heading[i]! - heading[i - 1]!) / (segM[i]! - segM[i - 1]!));
  }
  return { segM, heading, grade, vertexM, turnRate, pointM, ele };
}

/**
 * Linear interpolation of a series sampled at ascending `m`, clamped at the ends.
 * With `circular`, values are compass angles and interpolate along the shorter arc.
 */
function interpAtReal(
  m: readonly number[],
  values: readonly number[],
  realM: number,
  circular = false,
): number {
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
  const delta = circular ? wrapAngle(values[hi]! - values[lo]!) : values[hi]! - values[lo]!;
  const v = values[lo]! + delta * t;
  return circular ? ((v % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) : v;
}

const clamp = (v: number, limit: number) => Math.max(-limit, Math.min(limit, v));

function validate(points: readonly CoursePoint[], config: TrackConfig): void {
  if (points.length < 2) throw new RangeError('buildTrack: need at least 2 course points');
  for (let i = 1; i < points.length; i++) {
    if (!(points[i]!.m > points[i - 1]!.m)) {
      throw new RangeError(`buildTrack: point m must be strictly increasing (index ${i})`);
    }
  }
  const { step } = config;
  const { sectors } = config.course;
  validateCourse(config.course);
  if (!(step > 0)) throw new RangeError('buildTrack: step must be positive');
  if (sectors.length === 0) throw new RangeError('buildTrack: at least one sector is required');
  sectors.forEach((sec, i) => {
    const expectedStart = i === 0 ? 0 : sectors[i - 1]!.gameEnd;
    if (sec.gameStart !== expectedStart) {
      throw new RangeError(`buildTrack: sectors must be contiguous from 0 (sector "${sec.name}")`);
    }
    if (!(sec.gameEnd > sec.gameStart) || !(sec.realEndM > sec.realStartM)) {
      throw new RangeError(`buildTrack: sector "${sec.name}" must have a positive span`);
    }
  });
  const ratio = sectors[sectors.length - 1]!.gameEnd / step;
  if (Math.abs(ratio - Math.round(ratio)) > 1e-9) {
    throw new RangeError('buildTrack: track length must be a multiple of step');
  }
}

/** How far the end of a circuit's profile takes to ease onto its start, samples; and how far the bending fades in, metres. */
const SEAM_SAMPLES = 10;
const FADE = 100;
const smooth = (t: number): number => {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
};

/**
 * Step 5 for a circuit: the lap is closed (`close.ts`) before it is ridden out. The held stretch
 * and the join itself are not bent; the bending fades in over `FADE` metres either side of them, so
 * the road has no kink. The height closes in the picture only: grades stay the road data's. The closed lap is then turned as a whole to agree with the compass as well
 * as it can (the real road's bearings, taken round the lap), and its last sample is its first.
 */
function closedLap(
  open: Profile,
  loop: Loop,
  sectorOf: readonly SectorConfig[],
  realHeadings: readonly number[],
): TrackSample[] {
  const { step } = open;
  const length = (open.curvature.length - 1) * step;
  const [holdFrom, holdTo] = loop.hold ?? [-Infinity, -Infinity];
  const curvature = meetAtSeam(open.curvature, SEAM_SAMPLES);
  // The picture's slope ends as it begins; the grade a rider feels is not eased, or changed at all.
  const drawn = meetAtSeam(open.grade, SEAM_SAMPLES);
  const free = curvature.map((_, i) => {
    const s = i * step;
    const offHold = Math.max(smooth((holdFrom - s) / FADE), smooth((s - holdTo) / FADE));
    return Math.min(smooth(s / FADE), smooth((length - s) / FADE), offHold);
  });
  const closed = closeLap({
    step,
    startHeading: open.heading,
    curvature,
    grade: drawn,
    maxCurvature: sectorOf.map((sec) => sec.maxCurvature),
    free,
  });
  const ride = (heading: number): TrackSample[] =>
    rideOut({ ...open, curvature: closed.curvature, rise: closed.rise, heading });
  let sin = 0;
  let cos = 0;
  ride(open.heading).forEach((sample, i) => {
    const off = wrapAngle(realHeadings[i]! - sample.heading);
    sin += Math.sin(off);
    cos += Math.cos(off);
  });
  const samples = ride(open.heading + Math.atan2(sin, cos));
  const start = samples[0]!;
  const end = samples[samples.length - 1]!;
  const turns = Math.round((end.heading - start.heading) / (2 * Math.PI));
  samples[samples.length - 1] = {
    ...end,
    x: start.x,
    y: start.y,
    z: start.z,
    heading: start.heading + turns * 2 * Math.PI,
  };
  return samples;
}

export function buildTrack(
  points: readonly CoursePoint[],
  config: TrackConfig = DEFAULT_TRACK_CONFIG,
): Track {
  validate(points, config);
  const real = deriveRealProfile(points);
  const { step } = config;
  const { sectors } = config.course;
  const first = sectors[0]!;
  const length = sectors[sectors.length - 1]!.gameEnd;
  const count = Math.round(length / step) + 1;

  // Step 4: piecewise compression -> raw game curvature and grade, clamped per sector.
  const sectorOf: SectorConfig[] = [];
  let kappa: number[] = [];
  let grade: number[] = [];
  const realHeadings: number[] = [];
  for (let i = 0; i < count; i++) {
    const s = i * step;
    const sec = findSector(sectors, s);
    const c = (sec.realEndM - sec.realStartM) / (sec.gameEnd - sec.gameStart);
    const realM = sec.realStartM + (s - sec.gameStart) * c;
    sectorOf.push(sec);
    realHeadings.push(interpAtReal(real.segM, real.heading, realM, true));
    kappa.push(
      clamp(interpAtReal(real.vertexM, real.turnRate, realM) * c * sec.turnScale, sec.maxCurvature),
    );
    grade.push(clamp(interpAtReal(real.segM, real.grade, realM) * sec.gradeScale, sec.maxGrade));
  }

  // Blur sector seams, then re-apply each sample's own caps so limits stay hard guarantees.
  kappa = movingAverage(kappa, SMOOTH_WINDOW).map((k, i) => clamp(k, sectorOf[i]!.maxCurvature));
  grade = movingAverage(grade, SMOOTH_WINDOW).map((g, i) => clamp(g, sectorOf[i]!.maxGrade));

  // Step 5: integrate. Trapezoid for heading/elevation, midpoint heading for position.
  const startHeading = interpAtReal(real.segM, real.heading, first.realStartM, true);
  const startEle = interpAtReal(real.pointM, real.ele, first.realStartM);
  const open = { step, heading: startHeading, height: startEle, curvature: kappa, grade };
  const samples = config.course.loop
    ? closedLap(open, config.course.loop, sectorOf, realHeadings)
    : rideOut(open);

  const track: Track = {
    length,
    step,
    roadWidth: config.roadWidth,
    samples,
    realHeadings,
    course: config.course,
  };
  assertClosedLoop(track);
  return track;
}
