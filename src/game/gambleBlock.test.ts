import { expect, it } from 'vitest';
import { loadTrack } from '../track';
import { GAME } from './config';
import { scene } from './testScene';
import { fieldControls, stepRace } from './race';
import { corridorsClosed, stepFormation, formationControl, boxedState } from './gambleBlock';
import type { Race } from './types';
const full = loadTrack('winters');
const track = { ...full, samples: full.samples.map((s) => ({ ...s, curvature: 0, grade: 0 })) };
const lanes = [0.1, 0.9, 1.7, 2.5, 3.3];
function row(): Race {
  const r = scene(
    [{ s: 800, d: 1.7, v: 20 }, ...lanes.map((d) => ({ s: 803, d, v: 16 }))],
    [],
    track,
  );
  return {
    ...r,
    refRule: 'gamble',
    time: 20,
    allocation: { ...r.allocation, roles: ['ride', 'block', 'ride', 'ride', 'ride', 'ride'] },
  };
}
it('requires actual occupied corridors, including the tolerated strip and outer edge', () => {
  const r = row();
  expect(corridorsClosed(r.riders, 800)).toBe(true);
  expect(corridorsClosed(r.riders.slice(0, -1), 800)).toBe(false);
  expect(
    corridorsClosed(
      r.riders.map((r, i) => (i === 1 ? { ...r, d: 0.3 } : r)),
      800,
    ),
  ).toBe(false);
  expect(
    corridorsClosed(
      r.riders.map((r) => ({ ...r, s: r.s + 20 })),
      800,
    ),
  ).toBe(false);
});
it('starts only opt-in during a real block with enough nearby field bodies; keeps targets stable', () => {
  const r = row();
  const f = stepFormation(r)!;
  expect(f?.slots).toHaveLength(5);
  expect(stepFormation({ ...r, refRule: 'classic' })).toBeUndefined();
  expect(stepFormation({ ...r, allocation: { ...r.allocation, roles: [] } })?.slots).toHaveLength(
    0,
  );
  expect(stepFormation({ ...r, riders: r.riders.slice(0, -1) })?.slots).toHaveLength(0);
  expect(stepFormation({ ...r, formation: f, time: 20.5 })?.slots).toEqual(f?.slots);
  expect(stepFormation({ ...r, formation: f, time: 24 })?.slots).toHaveLength(0);
  expect(
    stepFormation({ ...r, formation: stepFormation({ ...r, formation: f, time: 24 })!, time: 25 })
      ?.slots,
  ).toHaveLength(0);
});
it('uses steering/easing through the real movement, never a cap or placement', () => {
  const r = row();
  const formation = stepFormation(r)!;
  const active = { ...r, formation };
  const c = formationControl(active, 1, track)!;
  expect(c.cap).toBeUndefined();
  expect(c.action).toBe(false);
  expect(fieldControls(active, { steer: 0, action: false }, track)[1]).toEqual(c);
  const next = stepRace(active, { steer: 0, action: false }, track);
  next.riders.forEach((r, i) =>
    expect(Math.abs(r.d - active.riders[i]!.d)).toBeLessThanOrEqual(GAME.steering.speed * GAME.dt),
  );
});
it('needs 0.3 seconds of blocked progress and coverage, clears immediately on an open corridor', () => {
  let r = row();
  for (let i = 0; i < 17; i++) r = { ...r, ...boxedState(r, r.riders, true) };
  expect(r.boxedIn).toBe(false);
  r = { ...r, ...boxedState(r, r.riders, true) };
  expect(r.boxedIn).toBe(true);
  expect(boxedState(r, r.riders, false).boxedIn).toBe(false);
  expect(boxedState(r, r.riders.slice(0, -1), true).boxedIn).toBe(false);
});
it('keeps the shoulder physically available and carries an ordinary attack through a clear return', () => {
  function ride(target: number) {
    let r = row();
    // Keep the existing block active in this fixture (allocation itself is tested separately).
    for (let i = 0; i < 180; i++) {
      r = { ...r, allocation: row().allocation };
      const me = r.riders[0]!;
      r = stepRace(
        r,
        {
          steer: Math.max(-1, Math.min(1, (target - me.d) * 2)),
          action: i === 90,
          push: i >= 60,
          ease: i < 60,
        },
        track,
      );
    }
    return r;
  }
  const shoulder = ride(4.3),
    outside = ride(-1);
  expect(shoulder.riders[0]!.d).toBeGreaterThan(4);
  expect(shoulder.riders[0]!.s).toBeGreaterThan(810);
  expect(outside.riders[0]!.s).toBeGreaterThan(shoulder.riders[0]!.s + 2);
  expect(outside.riders[0]!.effort.attackTimeLeft).toBeGreaterThan(0);
  let r = outside;
  for (let i = 0; i < 40; i++)
    r = stepRace({ ...r, allocation: row().allocation }, { steer: 1, action: false }, track);
  expect(r.riders[0]!.d).toBeGreaterThan(0);
  expect(r.riders[0]!.v).toBeGreaterThan(outside.riders[0]!.v - 2);
  expect(r.riders[0]!.effort.attackTimeLeft).toBeCloseTo(
    outside.riders[0]!.effort.attackTimeLeft - 40 * GAME.dt,
  );
});
it('does not give attacks outside the line extra power or a contact exemption', () => {
  const base = row();
  const run = (d: number, body: boolean) => {
    let r: Race = {
      ...base,
      allocation: { ...base.allocation, roles: [] },
      riders: base.riders.map((r, i) => ({
        ...r,
        s: i === 0 ? 800 : body ? 802 : 850,
        d: i === 0 ? d : body ? d : 2,
        v: i === 0 ? 20 : 10,
      })),
    };
    for (let i = 0; i < 20; i++) r = stepRace(r, { steer: 0, action: i === 0 }, track);
    return r.riders[0]!;
  };
  expect(run(-1, false).v).toBe(run(1, false).v);
  expect(run(-1, true).s).toBeLessThan(run(-1, false).s);
});
it('assembles from nearby legal lanes, then occupies every corridor for three to four seconds', () => {
  let r: Race = {
    ...row(),
    riders: row().riders.map((r, i) =>
      i ? { ...r, d: 0.7 + (i - 1) * 0.65, s: 804, v: 16 } : { ...r, s: 798, v: 16 },
    ),
  };
  let occupied = 0;
  let started = false;
  for (let i = 0; i < 600; i++) {
    r = { ...r, allocation: row().allocation };
    r = stepRace(r, { steer: 0, action: false }, track);
    const f = r.formation!;
    if (f.slots.length) {
      started = true;
      const back = Math.min(...f.slots.map((s) => r.riders[s.index]!.s));
      if (corridorsClosed(r.riders, back - 0.1)) occupied += GAME.dt;
    } else if (started) break;
  }
  expect(occupied).toBeGreaterThanOrEqual(3);
  expect(occupied).toBeLessThanOrEqual(4);
});
it('does not treat longitudinally staggered bodies as one closed row or start the hold early', () => {
  const r = { ...row(), riders: row().riders.map((r, i) => (i ? { ...r, s: 802 + i * 0.45 } : r)) };
  expect(corridorsClosed(r.riders, 800)).toBe(false);
  expect(stepFormation(r)?.heldAt).toBeNull();
});
it('derives BOXED IN from the real blocked race, then clears it after lateral escape', () => {
  let r = row();
  let boxed = false;
  for (let i = 0; i < 120; i++) {
    r = stepRace(
      { ...r, allocation: row().allocation },
      { steer: 0, action: false, push: true },
      track,
    );
    boxed ||= r.boxedIn === true;
  }
  expect(boxed).toBe(true);
  for (let i = 0; i < 90; i++)
    r = stepRace(
      { ...r, allocation: row().allocation },
      { steer: -1, action: false, ease: i < 60 },
      track,
    );
  expect(r.riders[0]!.d).toBeLessThan(0);
  expect(r.boxedIn).toBe(false);
});
it('does not let a player barge a formation rider into yielding', () => {
  const base = row();
  const r = {
    ...base,
    riders: base.riders.map((r, i) => (i === 0 ? { ...r, s: 803, d: 0.65, v: 16 } : r)),
  };
  const f = stepFormation({ ...r, riders: base.riders })!;
  const active = { ...r, formation: f };
  const hit = stepRace(active, { steer: -1, action: false }, track);
  const still = stepRace(active, { steer: 0, action: false }, track);
  expect(hit.riders[1]!.v).toBe(still.riders[1]!.v);
});
it('does not label a rider who voluntarily eases behind the row as blocked', () => {
  let r = {
    ...row(),
    refRule: 'gamble' as const,
    allocation: { ...row().allocation, roles: [] },
    riders: row().riders.map((r, i) => ({ ...r, v: 16, s: i ? 802.3 : 800 })),
  };
  for (let i = 0; i < 18; i++)
    r = stepRace(r, { steer: 0, action: false, ease: true }, track) as typeof r;
  expect(r.boxedIn).not.toBe(true);
});
it('requires continuous row closure rather than crediting an early closed frame', () => {
  const r = row();
  const formation = stepFormation(r)!;
  const broken = {
    ...r,
    time: 21,
    formation,
    riders: r.riders.map((r, i) => (i === 1 ? { ...r, d: 0.4 } : r)),
  };
  expect(stepFormation(broken)?.heldAt).toBeNull();
  const restored = { ...r, time: 22, formation: stepFormation(broken)! };
  expect(stepFormation(restored)?.heldAt).toBe(22);
});
