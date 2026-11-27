import { describe, expect, it } from 'vitest';
import { loadSliceTrack } from '../track';
import { AI } from './ai';
import { INTENTS } from './brain';
import { GAME } from './config';
import { stepRace } from './race';
import { scene, type Spot } from './testScene';
import type { Control, Race, Rider } from './types';

/*
 * Braking and contact, on a straight road (no bend, so where a rider rides across the road makes
 * no difference to how far it gets and a step's displacement is exactly speed × dt).
 *
 * Anticipation: an AI rider brakes for a slower wheel in its line, within AI.brakeDecel.
 * The road: every rider, the player too, is slowed at no more than AI.contactDecel when it is
 * about to run into a slower wheel in its line. Contact: when it still happens, a rider is held
 * a bump length behind the wheel, never moved backward, and its speed is what its position says.
 */

const slice = loadSliceTrack();
const track = { ...slice, samples: slice.samples.map((s) => ({ ...s, curvature: 0 })) };
const still: Control = { steer: 0, action: false };
const STEP = GAME.dt;

const far = { s: 5, d: 1.8 };
/** A rider the policy leaves alone: steady, low-powered, never drafting, so its speed is easy to read. */
const slow = (s: number, v: number, d = 2.0): Spot => ({
  s,
  d,
  v,
  profile: { strength: 0.45, drafts: false, takesBottle: false, attacksAt: [], lane: d },
});
const sitter = (s: number, v: number, d = 2.0): Spot => ({
  s,
  d,
  v,
  profile: { drafts: true, takesBottle: false, attacksAt: [], lane: d },
});
/** Time 5 s: the rider at index 1 is outside its turn at the front. */
const at = (race: Race, time = 5): Race => ({ ...race, time });

interface Trace {
  readonly races: Race[];
}
function ride(start: Race, seconds: number, control: Control = still): Trace {
  const races = [start];
  let race = start;
  for (let i = 0; i < Math.round(seconds / STEP) && race.phase === 'racing'; i++) {
    race = stepRace(race, control, track);
    races.push(race);
  }
  return { races };
}
const rider = (race: Race, i: number): Rider => race.riders[i] as Rider;

/** The biggest speed lost in one step by rider `i`, and the smallest gap to rider `j` ahead of it. */
function worst(trace: Trace, i: number, j: number): { loss: number; gap: number } {
  let loss = 0;
  let gap = Infinity;
  trace.races.forEach((race, k) => {
    gap = Math.min(gap, rider(race, j).s - rider(race, i).s);
    const prev = trace.races[k - 1];
    if (prev) loss = Math.max(loss, rider(prev, i).v - rider(race, i).v);
  });
  return { loss, gap };
}

describe('an AI rider closing on a slower wheel', () => {
  // 40 m back at 20 m/s on a wheel doing about 7: three and a half seconds to the bump length if nobody brakes.
  const start = at(scene([far, sitter(100, 20), slow(140, 7)]), 4);
  const trace = ride(start, 6);

  it('brakes early and gently: no step loses more than its braking limit (plus the pull of the road)', () => {
    expect(worst(trace, 1, 2).loss).toBeLessThanOrEqual(AI.brakeDecel * STEP + 0.03);
  });

  it('never meets the wheel: it stays beyond the bump length the whole way', () => {
    expect(worst(trace, 1, 2).gap).toBeGreaterThanOrEqual(GAME.bump.length);
  });

  it('comes down to the wheel’s speed and sits on it', () => {
    const end = trace.races[trace.races.length - 1] as Race;
    expect(rider(end, 1).v - rider(end, 2).v).toBeLessThan(2.5);
    expect(rider(end, 2).s - rider(end, 1).s).toBeGreaterThanOrEqual(GAME.bump.length);
  });

  it('does not brake when it is a rider who comes through (no drafting): it runs on at speed', () => {
    const through = at(
      scene([
        far,
        { ...sitter(100, 20), profile: { ...sitter(100, 20).profile, drafts: false } },
        slow(140, 7),
      ]),
      4,
    );
    const t = ride(through, 1.5);
    const last = t.races[t.races.length - 1] as Race;
    expect(rider(last, 1).v).toBeGreaterThan(18);
  });
});

describe('the road, for every rider: running up to a slower wheel', () => {
  // The player, who anticipates nothing, 30 m behind a wheel doing about 7, at 20.
  const start = scene([{ s: 100, d: 2.0, v: 20 }, slow(130, 7)]);
  const trace = ride(start, 3);

  it('spreads the loss over the last stretch: well under half the old one-step loss', () => {
    // A player who can still steer clear is not slowed (see "a pass that clears"): the road starts
    // when steering could no longer save them, a few steps before contact. Before braking they
    // lost the whole 13 m/s closing speed in one step.
    expect(worst(trace, 0, 1).loss).toBeLessThan(0.5 * 13);
    // …and every step on the way down to that is within the road's limit.
    const steps = trace.races.map((race, k) => {
      const prev = trace.races[k - 1];
      return prev ? rider(prev, 0).v - rider(race, 0).v : 0;
    });
    expect(steps.filter((loss) => loss > AI.contactDecel * STEP + 0.03).length).toBeLessThanOrEqual(
      2,
    );
  });

  it('keeps them a bump length behind, never closer', () => {
    expect(worst(trace, 0, 1).gap).toBeGreaterThanOrEqual(GAME.bump.length - 1e-9);
  });

  it('never moves a rider backward, and its speed is the ground it covers (on a straight road)', () => {
    trace.races.forEach((race, k) => {
      const prev = trace.races[k - 1];
      if (!prev) return;
      race.riders.forEach((r, i) => {
        const moved = r.s - rider(prev, i).s;
        expect(moved).toBeGreaterThanOrEqual(0);
        expect(Math.abs(moved - r.v * STEP)).toBeLessThan(2e-3);
      });
    });
  });
});

describe('contact that cannot be avoided', () => {
  // A wheel that is suddenly slow (a rider held, or down at the bales) with no room to brake in.
  const hit = (gap: number, vWheel: number): Trace =>
    ride(scene([{ s: 100, d: 2.0, v: 20 }, slow(100 + gap, vWheel)]), 0.5);

  it('is resolved at the bump length: never through the wheel, never backward', () => {
    const t = hit(GAME.bump.length + 0.1, 6);
    expect(worst(t, 0, 1).gap).toBeGreaterThanOrEqual(GAME.bump.length - 1e-9);
    t.races.forEach((race, k) => {
      const prev = t.races[k - 1];
      if (prev) expect(rider(race, 0).s).toBeGreaterThanOrEqual(rider(prev, 0).s);
    });
  });

  it('gives a speed that is the ground actually covered, step by step', () => {
    const t = hit(GAME.bump.length + 0.1, 6);
    t.races.forEach((race, k) => {
      const prev = t.races[k - 1];
      if (!prev) return;
      const r = rider(race, 0);
      expect(Math.abs(r.s - rider(prev, 0).s - r.v * STEP)).toBeLessThan(2e-3);
    });
  });

  it('does not lose more than it is closing at, and not all of it in one step when it was in range', () => {
    const t = hit(GAME.bump.length + 0.1, 6);
    const lossOfAll = rider(t.races[0] as Race, 0).v - rider(t.races[1] as Race, 0).v;
    // The old rule took the whole 14 m/s at once; the speed now follows the ground it covered.
    expect(lossOfAll).toBeLessThan(0.6 * 14);
  });

  it('a rider that begins inside the bump length makes no ground and is not stopped dead', () => {
    // Level, a hand apart across the road. The higher index is held where it is until the wheel
    // pulls away; it keeps the lesser of its speed and the wheel's, and never moves backward.
    const t = ride(scene([far, slow(300, 12, 2.0), slow(300, 12, 2.2)]), 0.3);
    const first = rider(t.races[1] as Race, 2);
    expect(first.s).toBe(300);
    expect(first.v).toBeGreaterThan(11);
    t.races.forEach((race, k) => {
      const prev = t.races[k - 1];
      if (prev) expect(rider(race, 2).s).toBeGreaterThanOrEqual(rider(prev, 2).s);
    });
    // …and it never gets closer to the wheel than it started, while it is in its line.
    t.races.forEach((race) => {
      const wheelAhead = rider(race, 1);
      const me = rider(race, 2);
      if (Math.abs(wheelAhead.d - me.d) < GAME.bump.width) {
        expect(wheelAhead.s - me.s).toBeGreaterThanOrEqual(0 - 1e-9);
      }
    });
  });
});

describe('a rider that begins inside the bump length', () => {
  // The rule: its speed is the ground it covered, never below the lesser of its own and the wheel's.
  const behind = (own: number, wheelV: number, gap: number): { v: number; wheelV: number } => {
    const next = stepRace(scene([far, slow(300, wheelV), sitter(300 - gap, own)]), still, track);
    return { v: rider(next, 2).v, wheelV: rider(next, 1).v };
  };

  it('keeps the wheel’s speed when it is the slower: 12 behind a wheel at 8 is 8', () => {
    const got = behind(12, 8, 1);
    expect(got.v).toBeCloseTo(got.wheelV, 6);
    expect(got.v).toBeLessThan(8.5);
  });

  it('keeps its own speed when that is the slower: 8 behind a wheel at 12 is 8', () => {
    const got = behind(8, 12, 1);
    expect(got.v).toBeGreaterThan(7.9);
    expect(got.v).toBeLessThan(8.2);
  });

  it('is not nearly frozen when the wheel pulls away by a little more than the overlap', () => {
    // 2.1 m behind a wheel at 17.7: the wheel frees only a third of the step, the old rule left 4 of 16.5.
    const got = behind(16.55, 17.7, 2.1);
    expect(got.v).toBeGreaterThan(16);
  });
});

describe('a chain of riders in one line', () => {
  // Four nose to tail at 17 m/s, the front one suddenly down at 6.
  const chain = (): Race =>
    scene([
      { s: 293, d: 1.8, v: 17 },
      slow(300, 6, 1.8),
      { s: 297.6, d: 1.8, v: 17, profile: { drafts: false, takesBottle: false, attacksAt: [] } },
      { s: 295.3, d: 1.8, v: 17, profile: { drafts: false, takesBottle: false, attacksAt: [] } },
    ]);
  const trace = ride(chain(), 1);
  /** Front to back on the road: riders 1, 2, 3, then the player (0). */
  const order = [1, 2, 3, 0];

  it('is resolved front to back: each rider against the one ahead as that rider ended the step', () => {
    for (const race of trace.races) {
      for (let k = 1; k < order.length; k++) {
        const ahead = rider(race, order[k - 1] as number);
        const back = rider(race, order[k] as number);
        // Held while they are in one another's line; free once they have gone round.
        if (Math.abs(ahead.d - back.d) < GAME.bump.width) {
          expect(ahead.s - back.s).toBeGreaterThanOrEqual(GAME.bump.length - 1e-9);
        }
      }
    }
  });

  it('never moves anyone backward, and keeps every speed equal to the ground covered', () => {
    trace.races.forEach((race, k) => {
      const prev = trace.races[k - 1];
      if (!prev) return;
      race.riders.forEach((r, i) => {
        const moved = r.s - rider(prev, i).s;
        expect(moved).toBeGreaterThanOrEqual(0);
        expect(Math.abs(moved - r.v * STEP)).toBeLessThan(2e-3);
      });
    });
  });

  it('brings everyone down to the front rider’s speed, and nobody below it', () => {
    const end = trace.races[trace.races.length - 1] as Race;
    const front = rider(end, 1).v;
    for (const i of [2, 3, 0]) {
      expect(rider(end, i).v).toBeGreaterThanOrEqual(front - 1e-6);
      expect(rider(end, i).v).toBeLessThan(front + 2);
    }
  });

  it('spreads the loss over the chain: no single step takes more than the closing speed', () => {
    for (const i of [2, 3, 0])
      expect(worst(trace, i, order[order.indexOf(i) - 1] as number).loss).toBeLessThan(11.01);
  });
});

describe('getting boxed in is still real racing', () => {
  it('holds a rider behind a wheel it cannot pass, a wall of riders either side', () => {
    // A slow wheel in the middle of the road with a rider close either side: no room to go round.
    const start = scene([
      far,
      sitter(100, 20, 2.0),
      slow(115, 8, 2.0),
      slow(113, 8, 1.2),
      slow(113, 8, 2.8),
    ]);
    const t = ride(at(start, 4), 4, still);
    const { gap } = worst(t, 1, 2);
    expect(gap).toBeGreaterThanOrEqual(GAME.bump.length - 1e-9);
    const end = t.races[t.races.length - 1] as Race;
    // Still on its wheel at the end: behind it, close, at about its speed.
    expect(rider(end, 2).s - rider(end, 1).s).toBeLessThan(GAME.bump.length + 3);
    expect(Math.abs(rider(end, 1).v - rider(end, 2).v)).toBeLessThan(2);
  });
});

describe('a pass that clears is clean, as it was before braking', () => {
  // The player swings out round a slower wheel. The road's slowing must not cost a pass the rider
  // can still make: these are the numbers the game gave before braking (v1), to the centimetre.
  const wheel = (s: number, v: number): Spot => slow(s, v, 2.0);
  /** Pushing on, full steer to the right from step `late`, 2 s: where the player is and how fast. */
  function pull(vp: number, vw: number, gap: number, late: number) {
    let race = scene([{ s: 300, d: 2.0, v: vp }, wheel(300 + gap, vw)]);
    let loss = 0;
    for (let k = 0; k < 2 / STEP; k++) {
      const steer = k >= late && rider(race, 0).d < 2.8 ? 1 : 0;
      const next = stepRace(race, { steer, action: false, push: true }, track);
      loss = Math.max(loss, rider(race, 0).v - rider(next, 0).v);
      race = next;
    }
    return { s: rider(race, 0).s, v: rider(race, 0).v, loss };
  }

  it.each([
    ['20 vs 12 at 5 m, out at once', 20, 12, 5, 0, 341.6159485, 21.20895],
    ['20 vs 12 at 5 m, out 10 steps late', 20, 12, 5, 10, 341.6159485, 21.20895],
    ['18 vs 14 at 3 m, out at once', 18, 14, 3, 0, 338.1599797, 19.75402],
    ['18 vs 14 at 3 m, out 5 steps late', 18, 14, 3, 5, 338.1599797, 19.75402],
    ['20 vs 8 at 10 m, out 15 steps late', 20, 8, 10, 15, 341.5889662, 21.22633],
  ])('%s: no loss, same ground as before braking', (_name, vp, vw, gap, late, s, v) => {
    const got = pull(vp, vw, gap, late);
    expect(got.loss).toBeLessThan(0.05);
    expect(got.s).toBeCloseTo(s, 1);
    expect(got.v).toBeCloseTo(v, 1);
  });

  it('is still smoothed when the rider rides straight into the wheel: the same ground after 3 s, a smaller one-step loss', () => {
    // 20 vs 8, 10 m back: before braking the speed was lost in one step (11.95 m/s) and the rider
    // sat at 335.698 m after 3 s.
    let race = scene([{ s: 300, d: 2.0, v: 20 }, wheel(310, 8)]);
    let loss = 0;
    for (let k = 0; k < 3 / STEP; k++) {
      const next = stepRace(race, { steer: 0, action: false, push: true }, track);
      loss = Math.max(loss, rider(race, 0).v - rider(next, 0).v);
      race = next;
    }
    expect(rider(race, 0).s).toBeCloseTo(335.698, 1);
    expect(loss).toBeLessThan(0.75 * 11.95); // measured 8.5
  });

  it('applies to an AI rider swinging out too: the road lets it pass, whatever drives it', () => {
    // Same geometry, the rider is index 1 with a steer of its own: it does not slow while it can steer clear.
    let race = scene([
      far,
      {
        s: 300,
        d: 2.0,
        v: 20,
        profile: { strength: 1, drafts: false, takesBottle: false, attacksAt: [], lane: 3.0 },
      },
      wheel(305, 12),
    ]);
    let loss = 0;
    for (let k = 0; k < 1.5 / STEP; k++) {
      const next = stepRace(race, still, track);
      loss = Math.max(loss, rider(race, 1).v - rider(next, 1).v);
      race = next;
    }
    expect(loss).toBeLessThan(0.3);
  });
});

describe('a control cap is for AI riders only', () => {
  it('is ignored for the player: its only automatic slowing is the road rule', () => {
    const race = scene([{ s: 300, d: 2.0, v: 20 }, slow(500, 7)]);
    const capped = stepRace(race, { steer: 0, action: false, cap: 5 }, track);
    const free = stepRace(race, still, track);
    expect(rider(capped, 0).v).toBe(rider(free, 0).v);
  });
});

describe('an AI rider’s own ceiling is limited by AI.brakeDecel, not the road’s limit', () => {
  it('sheds about brakeDecel x dt a step on an empty road when it asks for a slower ceiling', () => {
    const table = {
      ...INTENTS,
      slow: { think: () => ({ control: { steer: 0, action: false, cap: 10 } }) },
    };
    const race = scene([far, sitter(100, 20)]);
    const asked = {
      ...race,
      riders: race.riders.map((r, i) =>
        i === 1 ? { ...r, brain: { intent: 'slow', memory: {} } } : r,
      ),
    };
    const next = stepRace(asked, still, track, table);
    const loss = rider(asked, 1).v - rider(next, 1).v;
    expect(loss).toBeGreaterThan(AI.brakeDecel * STEP - 0.05);
    expect(loss).toBeLessThan(AI.brakeDecel * STEP + 0.03);
  });

  // Not a promise of the spec ("no instant 20 m/s loss") but what the sim does today, pinned so a
  // change to it is seen. On the shipped course, bales (rows from 1220 m, right side, wall at
  // 4.2 m) stop a rider at once to GAME.bales.speed: that stop is the lead rider's own, and was
  // there before braking. The follower is held a bump length behind where the lead is left, and
  // its speed is the ground that leaves it: 35 m/s becomes about 13 m/s in one step.
  it('contact never takes 20 m/s in one step: behind a rider who stops dead on the bales, the loss is spread over two', () => {
    const start = scene([
      { s: 1220, d: 3.9, v: 35 },
      { s: 1222.4, d: 4.3, v: 35 },
    ]);
    const one = stepRace(start, still, slice);
    const [follower, lead] = one.riders as [Rider, Rider];
    expect(lead.v).toBe(GAME.bales.speed);
    expect(35 - follower.v).toBeLessThan(20);
    expect(follower.v).toBeCloseTo(35 - GAME.bump.maxLoss, 6);
    // Still not through the wheel, and not pushed back.
    expect(follower.s).toBeLessThanOrEqual(lead.s - GAME.bump.length + 1e-9);
    expect(follower.s).toBeGreaterThanOrEqual(1220);
    const two = stepRace(one, still, slice);
    const [next] = two.riders as [Rider, Rider];
    expect(follower.v - next.v).toBeLessThan(20);
    expect(next.v).toBeLessThan(follower.v);
  });
});
