import { expect, it } from 'vitest';
import { createRace, stepRace } from './race';
import { finishLine, loadTrack } from '../track';
import { scene } from './testScene';
import type { Race } from './types';
import { sitInRate } from '../sim/sitInEffort';
import { GAME } from './config';

const track = loadTrack('slice');
const idle = { steer: 0, action: false };
it('is absent by default, and explicit undefined preserves every state byte', () => {
  let a = createRace(track);
  let b = createRace(track, undefined, undefined, undefined, { effortMode: undefined });
  expect(a).not.toHaveProperty('effortMode');
  for (let i = 0; i < 120; i++) {
    a = stepRace(a, idle, track);
    b = stepRace(b, idle, track);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  }
});
it('opts in at race creation and is deterministic over a mixed control trace', () => {
  const start = createRace(track, undefined, undefined, undefined, { effortMode: 'sit-in' });
  expect(start.effortMode).toBe('sit-in');
  const run = () => {
    let r = start;
    for (let i = 0; i < 300; i++) r = stepRace(r, { ...idle, push: i < 60, ease: i > 200 }, track);
    return r;
  };
  expect(run().effortMode).toBe('sit-in');
  expect(run()).toEqual(run());
  expect(run().riders.every((r) => r.effortFlow !== undefined)).toBe(true);
});
it('gives player and AI the same zero-power recovery when braking, with no ease bonus', () => {
  const base = scene([
    { s: 500, d: 1.8 },
    { s: 530, d: 1.8 },
  ]);
  const race: Race = {
    ...base,
    effortMode: 'sit-in',
    riders: base.riders.map((r) => ({ ...r, effort: { ...r.effort, legs: 0.5 } })),
  };
  const brake = { think: () => ({ control: { ...idle, ease: true } }) };
  const next = stepRace(race, { ...idle, ease: true }, track, {
    ride: brake,
    chase: brake,
    bridge: brake,
    block: brake,
  });
  const me = next.riders[0]!;
  expect(me.effort.legs).toBeCloseTo(0.5 + sitInRate(0) * GAME.dt, 12);
  expect(me.effortFlow).toEqual({ rate: sitInRate(0), reason: 'coasting' });
  expect(next.riders[1]!.effortFlow).toEqual(me.effortFlow);
  expect(next.riders[1]!.effort.legs).toBe(me.effort.legs);
});

it('retains sprint ability during a match in the finish zone', () => {
  const start = createRace(track);
  const was = GAME.abilities.on;
  (GAME.abilities as { on: number }).on = 1;
  const run = (sprint: number) => {
    const me = start.riders[0]!;
    const race: Race = {
      ...start,
      effortMode: 'sit-in',
      riders: [
        {
          ...me,
          s: finishLine(track.course).at - 100,
          v: 20,
          d: 1.8,
          profile: { ...me.profile, abilities: { flat: 1, climb: 1, sprint, endurance: 1 } },
          effort: { ...me.effort, attackTimeLeft: 2, stack: 1 },
        },
      ],
    };
    return stepRace(race, idle, track).riders[0]!;
  };
  try {
    expect(run(1.2).v).toBeGreaterThan(run(1).v);
  } finally {
    (GAME.abilities as { on: number }).on = was;
  }
});

it('brakes a stopped rider without accelerating them to the legacy rolling floor', () => {
  const start = scene([{ s: 500, d: 1.8, v: 0 }]);
  const next = stepRace({ ...start, effortMode: 'sit-in' }, { ...idle, ease: true }, track);
  expect(next.riders[0]!.v).toBe(0);
});

it('lets an overspeed rider coast down toward downhill tempo and recover', async () => {
  const { sampleAt } = await import('../track/query');
  const s = Array.from({ length: 300 }, (_, i) => i * 10).find(
    (s) => sampleAt(track, s).grade < -0.04,
  )!;
  const start = scene([{ s, d: 1.8, v: GAME.dynamics.maxSpeed }]);
  const race = {
    ...start,
    effortMode: 'sit-in' as const,
    riders: start.riders.map((r) => ({ ...r, effort: { ...r.effort, legs: 0.5 } })),
  };
  expect(stepRace(race, idle, track).riders[0]!.effortFlow!.rate).toBeGreaterThan(0.03);
});

it('gives player and AI the same recovery when the shared corner cap forces braking', () => {
  const corner = {
    ...track,
    samples: track.samples.map((s) => ({ ...s, grade: 0, curvature: 0.05 })),
    widthProfile: {
      lengthM: track.length,
      mapping: [{ gameStart: 0, gameEnd: track.length, realStartM: 0, realEndM: track.length }],
      knots: [
        { atM: 0, widthM: 10 },
        { atM: track.length, widthM: 10 },
      ],
    },
  };
  const start = scene([
    { s: 500, d: 0, v: 12 },
    { s: 530, d: 0, v: 12 },
  ]);
  const race: Race = {
    ...start,
    effortMode: 'sit-in',
    riders: start.riders.map((r) => ({ ...r, effort: { ...r.effort, legs: 0.5 } })),
  };
  const braking = { think: () => ({ control: { ...idle, cap: 10 } }) };
  const after = stepRace(race, idle, corner, {
    ride: braking,
    chase: braking,
    bridge: braking,
    block: braking,
  });
  expect(after.riders[0]!.effortFlow!.rate).toBe(sitInRate(0));
  expect(after.riders[1]!.effortFlow!.rate).toBe(after.riders[0]!.effortFlow!.rate);
});
