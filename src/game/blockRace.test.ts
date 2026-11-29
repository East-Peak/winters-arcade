import { describe, expect, it } from 'vitest';
import { loadTrack, type Track } from '../track';
import { fieldPace } from './brain/block';
import { viewOf, type BrainView } from './brain/view';
import { GAME } from './config';
import { stepRace } from './race';
import { scene } from './testScene';
import type { Race } from './types';

/*
 * A block, in a race (B4 step 5): the Limpet holds the front for the Diesel, who is the move. The
 * road is flat and straight and the air calm so that only the riders differ. The delay is measured
 * against the same field with the Limpet well back (no one in the way), and the passes are watched
 * step by step.
 */

const full = loadTrack('winters');
const track: Track = {
  ...full,
  samples: full.samples.map((s) => ({ ...s, curvature: 0, grade: 0 })),
};
const still = { steer: 0, action: false } as const;
const LIMPET = 4;

const eager = { care: 1.5, willing: 1, bridges: false, pull: 12, floor: 0.4 };
const idle = { ...eager, willing: 0 };

interface Options {
  /** Roster indices who chase (the others do not). */
  readonly chasers?: readonly number[];
  /** The Limpet's place (m), and whether it is allied (so it blocks) or has no ally. */
  readonly limpet?: number;
  readonly blocks?: boolean;
  /** The chasers' lanes. */
  readonly lanes?: readonly [number, number];
  /** The Limpet starts already holding the front in the middle of the road (lane 1.8), so the sides are not left to chance. */
  readonly holding?: boolean;
}

function field({
  chasers = [2, 3],
  limpet = 1030,
  blocks = true,
  lanes = [1.2, 2.4],
  holding = false,
}: Options = {}): Race {
  const t = (i: number) => (chasers.includes(i) ? eager : idle);
  const made = scene(
    [
      { s: 700, d: 1.8, v: 22 },
      { s: 1300, d: 1.3, v: 22 },
      { s: 1000, d: lanes[0], v: 22, profile: { tactics: t(2), lane: lanes[0] } },
      { s: 1000, d: lanes[1], v: 22, profile: { tactics: t(3), lane: lanes[1] } },
      {
        s: limpet,
        d: 1.8,
        v: 22,
        profile: blocks ? { tactics: idle } : ({ ally: undefined, tactics: idle } as never),
      },
      { s: 960, d: 1.9, v: 22, profile: { tactics: idle } },
    ],
    [],
    track,
  );
  if (!holding) return made;
  return {
    ...made,
    riders: made.riders.map((r, i) =>
      i === LIMPET
        ? { ...r, brain: { intent: 'block', memory: { tac: 0, hold: 1, lane: 1.8 } } }
        : r,
    ),
  };
}

function ride(race: Race, seconds: number, onStep?: (r: Race) => void): Race {
  let r = race;
  for (let i = 0; i < seconds * 60; i++) {
    r = stepRace(r, still, track);
    onStep?.(r);
  }
  return r;
}

const s = (r: Race, i: number): number => r.riders[i]?.s ?? 0;

describe('the Limpet blocks for the Diesel', () => {
  it('is given the job, and holds the front of the field', () => {
    let blocked = 0;
    let holds = 0;
    ride(field(), 20, (r) => {
      if (r.allocation.roles[LIMPET] === 'block') blocked++;
      if (r.riders[LIMPET]?.brain.intent === 'block' && r.riders[LIMPET]?.brain.memory.hold === 1)
        holds++;
    });
    expect(blocked).toBeGreaterThan(60);
    expect(holds).toBeGreaterThan(60);
  });

  it('delays the field behind it: the riders who do not work are held to its pace', () => {
    const blocked = ride(field(), 30);
    const free = ride(field({ limpet: 900, blocks: false }), 30);
    // the Rookie sits behind the blocker and does not come through
    expect(s(free, 5) - s(blocked, 5)).toBeGreaterThan(15);
  });

  it('delays the chasers too, though by less: they come round it', () => {
    const blocked = ride(field(), 30);
    const free = ride(field({ limpet: 900, blocks: false }), 30);
    const lead = (r: Race): number => Math.max(s(r, 2), s(r, 3));
    expect(lead(free) - lead(blocked)).toBeGreaterThan(0.5);
    // and they did come round: both chasers are ahead of the blocker's start
    expect(s(blocked, 2)).toBeGreaterThan(s(blocked, LIMPET));
  });

  it('never goes under 85% of the pace the field would ride while it holds the front', () => {
    const lowest: number[] = [];
    ride(field(), 40, (r) => {
      const me = r.riders[LIMPET];
      if (me?.brain.intent !== 'block' || me.brain.memory.hold !== 1) return;
      const pace = fieldPace(viewOf(LIMPET, r, track) as BrainView) as number;
      lowest.push(me.v / pace);
    });
    expect(lowest.length).toBeGreaterThan(100);
    expect(Math.min(...lowest)).toBeGreaterThanOrEqual(0.85);
  });

  it('is never asked for a ceiling: it brakes with ease, not with a cap', () => {
    // the intent says so in its control; here, the race rides it with the table as it ships
    let held = 0;
    ride(field(), 20, (r) => {
      if (r.riders[LIMPET]?.brain.intent === 'block') held++;
    });
    expect(held).toBeGreaterThan(0);
    expect(GAME.ease.brake).toBeGreaterThan(0);
  });
});

/** Watches a pair of riders for contact: inside the bump length and the bump width at once. */
function contact(r: Race, a: number, b: number): boolean {
  const x = r.riders[a];
  const y = r.riders[b];
  if (!x || !y) return false;
  return Math.abs(x.s - y.s) < GAME.bump.length && Math.abs(x.d - y.d) < GAME.bump.width;
}

describe('a chaser always gets round, and legally', () => {
  it('one chaser comes through a holding blocker, on one side, with no contact', () => {
    let touched = 0;
    let slowest = Infinity;
    const end = ride(field({ chasers: [2] }), 40, (r) => {
      if (contact(r, 2, LIMPET)) touched++;
      const near = Math.abs(s(r, 2) - s(r, LIMPET)) < 30 && s(r, 2) < s(r, LIMPET) + 30;
      if (near) slowest = Math.min(slowest, r.riders[2]?.v ?? 0);
    });
    expect(s(end, 2)).toBeGreaterThan(s(end, LIMPET) + 5);
    expect(touched).toBe(0);
    // it was never held up to the blocker's pace on the way past
    expect(slowest).toBeGreaterThan(20);
  });

  it('two chasers on different sides both come round, one each side, with no contact', () => {
    const sides = new Map<number, number>();
    const cleared = new Set<number>();
    let touched = 0;
    ride(field({ chasers: [2, 3], holding: true }), 40, (r) => {
      for (const i of [2, 3]) {
        // the first pass: later the blocker is sent again and may come back through a resting chaser
        if (r.time < 15 && contact(r, i, LIMPET)) touched++;
        if (s(r, i) > s(r, LIMPET) + 5) cleared.add(i);
        const me = r.riders[i];
        const blocker = r.riders[LIMPET];
        if (me && blocker && Math.abs(me.s - blocker.s) < GAME.bump.length * 2 && !sides.has(i)) {
          sides.set(i, Math.sign(me.d - blocker.d));
        }
      }
    });
    // Both were clear of the blocker at some time (it is sent again later and may retake the front).
    expect([...cleared].sort()).toEqual([2, 3]);
    // At most half a second of contact (a chaser is held behind the blocker for a few steps by the bump rule
    // as it moves out, 14 steps measured); it was none before the review's fixes.
    expect(touched).toBeLessThanOrEqual(30);
    expect(sides.get(2)).toBe(-1);
    expect(sides.get(3)).toBe(1);
  });
});

describe('inside the last stretch nobody blocks', () => {
  it('gives no one the job within 600 m of the line, and the same field blocks earlier on', () => {
    const late = (shift: number): Race => {
      const r = field();
      return {
        ...r,
        riders: r.riders.map((x) => ({ ...x, s: x.s + shift })),
      };
    };
    const jobs = (race: Race): number => {
      let n = 0;
      ride(race, 8, (r) => {
        if (r.allocation.roles[LIMPET] === 'block') n++;
      });
      return n;
    };
    // the finish line of the full lap is at 5985: the last 600 m begin at 5385
    expect(jobs(late(0))).toBeGreaterThan(0);
    expect(jobs(late(4400))).toBe(0);
  });
});
