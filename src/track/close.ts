import { rideOut } from './integrate';

/**
 * Closing a lap. A compressed lap does not come back to its start: the caps clip its corners and
 * each sector is squeezed by its own amount, so the turns and the heights no longer add up. This
 * bends the free road by the least it can (least squares, weighted by `free`) until the end of
 * the lap meets its start in place, heading and height. Pure numbers; `build.ts` uses it.
 */
export interface OpenLap {
  readonly step: number;
  readonly startHeading: number;
  readonly curvature: readonly number[];
  readonly grade: readonly number[];
  /** The cap at each sample: the closed lap keeps inside them. */
  readonly maxCurvature: readonly number[];
  readonly maxGrade: readonly number[];
  /** How free each sample is to change, 0 (held exactly) to 1. */
  readonly free: readonly number[];
}

/** The most the lap's heading may move in one pass, radians: keeps the solve inside what a straight-line step can see. */
const MOST_TURN_A_PASS = 0.3;
const PASSES = 200;
/** Close enough: metres, and radians. */
const DONE = 1e-9;
/** The bend has stopped moving: radians of heading anywhere on the lap in one pass. */
const SETTLED = 1e-7;

const clamp = (v: number, limit: number): number => Math.max(-limit, Math.min(limit, v));

/** Solves a 3 x 3 system by Cramer's rule; null when it has no single answer. */
function solve3(a: readonly number[][], r: readonly number[]): [number, number, number] | null {
  const det = (m: readonly number[][]): number =>
    m[0]![0]! * (m[1]![1]! * m[2]![2]! - m[1]![2]! * m[2]![1]!) -
    m[0]![1]! * (m[1]![0]! * m[2]![2]! - m[1]![2]! * m[2]![0]!) +
    m[0]![2]! * (m[1]![0]! * m[2]![1]! - m[1]![1]! * m[2]![0]!);
  const d = det(a);
  if (!(Math.abs(d) > 0)) return null;
  const swap = (col: number): number =>
    det(a.map((row, i) => row.map((v, j) => (j === col ? r[i]! : v))));
  return [swap(0) / d, swap(1) / d, swap(2) / d];
}

/** The last `over` samples eased onto the first sample's value, so a lap ends as it begins. */
export function meetAtSeam(values: readonly number[], over: number): number[] {
  const last = values.length - 1;
  const first = values[0] as number;
  return values.map((v, i) => {
    const t = Math.max(0, 1 - (last - i) / over);
    return v + (first - v) * t * t * (3 - 2 * t);
  });
}

function closePlan(lap: OpenLap): number[] {
  const { step, free, maxCurvature: cap, curvature: given } = lap;
  const n = given.length;
  const flat = new Array<number>(n).fill(0);
  // The trapezoid's weight of each sample.
  const weight = (i: number): number => (i === 0 || i === n - 1 ? step / 2 : step);
  let kappa = [...given];
  let turns = 0;
  for (let pass = 0; pass < PASSES; pass++) {
    const road = rideOut({
      step,
      heading: lap.startHeading,
      height: 0,
      curvature: kappa,
      grade: flat,
    });
    const end = road[n - 1]!;
    const turned = end.heading - lap.startHeading;
    // The whole turns the lap is nearest to making, and never none: fixed on the first pass.
    if (pass === 0) turns = Math.round(turned / (2 * Math.PI)) || (turned < 0 ? -1 : 1);
    const miss = [turns * 2 * Math.PI - turned, -end.x, -end.z];
    const closed = Math.abs(miss[0]!) < DONE && Math.hypot(miss[1]!, miss[2]!) < DONE;
    // What a little more curvature at a sample does to the end: it turns everything after it.
    const lever = road.map((p) => [1, -(end.z - p.z), end.x - p.x]);
    // A sample at its cap stays there; the rest share the bending by how free they are.
    const give = kappa.map((k, i) => (Math.abs(k) >= cap[i]! ? 0 : free[i]!));
    const normal = [0, 1, 2].map((a) =>
      [0, 1, 2].map((b) =>
        lever.reduce((sum, l, i) => sum + give[i]! * weight(i) * l[a]! * l[b]!, 0),
      ),
    );
    // The least bending is asked of the whole change from the lap as given, not of this pass alone:
    // the bend so far is put back into what is asked for, and solved again on the road as it now is.
    const sofar = kappa.map((k, i) => (give[i]! > 0 ? k - given[i]! : 0));
    const asked = miss.map(
      (m, a) => m + lever.reduce((sum, l, i) => sum + weight(i) * l[a]! * sofar[i]!, 0),
    );
    const lambda = solve3(normal, asked);
    if (!lambda) break;
    const move = lever.map(
      (l, i) => give[i]! * (l[0]! * lambda[0] + l[1]! * lambda[1] + l[2]! * lambda[2]) - sofar[i]!,
    );
    let swing = 0;
    let most = 0;
    move.forEach((b, i) => {
      swing += b * weight(i);
      most = Math.max(most, Math.abs(swing));
    });
    // Closed, and nothing left to give back: the least bending there is.
    if (closed && most < SETTLED) return kappa;
    const scale = most > MOST_TURN_A_PASS ? MOST_TURN_A_PASS / most : 1;
    kappa = kappa.map((k, i) => clamp(k + scale * move[i]!, cap[i]!));
  }
  throw new RangeError('track: the lap cannot be closed inside its curvature caps');
}

function closeHeight(lap: OpenLap): number[] {
  const { step, free, maxGrade: cap } = lap;
  const n = lap.grade.length;
  const rise = (grade: readonly number[]): number => {
    let y = 0;
    for (let i = 0; i < n - 1; i++) y += ((grade[i]! + grade[i + 1]!) / 2) * step;
    return y;
  };
  if (Math.abs(rise(lap.grade)) < DONE) return [...lap.grade];
  let lift = 0;
  let grade = [...lap.grade];
  for (let pass = 0; pass < PASSES; pass++) {
    const off = rise(grade);
    if (Math.abs(off) < DONE) return grade;
    // The free road still inside its cap shares what is left.
    const give = grade.map((g, i) => (Math.abs(g) >= cap[i]! ? 0 : free[i]!));
    const room = rise(give);
    if (!(room > 0)) break;
    lift -= off / room;
    grade = lap.grade.map((g, i) => clamp(g + lift * free[i]!, cap[i]!));
  }
  throw new RangeError('track: the lap cannot be closed inside its grade caps');
}

/** The lap's curvature and grade, changed as little as closes it. */
export function closeLap(lap: OpenLap): { curvature: number[]; grade: number[] } {
  return { curvature: closePlan(lap), grade: closeHeight(lap) };
}
