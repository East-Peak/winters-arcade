import { GAME } from '../game/config';
import type { Race } from '../game/types';
import type { Track } from '../track/types';
export interface CenterLine {
  readonly from: number;
  readonly to: number;
}
export const LINE_END_CLEARANCE = GAME.bump.length / 2 + 0.25;
const lines = new WeakMap<Track, CenterLine>();
const contacts = new WeakSet<Race>();
export const centerLine = (track: Track): CenterLine | null => lines.get(track) ?? null;
export const lineContact = (race: Race): boolean => contacts.has(race);
export function markCenterLine(track: Track, from: number): Track {
  lines.set(track, { from, to: from + 40 });
  return track;
}
type Position = { readonly s: number; readonly d: number };
/** Swept rider footprint against the continuous cone row, including both end caps.
 * Keep longitudinal motion when sliding down a side; end-on entry stops at the cap.
 * This never changes speed, effort or penalty state. */
export function sweepLine(line: CenterLine, before: Position, next: Position) {
  const from = line.from - LINE_END_CLEARANCE,
    to = line.to + LINE_END_CLEARANCE;
  let enter = 0,
    exit = 1;
  for (const [a, b, min, max] of [
    [before.s, next.s, from, to],
    [before.d, next.d, -0.6, 0.6],
  ]) {
    const delta = b! - a!;
    if (Math.abs(delta) < 1e-12) {
      if (a! < min! || a! > max!) return { ...next, hit: false };
    } else {
      const t1 = (min! - a!) / delta,
        t2 = (max! - a!) / delta;
      enter = Math.max(enter, Math.min(t1, t2));
      exit = Math.min(exit, Math.max(t1, t2));
    }
  }
  if (enter > exit || exit < 0 || enter > 1) return { ...next, hit: false };
  // Departing from contact is free; do not trap a rider already on the boundary.
  if (exit <= 1e-10 && (next.s < from || next.s > to || Math.abs(next.d) > 0.6))
    return { ...next, hit: false };
  if (Math.abs(before.d) >= 0.6) return { s: next.s, d: Math.sign(before.d) * 0.6, hit: true };
  const t = Math.max(0, enter - 1e-7);
  return {
    s: before.s + (next.s - before.s) * t,
    d: before.d + (next.d - before.d) * t,
    hit: true,
  };
}
/** Only called by the training adapter, never normal racing. Repeats on later laps. */
export function constrainCenterLine(before: Race, next: Race, track: Track): Race {
  const line = centerLine(track);
  if (!line) return next;
  let playerHit = false;
  const riders = next.riders.map((r, i) => {
    const old = before.riders[i]!;
    let position = { s: r.s, d: r.d };
    for (
      let lap = Math.floor(Math.min(old.s, r.s) / track.length);
      lap <= Math.floor(Math.max(old.s, r.s) / track.length);
      lap++
    ) {
      const result = sweepLine(
        { from: line.from + lap * track.length, to: line.to + lap * track.length },
        old,
        position,
      );
      if (result.hit) {
        position = result;
        if (i === 0) playerHit = true;
      }
    }
    return position.s === r.s && position.d === r.d ? r : { ...r, s: position.s, d: position.d };
  });
  const result = { ...next, riders };
  if (playerHit) contacts.add(result);
  return result;
}
export function alongside(race: Race, subject = 0): Race {
  const rider = race.riders[subject]!;
  const result = {
    ...race,
    moto: { ...race.moto, s: rider.s + 2, d: -1.8, offset: 2, watching: true, glareLeft: 1 },
  };
  if (contacts.has(race)) contacts.add(result);
  return result;
}
