import { SLICE_MARKS } from '../test/sliceMarks';
import { sixRiders } from './testScene';
import { describe, expect, it } from 'vitest';
import { loadTrack } from '../track';
import { GAME } from './config';
import { createRace, stepRace } from './race';
import { effortState, raceReadout } from './readout';
import type { Race, Rider } from './types';

const track = loadTrack('slice');
const IDLE = { steer: 0, action: false };

function staged(patches: readonly Partial<Rider>[]): Race {
  const race = createRace(track, sixRiders(track));
  return {
    ...race,
    riders: race.riders.map((r, i) => ({
      ...r,
      ...(patches[i] ?? { s: 1 + i * 3, d: 3, v: 0.1 }),
    })),
  };
}

describe('telegraphed attacks', () => {
  it('winds up for about a second before an AI attack lands, every time', () => {
    let race = createRace(track, sixRiders(track));
    const windUpStarted = new Map<number, number>();
    const leads: number[] = [];
    while (race.phase === 'racing' && race.time < 120) {
      const before = race;
      race = stepRace(race, { steer: (3.05 - race.riders[0]!.d) * 1.5, action: false }, track);
      race.riders.forEach((r, i) => {
        if (i === 0) return;
        if (r.windUp > 0 && before.riders[i]!.windUp === 0) windUpStarted.set(i, race.time);
      });
      for (const e of race.events) {
        if (e.type !== 'attack' || e.rider === 0) continue;
        const started = windUpStarted.get(e.rider);
        expect(started).toBeDefined();
        leads.push(race.time - started!);
        windUpStarted.delete(e.rider);
      }
    }
    expect(leads.length).toBeGreaterThan(0);
    for (const lead of leads) {
      expect(lead).toBeGreaterThan(GAME.windUpSeconds - 0.05);
      expect(lead).toBeLessThan(GAME.windUpSeconds + 0.05);
    }
  });

  it('announces the wind-up as an event, so the game can call it', () => {
    let race = createRace(track, sixRiders(track));
    let seen = 0;
    while (race.phase === 'racing' && race.time < 120) {
      race = stepRace(race, { steer: (3.05 - race.riders[0]!.d) * 1.5, action: false }, track);
      seen += race.events.filter((e) => e.type === 'windUp').length;
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('never delays the player: their attack is instant', () => {
    let race = createRace(track, sixRiders(track));
    // Well past the feed zone, where the button means attack.
    for (let i = 0; i < 900; i++)
      race = stepRace(race, { steer: (1.8 - race.riders[0]!.d) * 1.5, action: false }, track);
    expect(race.action).toBe('attack');
    const pressed = stepRace(race, { steer: 0, action: true }, track);
    expect(pressed.events).toContainEqual({ type: 'attack', rider: 0 });
    expect(pressed.riders[0]!.windUp).toBe(0);
  });
});

describe('effortState', () => {
  const base = createRace(track, sixRiders(track)).riders[1]!;
  it('reads cruising in the wheels, working in the wind on a climb, on the rivet when attacking or empty', () => {
    expect(effortState({ ...base, draft: 0.25 }, 0.02)).toBe('cruising');
    expect(effortState({ ...base, draft: 0 }, 0.08)).toBe('working');
    expect(effortState({ ...base, effort: { ...base.effort, attackTimeLeft: 2 } }, 0)).toBe(
      'rivet',
    );
    expect(effortState({ ...base, effort: { ...base.effort, legs: 0.1 } }, 0)).toBe('rivet');
    expect(effortState({ ...base, windUp: 0.5 }, 0)).toBe('rivet');
  });
});

describe('raceReadout', () => {
  it('lists every rider in road order with gaps in seconds to the player', () => {
    const race = staged([
      { s: 500, v: 20 },
      { s: 540, v: 20 },
      { s: 480, v: 20 },
    ]);
    const out = raceReadout(race, track);
    expect(out.riders.map((r) => r.place)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(out.riders[0]!.id).toBe(race.riders[1]!.profile.id);
    expect(out.riders[0]!.gap).toBeCloseTo(2, 6);
    const me = out.riders.find((r) => r.isPlayer)!;
    expect(me.gap).toBe(0);
    expect(me.place).toBe(2);
    expect(out.riders[2]!.gap).toBeCloseTo(-1, 6);
  });

  it('carries each rider speed, for the ladder to say who is closing on whom', () => {
    const race = staged([
      { s: 500, v: 20 },
      { s: 540, v: 21.5 },
      { s: 480, v: 18 },
    ]);
    const out = raceReadout(race, track);
    for (const r of out.riders) expect(r.v).toBe(race.riders[r.kit]!.v);
    expect(out.riders.find((r) => r.kit === 1)!.v).toBe(21.5);
  });

  it('gives the gap to the rider ahead, the gradient and the distances to go', () => {
    const race = staged([
      { s: 700, v: 16 },
      { s: 724, v: 16 },
    ]);
    const out = raceReadout(race, track);
    expect(out.gapAhead).toBeCloseTo(1.5, 6);
    expect(out.toKom).toBeCloseTo(SLICE_MARKS.summit - 700, 6);
    expect(out.toFinish).toBeCloseTo(SLICE_MARKS.finish - 700, 6);
    expect(Math.abs(out.grade)).toBeLessThan(0.2);
    expect(out.sector).toBe('climb');
  });

  it('has no rider ahead when the player leads, and no KOM distance past the summit', () => {
    const race = staged([{ s: 1500, v: 30 }]);
    const out = raceReadout(race, track);
    expect(out.gapAhead).toBeNull();
    expect(out.toKom).toBeNull();
    expect(out.sector).toBe('descent');
  });

  it('flags a rider off the front once they have a real gap on the next rider', () => {
    const together = staged([
      { s: 800, v: 16 },
      { s: 806, v: 16 },
    ]);
    expect(raceReadout(together, track).offFront).toBeNull();
    const away = staged([
      { s: 800, v: 16 },
      { s: 860, v: 16 },
    ]);
    const tag = raceReadout(away, track).offFront;
    expect(tag?.id).toBe(away.riders[1]!.profile.id);
    expect(tag?.seconds).toBeCloseTo(60 / 16, 6);
  });

  it('carries the moto, so the strip can show where the ref is', () => {
    const race = stepRace(createRace(track, sixRiders(track)), IDLE, track);
    const out = raceReadout(race, track);
    expect(out.moto.s).toBe(race.moto.s);
    expect(out.moto.watching).toBe(race.moto.watching);
  });

  it('carries a moto that is behind the player as it is, not clamped ahead', () => {
    const race = stepRace(createRace(track, sixRiders(track)), IDLE, track);
    const behind = { ...race, moto: { ...race.moto, s: race.riders[0]!.s - 30, watching: true } };
    const out = raceReadout(behind, track);
    expect(out.moto.s).toBeLessThan(behind.riders[0]!.s);
    expect(out.moto.watching).toBe(true);
  });
});

describe('place agrees everywhere', () => {
  it('ranks a penalised player the same in the rider list as in the HUD place', async () => {
    const { livePlace } = await import('./race');
    const base = staged([
      { s: 1000, v: 20 },
      { s: 990, v: 20 },
      { s: 800, v: 20 },
    ]);
    const penalised = {
      ...base,
      riders: base.riders.map((r, i) =>
        i === 0 ? { ...r, penalty: { ...r.penalty, penaltySeconds: 5 } } : r,
      ),
    };
    const me = raceReadout(penalised, track).riders.find((r) => r.isPlayer)!;
    expect(me.place).toBe(livePlace(penalised));
    expect(me.place).toBe(2);
  });
});

describe('Pescadero KOM countdown', () => {
  const pescadero = loadTrack('pescadero');
  const race = createRace(pescadero, sixRiders(pescadero));
  const at = (s: number) =>
    raceReadout(
      {
        ...race,
        riders: race.riders.map((r, i) => (i === 0 ? { ...r, s } : r)),
      },
      pescadero,
    ).toKom;

  it('places the KOM at the second Stage Road climb end', () => {
    expect(pescadero.course.pieces.find((p) => p.kind === 'kom')).toMatchObject({ at: 1470 });
    expect(
      pescadero.course.sectors.find((s) => s.name === 'stage-road-second-climb')?.gameEnd,
    ).toBe(1470);
  });

  it.each([
    [700, 770],
    [1170, 300],
    [1469, 1],
    [1470, 0],
    [1471, 7579],
    [9050, 0],
    [9051, null],
  ])('at %s m shows %s m to the next KOM', (s, expected) => {
    expect(at(s!)).toBe(expected);
  });
});
