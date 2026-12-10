import type { Track } from '../track/types';
import { createRace, stepRace, settleRace } from '../game/race';
import { fieldPlan } from '../game/field';
import { rosterFor } from '../game/roster';
import { drawAt } from '../game/chance';
import { widthLane } from '../game/widthRace';
import { holdLaneSteer, clamp } from '../game/dynamics';
import { sampleAt } from '../track/query';
import { GAME } from '../game/config';
import type { Race } from '../game/types';

type Point = { s: number; d: number };
export function packDimensions(riders: readonly Point[]) {
  const s = riders.map((r) => r.s),
    d = riders.map((r) => r.d);
  let row = 0;
  for (const a of riders)
    row = Math.max(row, riders.filter((b) => b.s >= a.s && b.s < a.s + GAME.bump.length).length);
  return {
    length: Math.max(...s) - Math.min(...s) + GAME.bump.length,
    width: Math.max(...d) - Math.min(...d) + GAME.bump.width,
    row,
  };
}
export function crossingPack(
  at: number,
  before: readonly Point[],
  after: readonly Point[],
  index: number,
) {
  const fraction = (at - before[index]!.s) / (after[index]!.s - before[index]!.s);
  return {
    fraction,
    ...packDimensions(
      before.map((r, i) => ({
        s: r.s + (after[i]!.s - r.s) * fraction,
        d: r.d + (after[i]!.d - r.d) * fraction,
      })),
    ),
  };
}
export function pinchDelay(
  entry: readonly (number | null)[],
  exit: readonly (number | null)[],
): number | null {
  if (entry.some((x) => x === null) || exit.some((x) => x === null)) return null;
  const order = entry.map((_, i) => i).sort((a, b) => entry[a]! - entry[b]! || a - b);
  const lead = order[0]!,
    tail = order.slice(-Math.ceil(order.length / 4));
  return (
    tail.reduce((sum, i) => sum + (exit[i]! - entry[i]!) - (exit[lead]! - entry[lead]!), 0) /
    tail.length
  );
}
export class SustainedPasses {
  readonly passes: number[] = [];
  private readonly pairs = new Map<
    string,
    { order: number; candidate: number; since: number; at: number }
  >();
  constructor(private readonly count: number) {}
  observe(time: number, riders: readonly { s: number; finishTime?: number | null }[]) {
    for (let i = 0; i < this.count; i++)
      for (let j = i + 1; j < this.count; j++) {
        if (riders[i]!.finishTime != null || riders[j]!.finishTime != null) continue;
        const order = Math.sign(riders[i]!.s - riders[j]!.s);
        if (!order) continue;
        const key = `${i}/${j}`,
          prev = this.pairs.get(key);
        if (!prev) {
          this.pairs.set(key, { order, candidate: order, since: time, at: 0 });
          continue;
        }
        if (order === prev.order) {
          prev.candidate = order;
          continue;
        }
        if (order !== prev.candidate) {
          prev.candidate = order;
          prev.since = time;
          prev.at = Math.max(riders[i]!.s, riders[j]!.s);
        } else if (time - prev.since >= 1) {
          this.passes.push(prev.at);
          prev.order = order;
        }
      }
  }
}
const control = (race: Race, track: Track, action = false) => {
  const me = race.riders[0]!,
    lane = widthLane(track, me, race.riders);
  return {
    steer: clamp((lane - me.d) * 2 + holdLaneSteer(me.v, sampleAt(track, me.s).curvature), -1, 1),
    action,
  };
};
const relative = (r: Race) =>
  r.riders[0]!.s - r.riders.slice(1).reduce((s, r) => s + r.s, 0) / (r.riders.length - 1);
function attackGain(race: Race, track: Track) {
  let attack = race,
    controlRace = race;
  let launched = false;
  for (let i = 0; i < 15 / GAME.dt; i++) {
    attack = stepRace(attack, control(attack, track, i === 0), track);
    if (i === 0) launched = attack.events.some((e) => e.type === 'attack');
    controlRace = stepRace(controlRace, control(controlRace, track), track);
  }
  return { gain: relative(attack) - relative(controlRace), launched };
}

/** Fixed protocols: Cats preserves its original game-meter attack triggers. */
export function widthStudyProtocol(id: string) {
  switch (id) {
    case 'cats-hill-classic':
      return {
        pinches: [
          [196.47, 236.47],
          [513.45, 553.45],
          [975.31, 1015.31],
        ],
        attacks: [480, 850],
        attacksAreReal: false,
      };
    case 'oakland-grand-prix':
      return { pinches: [[450, 525]], attacks: [420, 650], attacksAreReal: true };
    case 'nevada-city':
      return {
        pinches: [
          [400, 475],
          [1025, 1100],
          [1200, 1275],
        ],
        attacks: [370, 900],
        attacksAreReal: true,
      };
    default:
      throw new Error(`width study: no protocol for ${id}`);
  }
}

/** Paired roster/slot variation; the same seed never changes between width conditions. */
export function runWidthStudy(track: Track, size: number, seed: number, clock: () => number) {
  const plan = fieldPlan(size, size > 20 ? { megaPack: true } : undefined);
  const slots = plan.map((_, i) => i).sort((a, b) => drawAt(seed, 1, a) - drawAt(seed, 1, b));
  const roster = rosterFor(
    track.course,
    plan.map((r, i) => ({
      ...r,
      slot: slots[i]!,
      strength: r.strength * (0.996 + 0.008 * drawAt(seed, 2, i)),
    })),
  );
  let race = createRace(track, roster);
  const toGame = (real: number) => {
    const sector = track.widthProfile!.mapping.find((m) => real <= m.realEndM)!;
    return (
      sector.gameStart +
      ((real - sector.realStartM) * (sector.gameEnd - sector.gameStart)) /
        (sector.realEndM - sector.realStartM)
    );
  };
  const protocol = widthStudyProtocol(track.course.id);
  const pinches = protocol.pinches.map((pair) => pair.map(toGame));
  const crossings = pinches.map(() => [
    Array<number | null>(size).fill(null),
    Array<number | null>(size).fill(null),
  ]);
  const pinchSnapshots: ({ pinch: number; edge: number; rider: number; time: number } & ReturnType<
    typeof crossingPack
  >)[] = [];
  const samples: { s: number; length: number; width: number; row: number }[] = [];
  const passes = new SustainedPasses(size),
    times: number[] = [];
  let contacts = 0,
    stalls = 0,
    overlaps = 0;
  let previousContacts = new Set<string>();
  const slow = Array<number>(size).fill(0),
    stalled = Array<boolean>(size).fill(false);
  const launched = [false, false];
  const attackAt = protocol.attacksAreReal ? protocol.attacks.map(toGame) : protocol.attacks,
    gains: (number | null)[] = [null, null];
  for (let step = 0; step < 240 / GAME.dt; step++) {
    const before = race,
      input = control(race, track);
    const t0 = clock();
    race =
      race.phase === 'racing' ? stepRace(race, input, track) : settleRace(race, track, GAME.dt);
    const took = clock() - t0;
    if (step > 600) times.push(took);
    for (let p = 0; p < pinches.length; p++)
      for (let e = 0; e < 2; e++) {
        const at = pinches[p]![e]!;
        race.riders.forEach((r, i) => {
          const old = before.riders[i]!;
          if (crossings[p]![e]![i] === null && old.s < at && r.s >= at) {
            const snapshot = crossingPack(at, before.riders, race.riders, i);
            const time = before.time + GAME.dt * snapshot.fraction;
            crossings[p]![e]![i] = time;
            pinchSnapshots.push({ pinch: p, edge: e, rider: i, time, ...snapshot });
          }
        });
      }
    const contact = new Set<string>();
    for (let i = 0; i < size; i++) {
      const r = race.riders[i]!;
      slow[i] = r.v < 1 && r.finishTime === null ? slow[i]! + GAME.dt : 0;
      if (slow[i]! > 1 && !stalled[i]) {
        stalls++;
        stalled[i] = true;
      }
      if (slow[i] === 0) stalled[i] = false;
      for (let j = 0; j < i; j++) {
        const o = race.riders[j]!,
          ds = Math.abs(r.s - o.s),
          dd = Math.abs(r.d - o.d);
        if (ds < GAME.bump.length - 1e-7 && dd < GAME.bump.width - 1e-7) overlaps++;
        if (
          r.finishTime === null &&
          o.finishTime === null &&
          ds < GAME.bump.length + 0.002 &&
          dd < GAME.bump.width + 0.002
        ) {
          const key = `${j}/${i}`;
          contact.add(key);
          if (!previousContacts.has(key)) contacts++;
        }
      }
    }
    previousContacts = contact;
    if (step % 6 === 0) passes.observe(race.time, race.riders);
    if (step % 60 === 0)
      samples.push({ s: Math.max(...race.riders.map((r) => r.s)), ...packDimensions(race.riders) });
    for (let a = 0; a < 2; a++)
      if (gains[a] === null && race.riders[0]!.s >= attackAt[a]!) {
        const trial = attackGain(race, track);
        gains[a] = trial.gain;
        launched[a] = trial.launched;
      }
    if (race.riders.every((r) => r.finishTime !== null)) break;
  }
  times.sort((a, b) => a - b);
  return {
    size,
    seed,
    finished: race.riders.filter((r) => r.finishTime !== null).length,
    seconds: race.time,
    samples,
    pinchSnapshots,
    pinchDelay: crossings.map((c) => pinchDelay(c[0]!, c[1]!)),
    passes: passes.passes,
    contacts,
    stalls,
    overlaps,
    attackGain: gains,
    launched,
    stepMs: {
      median: times[Math.floor(times.length / 2)],
      p95: times[Math.floor(times.length * 0.95)],
    },
  };
}
