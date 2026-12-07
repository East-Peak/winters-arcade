import { describe, expect, it } from 'vitest';
import { AI } from '../game/ai';
import { aiControl } from '../game/brain';
import { RESERVES, fieldPlan } from '../game/field';
import { stepRace } from '../game/race';
import { scene } from '../game/testScene';
import { loadTrack } from '../track';
import { applyOverrides, parseOverride, realRoots } from './overrides';

const roots = () => ({
  GAME: { chase: { bonus: 0.45 }, pickups: { at: [{ s: 1, d: 2 }] } },
  TUNING: { draft: { maxReduction: 0.3 } },
  ROSTER: [
    { id: 'you', strength: 1, attacksAt: [] as number[] },
    { id: 'diesel', strength: 1.08, attacksAt: [1850] },
  ],
});

describe('parseOverride', () => {
  it('splits path and numeric value', () => {
    expect(parseOverride('GAME.chase.bonus=0.6')).toEqual({
      path: ['GAME', 'chase', 'bonus'],
      value: 0.6,
    });
  });

  it('reads comma lists as number arrays', () => {
    expect(parseOverride('ROSTER.feather.attacksAt=640,1010,1855').value).toEqual([
      640, 1010, 1855,
    ]);
  });

  it('fails loudly on malformed input', () => {
    expect(() => parseOverride('nonsense')).toThrow(/path=value/);
    expect(() => parseOverride('GAME.chase.bonus=abc')).toThrow(/number/);
  });
});

describe('applyOverrides', () => {
  it('changes a nested number in place', () => {
    const r = roots();
    applyOverrides(['GAME.chase.bonus=0.6', 'TUNING.draft.maxReduction=0.35'], r);
    expect(r.GAME.chase.bonus).toBe(0.6);
    expect(r.TUNING.draft.maxReduction).toBe(0.35);
  });

  it('finds roster riders by id and replaces attack lists', () => {
    const r = roots();
    applyOverrides(['ROSTER.diesel.strength=1.05', 'ROSTER.diesel.attacksAt=640,1010'], r);
    expect(r.ROSTER[1]).toMatchObject({ strength: 1.05, attacksAt: [640, 1010] });
  });

  it('indexes into arrays by number', () => {
    const r = roots();
    applyOverrides(['GAME.pickups.at.0.s=99'], r);
    expect((r.GAME.pickups.at as { s: number }[])[0]!.s).toBe(99);
  });

  it('refuses unknown roots, unknown keys, non-leaves and type changes', () => {
    expect(() => applyOverrides(['NOPE.a=1'], roots())).toThrow(/unknown/i);
    expect(() => applyOverrides(['GAME.chase.bogus=1'], roots())).toThrow(/unknown/i);
    expect(() => applyOverrides(['ROSTER.nobody.strength=1'], roots())).toThrow(/unknown/i);
    expect(() => applyOverrides(['GAME.chase=1'], roots())).toThrow(/number/i);
    expect(() => applyOverrides(['ROSTER.diesel.attacksAt=5'], roots())).toThrow(/list/i);
  });

  it('returns what it applied for the header', () => {
    expect(applyOverrides(['GAME.chase.bonus=0.6'], roots())).toEqual(['GAME.chase.bonus=0.6']);
  });
});

describe('the AI policy constants', () => {
  it('can be set from the lab, nested numbers included, and are on the real roots', () => {
    const was = { room: AI.passRoom, period: AI.rotation.period };
    try {
      applyOverrides(['AI.passRoom=1.3', 'AI.rotation.period=9'], realRoots());
      expect(AI.passRoom).toBe(1.3);
      expect(AI.rotation.period).toBe(9);
      expect(() => applyOverrides(['AI.nonsense=1'], realRoots())).toThrow(/unknown/i);
    } finally {
      (AI as { passRoom: number }).passRoom = was.room;
      (AI.rotation as { period: number }).period = was.period;
    }
  });
});

describe('the braking numbers', () => {
  const track = loadTrack('slice');
  const straight = { ...track, samples: track.samples.map((s) => ({ ...s, curvature: 0 })) };
  const setting = (specs: string[], run: () => void): void => {
    const was = { decel: AI.brakeDecel, range: AI.brakeRange, contact: AI.contactDecel };
    try {
      applyOverrides(specs, realRoots());
      run();
    } finally {
      const ai = AI as { brakeDecel: number; brakeRange: number; contactDecel: number };
      ai.brakeDecel = was.decel;
      ai.brakeRange = was.range;
      ai.contactDecel = was.contact;
    }
  };

  // An AI rider sitting on a wheel 20 m up the road that is doing 6 m/s, at 20 (time 5 s: not its turn).
  const scenario = () => {
    const race = scene([
      { s: 0, d: 1.8 },
      {
        s: 100,
        d: 2,
        v: 20,
        profile: { drafts: true, takesBottle: false, attacksAt: [], lane: 2 },
      },
      { s: 120, d: 2, v: 6, profile: { drafts: false } },
    ]);
    return { ...race, time: 5 };
  };

  it('can be set from the lab, and are the numbers the sim reads', () => {
    expect(AI.brakeDecel).toBeGreaterThan(0);
    const normal = aiControl(1, scenario(), track).cap as number;
    setting(['AI.brakeDecel=4'], () => {
      expect(AI.brakeDecel).toBe(4);
      expect(aiControl(1, scenario(), track).cap as number).toBeLessThan(normal);
    });
    setting(['AI.brakeRange=10'], () => {
      expect(aiControl(1, scenario(), track).cap).toBeUndefined();
    });
    expect(aiControl(1, scenario(), track).cap).toBe(normal);
  });

  it('puts the road’s own limit within the lab’s reach too', () => {
    // The player 12 m behind a wheel at 6 m/s, doing 20.
    const start = scene([
      { s: 100, d: 2, v: 20 },
      {
        s: 112,
        d: 2,
        v: 6,
        profile: { drafts: false, takesBottle: false, attacksAt: [], strength: 0.45, lane: 2 },
      },
    ]);
    // The rider's speed on each of the first 45 steps: the softer the limit, the more speed it keeps
    // as the contact begins. (It was read at step 45 alone; with the field and catch-up changes of
    // the release both limits have settled on the wheel's pace by then, 7.10 m/s either way. Steps 40
    // to 44 still differ: 19.85 against 20.22 m/s at step 40.)
    const lost = (): number[] => {
      let race = start;
      const speeds: number[] = [];
      for (let i = 0; i < 45; i++) {
        race = stepRace(race, { steer: 0, action: false }, straight);
        speeds.push(race.riders[0]?.v ?? 0);
      }
      return speeds;
    };
    const normal = lost();
    setting(['AI.contactDecel=8'], () => expect(lost()).not.toEqual(normal));
  });
});

describe('the reserve riders', () => {
  it('are reachable through ROSTER, by id, so a field of twelve can be tuned', () => {
    const roster = realRoots().ROSTER as { id: string }[];
    expect(roster.map((r) => r.id)).toEqual(
      expect.arrayContaining(['diesel', 'sprocket', 'tempo']),
    );
    expect(new Set(roster.map((r) => r.id)).size).toBe(roster.length);
  });

  it('change the field the game builds, and only for the run', () => {
    const before = fieldPlan(12).find((r) => r.id === 'sprocket')?.strength;
    const original = RESERVES.find((r) => r.id === 'sprocket')?.strength;
    applyOverrides(['ROSTER.sprocket.strength=1.01'], realRoots());
    try {
      expect(fieldPlan(12).find((r) => r.id === 'sprocket')?.strength).toBe(1.01);
      expect(fieldPlan(6).some((r) => r.id === 'sprocket')).toBe(false);
    } finally {
      applyOverrides([`ROSTER.sprocket.strength=${original}`], realRoots());
    }
    expect(fieldPlan(12).find((r) => r.id === 'sprocket')?.strength).toBe(before);
  });
});
