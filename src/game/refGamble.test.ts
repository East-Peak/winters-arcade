import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { loadTrack } from '../track/courses';
import { createRace, stepRace } from './race';
import { newCenterline, stepCenterline } from '../sim/centerline';
import { gambleOffset, refCue, refSees } from './refGamble';

const track = loadTrack('slice');
describe('directional ref gamble', () => {
  it.each([-60, 0, 15])('sees at signed moto offset %s', (offset) =>
    expect(refSees(offset)).toBe(true),
  );
  it.each([-60.001, 15.001])('cannot see at %s', (offset) => expect(refSees(offset)).toBe(false));
  it('patrol is deterministic, 19 ± 52 m over 800 m', () => {
    expect(gambleOffset(0)).toBe(19);
    expect(gambleOffset(200)).toBe(71);
    expect(gambleOffset(600)).toBe(-33);
    expect(gambleOffset(800)).toBeCloseTo(19);
  });
  it('never says clear when current velocity can enter reach in half a second', () => {
    for (let offset = -90; offset <= 90; offset += 0.5) {
      for (let speed = -30; speed <= 30; speed++) {
        const cue = refCue(offset, speed);
        for (let dt = 0; dt <= 0.5; dt += 0.01) {
          if (refSees(offset + speed * dt)) expect(cue.state).not.toBe('CLEAR');
        }
      }
    }
    expect(refCue(20, -10)).toMatchObject({
      state: 'APPROACHING',
      direction: 'AHEAD',
      motion: 'CLOSING',
    });
    expect(refCue(30, 10)).toMatchObject({ state: 'CLEAR', motion: 'RECEDING' });
  });
  it('has no unseen warning, but arriving sight busts an ongoing excursion', () => {
    let state = newCenterline();
    for (let i = 0; i < 120; i++) {
      const next = stepCenterline(state, {
        d: -1,
        motoDistance: 16,
        dt: 1 / 60,
        refRule: 'gamble',
      });
      expect(next.event).toBeNull();
      state = next.state;
    }
    expect(
      stepCenterline(state, { d: -1, motoDistance: 15, dt: 1 / 60, refRule: 'gamble' }).event,
    ).toBe('offense');
  });
  it('preserves the pre-change default trajectory byte for byte', () => {
    let race = createRace(track);
    const hash = createHash('sha256');
    for (let i = 0; i < 900; i++) {
      race = stepRace(race, { steer: i % 240 < 120 ? -0.5 : 0.5, action: i % 180 === 0 }, track);
      hash.update(JSON.stringify(race));
    }
    expect(hash.digest('hex')).toBe(
      '25544555f50cc800d31abea151a79e391273a5e03c95865abc826f95deac3b76',
    );
  });
});

it('gamble race has no suspicion or repeat busts; the lesson stays free', () => {
  for (const s of [100, 200]) {
    let race = createRace(track, undefined, undefined, undefined, 'gamble');
    race = {
      ...race,
      riders: race.riders.map((r, i) =>
        i ? r : { ...r, s, d: -1, centerline: { timeOver: 2, reported: 'none' } },
      ),
    };
    const next = stepRace(race, { steer: 0, action: false }, track);
    expect(next.riders[0]!.penalty.busts).toBe(0);
    expect(next.moto.suspicion).toBe(0);
  }
});
it('keeps the opt-in mode through every step', () => {
  let race = createRace(track, undefined, undefined, undefined, 'gamble');
  for (let i = 0; i < 3; i++) {
    race = stepRace(race, { steer: 0, action: false }, track);
    expect(race.refRule).toBe('gamble');
  }
});
it('judges sight after moving the moto and records its actual signed closing speed', () => {
  let race = createRace(track, undefined, undefined, undefined, 'gamble');
  race = {
    ...race,
    moto: { ...race.moto, offset: 30 },
    riders: race.riders.map((r, i) =>
      i ? r : { ...r, s: 1000, d: -1, centerline: { timeOver: 2, reported: 'none' } },
    ),
  };
  const next = stepRace(race, { steer: 0, action: false }, track);
  expect(next.moto.offsetVelocity).toBeCloseTo((next.moto.offset - race.moto.offset) * 60);
  expect(next.events.some((e) => e.type === 'bust' || e.type === 'closeCall')).toBe(false);
  expect(next.moto.suspicion).toBe(0);
  expect(next.moto.closeCalls).toEqual([]);
});
it('keeps penalty and player-only judgment, and restarts the clock leaving the lesson', () => {
  const start = createRace(track, undefined, undefined, undefined, 'gamble');
  const placed = (s: number) => ({
    ...start,
    moto: { ...start.moto, offset: -20, s: s - 20 },
    riders: start.riders.map((r, i) => ({
      ...r,
      s: s - i * 10,
      d: -1,
      centerline: { timeOver: 2, reported: 'none' as const },
    })),
  });
  const caught = stepRace(placed(600), { steer: 0, action: false }, track);
  expect(caught.events).toContainEqual({ type: 'bust', busts: 1 });
  expect(caught.riders[0]!.penalty).toMatchObject({
    busts: 1,
    holdTimeLeft: 1.5,
    penaltySeconds: 1,
  });
  expect(caught.riders.slice(1).every((r) => r.penalty.busts === 0)).toBe(true);
  const leaving = stepRace(placed(299.99), { steer: 0, action: false }, track);
  expect(leaving.riders[0]!.s).toBeGreaterThan(300);
  expect(leaving.riders[0]!.penalty.busts).toBe(0);
  expect(leaving.riders[0]!.centerline.timeOver).toBeCloseTo(1 / 60);
});
