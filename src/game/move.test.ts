import { describe, expect, it } from 'vitest';
import { loadTrack } from '../track';
import {
  END_GAP,
  FORM_GAP,
  inMove,
  JOIN_SECONDS,
  moveTrend,
  NO_MOVE,
  stepMove,
  type MoveState,
} from './move';
import { readRace } from './raceRead';
import { scene } from './testScene';

const track = loadTrack('winters');
const IDS = ['you', 'diesel', 'feather', 'metronome', 'limpet', 'rookie'] as const;
type Id = (typeof IDS)[number];
const V = 20;

/** A read of riders at these distances (metres, all at 20 m/s, so 20 m is one second). */
function read(at: Partial<Record<Id, number>>) {
  const spots = IDS.map((id) => ({ s: at[id] ?? 0, d: 1.8, v: V }));
  return readRace(scene(spots, [], track));
}

/** Feeds a sequence of reads through the transition, one per second. */
function run(reads: ReturnType<typeof read>[], from: MoveState = NO_MOVE): MoveState[] {
  const states: MoveState[] = [];
  let state = from;
  for (const r of reads) {
    state = stepMove(state, r, state.tick + 1);
    states.push(state);
  }
  return states;
}

const bunch = { you: 1000, diesel: 1010, feather: 1005, metronome: 1000, limpet: 995, rookie: 990 };
const last = <T>(xs: T[]): T => xs[xs.length - 1] as T;

describe('the move: forming', () => {
  it('a bunched field has no move', () => {
    expect(run([read(bunch)])[0]?.move).toBeNull();
  });

  it('forms once the gap to the field passes 1.5 s, and not before', () => {
    const justUnder = 1005 + V * (FORM_GAP - 0.1);
    expect(run([read({ ...bunch, diesel: justUnder })])[0]?.move).toBeNull();
    const over = 1005 + V * (FORM_GAP + 0.2);
    const [state] = run([read({ ...bunch, diesel: over })]);
    expect(state?.move?.riders).toEqual(['diesel']);
    expect(state?.move?.gap).toBeCloseTo(FORM_GAP + 0.2, 6);
    expect(state?.move?.since).toBe(1);
    expect(state?.ended).toBeNull();
  });

  it('is hysteretic: a live move between the end gap and the forming gap stays live', () => {
    const wide = read({ ...bunch, diesel: 1010 + V * 3 });
    const mid = read({ ...bunch, diesel: 1005 + V * ((FORM_GAP + END_GAP) / 2) });
    const states = run([wide, mid]);
    expect(states[1]?.move?.riders).toEqual(['diesel']);
    // and the same gap does not form a move on its own
    expect(run([mid])[0]?.move).toBeNull();
  });

  it('keeps the move whole when the bunch behind it splits: it is a set of ids, never "the largest group"', () => {
    const away = { ...bunch, diesel: 1100 };
    const split = { ...away, limpet: 900, rookie: 890 };
    const states = run([read(away), read(split), read({ ...split, rookie: 800 })]);
    for (const s of states) expect(s.move?.riders).toEqual(['diesel']);
  });

  it('with two groups up the road, the one further up is the move; the other is the field', () => {
    const states = run([read({ ...bunch, diesel: 1150, feather: 1080 })]);
    expect(states[0]?.move?.riders).toEqual(['diesel']);
    // measured to the field's bunch, not to the lone rider between
    expect(states[0]?.move?.gap).toBeCloseTo((1150 - 1000) / V, 6);
  });

  it('when two groups are the same size, the field is the one further forward (ruling 16)', () => {
    // Three pairs, each five seconds clear of the next: no group is "up the road of the bunch",
    // because the bunch is the front pair. (Further back, the two front pairs would be a move.)
    const pairs = {
      you: 1200,
      diesel: 1200,
      feather: 1100,
      metronome: 1100,
      limpet: 1000,
      rookie: 1000,
    };
    expect(run([read(pairs)])[0]?.move).toBeNull();
    // And a live move is measured to the nearer of two equal groups behind it.
    const live = {
      diesel: 1300,
      feather: 1100,
      metronome: 1100,
      limpet: 900,
      rookie: 900,
      you: 700,
    };
    const formed = run([read(live)])[0];
    expect(formed?.move?.riders).toEqual(['diesel']);
    expect(formed?.move?.gap).toBeCloseTo((1300 - 1100) / V, 6);
  });

  it('a front group of half the riders or more is the race, not a move', () => {
    const split = {
      you: 1100,
      diesel: 1100,
      feather: 1100,
      metronome: 900,
      limpet: 900,
      rookie: 900,
    };
    expect(run([read(split)])[0]?.move).toBeNull();
  });
});

describe('the move: joining and leaving', () => {
  const away = { ...bunch, diesel: 1100 };

  it('a rider within a second of the move for two seconds joins it; one second is not enough', () => {
    const near = { ...away, feather: 1100 - V * 0.5 };
    const [first, second] = run([read(away), read(near), read(near)]).slice(1);
    expect(JOIN_SECONDS).toBe(2);
    expect(first?.move?.riders).toEqual(['diesel']);
    expect(second?.move?.riders).toEqual(['diesel', 'feather']);
  });

  it('the count starts again if the rider drops back out of reach', () => {
    const near = { ...away, feather: 1100 - V * 0.5 };
    const states = run([read(away), read(near), read(away), read(near)]);
    expect(last(states).move?.riders).toEqual(['diesel']);
  });

  it('a member left more than a second behind the member ahead of it for two seconds leaves', () => {
    const pair = { ...bunch, diesel: 1100, feather: 1100 - V * 0.5 };
    const formed = run([read(pair), read(pair), read(pair)]);
    expect(last(formed).move?.riders).toEqual(['diesel', 'feather']);
    const dropped = { ...pair, feather: 1100 - V * 2 };
    const states = run([read(dropped), read(dropped)], last(formed));
    expect(states[0]?.move?.riders).toEqual(['diesel', 'feather']);
    expect(states[1]?.move?.riders).toEqual(['diesel']);
  });

  it('riders are kept in roster order, whoever is in front', () => {
    const swapped = { ...bunch, diesel: 1100, feather: 1101 - 0 };
    const states = run([read(swapped), read(swapped), read(swapped)]);
    expect(last(states).move?.riders).toEqual(['diesel', 'feather']);
  });
});

describe('the move: ending', () => {
  it('ends as caught when the gap to the field falls under the end gap', () => {
    const away = read({ ...bunch, diesel: 1100 });
    const caught = read({ ...bunch, diesel: 1005 + V * (END_GAP - 0.2) });
    const states = run([away, caught]);
    expect(states[1]?.move).toBeNull();
    expect(states[1]?.ended).toEqual({ how: 'caught', at: 2, riders: ['diesel'] });
  });

  it('ends as the race when it grows to half the riders, and then does not form again', () => {
    const away = { ...bunch, diesel: 1100 };
    const three = { ...away, feather: 1098, metronome: 1097 };
    const states = run([read(away), read(three), read(three), read(three)]);
    const done = states[2] as MoveState;
    expect(done.move).toBeNull();
    expect(done.ended).toEqual({ how: 'race', at: 3, riders: ['diesel', 'feather', 'metronome'] });
    expect(last(states).move).toBeNull();
  });

  it('a move whose riders have all finished is over as the race', () => {
    const formed = last(run([read({ ...bunch, diesel: 1100 })]));
    const spots = IDS.map((id) => ({ s: id === 'diesel' ? 2000 : 1000, d: 1.8, v: V }));
    const race = scene(spots, [], track);
    const finished = {
      ...race,
      riders: race.riders.map((r, i) => (i === 1 ? { ...r, finishTime: 99 } : r)),
    };
    const next = stepMove(formed, readRace(finished), 2);
    expect(next.move).toBeNull();
    expect(next.ended?.how).toBe('race');
  });

  it('does not form a new move on the tick the last one ended', () => {
    const away = read({ ...bunch, diesel: 1100, feather: 1060 });
    const caught = read({ ...bunch, diesel: 1010, feather: 1060 });
    const states = run([away, caught, caught]);
    expect(states[1]?.move).toBeNull();
    expect(states[1]?.ended?.how).toBe('caught');
  });
});

describe('the move: reading it', () => {
  it('smooths the gap into a trend: growing, closing or steady', () => {
    const widening = [1100, 1130, 1160, 1190].map((s) => read({ ...bunch, diesel: s }));
    const growing = last(run(widening)).move;
    expect(growing && moveTrend(growing)).toBe('growing');
    const closing = [1190, 1160, 1130, 1100].map((s) => read({ ...bunch, diesel: s }));
    const shrinking = last(run(closing)).move;
    expect(shrinking && moveTrend(shrinking)).toBe('closing');
    const level = [1100, 1100, 1100].map((s) => read({ ...bunch, diesel: s }));
    const flat = last(run(level)).move;
    expect(flat && moveTrend(flat)).toBe('steady');
  });

  it('says who is in the move', () => {
    const state = last(run([read({ ...bunch, diesel: 1100 })]));
    expect(inMove(state, 'diesel')).toBe(true);
    expect(inMove(state, 'feather')).toBe(false);
    expect(inMove(NO_MOVE, 'diesel')).toBe(false);
  });
});

describe('the transition is a pure function', () => {
  it('gives the same state for the same inputs and leaves its inputs alone', () => {
    const prev = last(run([read({ ...bunch, diesel: 1100 })]));
    const frozen = JSON.stringify(prev);
    const r = read({ ...bunch, diesel: 1130 });
    const a = stepMove(prev, r, 2);
    const b = stepMove(prev, r, 2);
    expect(a).toEqual(b);
    expect(JSON.stringify(prev)).toBe(frozen);
    expect(a).not.toBe(prev);
  });

  it('is plain data: it survives a trip through JSON unchanged', () => {
    const state = last(run([read({ ...bunch, diesel: 1100 })]));
    expect(JSON.parse(JSON.stringify(state))).toEqual(state);
  });
});

describe('a disqualified rider is out of the move (Astra review, finding 3)', () => {
  const out = (race: ReturnType<typeof scene>, i: number) => ({
    ...race,
    riders: race.riders.map((r, k) =>
      k === i ? { ...r, penalty: { ...r.penalty, disqualified: true } } : r,
    ),
  });
  const raceWith = (at: Partial<Record<Id, number>>) =>
    scene(
      IDS.map((id) => ({ s: at[id] ?? 0, d: 1.8, v: V })),
      [],
      track,
    );

  it('forms no move with a disqualified rider alone up the road', () => {
    const r = out(raceWith({ ...bunch, you: 1200 }), 0);
    expect(stepMove(NO_MOVE, readRace(r), 1).move).toBeNull();
  });

  it('a disqualified member leaves, and a move with none left ends as the race', () => {
    const live = stepMove(NO_MOVE, readRace(raceWith({ ...bunch, diesel: 1200 })), 1);
    expect(live.move?.riders).toEqual(['diesel']);
    const next = stepMove(live, readRace(out(raceWith({ ...bunch, diesel: 1210 }), 1)), 2);
    expect(next.move).toBeNull();
    expect(next.ended?.how).toBe('race');
  });

  it('is not counted in the field either: the bunch is made of riders still in the race', () => {
    // three in a group up the road are one rider's lead if two of them are out
    const r = out(out(raceWith({ ...bunch, you: 1100, diesel: 1100, feather: 1100 }), 0), 1);
    const state = stepMove(NO_MOVE, readRace(r), 1);
    expect(state.move?.riders).toEqual(['feather']);
  });
});

describe('a move of three riders is the race, at once (why "move has gone" cannot be said, ruling 26)', () => {
  it('three riders, one of each pair, up the road of the field end the move when it grows to them', () => {
    const away = { ...bunch, you: 1200, diesel: 1200, feather: 1200 };
    expect(run([read(away)])[0]?.move).toBeNull();
    const formed = run([
      read({ ...bunch, diesel: 1200 }),
      read({ ...away, you: 1195, feather: 1198 }),
      read(away),
      read(away),
    ]);
    expect(last(formed).move).toBeNull();
    expect(last(formed).ended?.how).toBe('race');
  });
});
