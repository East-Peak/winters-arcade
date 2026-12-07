import { describe, expect, it } from 'vitest';
import { loadTrack } from '../track';
import { GAME } from './config';
import { frameView } from './frame';
import { createRace, stepRace } from './race';

const track = loadTrack('slice');
const idle = { steer: 0.5, action: false };

describe('frameView', () => {
  const a = stepRace(createRace(track), idle, track);
  const b = stepRace(a, idle, track);

  it('draws the latest state at alpha 1 and the previous one at alpha 0', () => {
    expect(frameView(a, b, 1, 0, track).riders[0]!.s).toBeCloseTo(b.riders[0]!.s, 12);
    expect(frameView(a, b, 0, 0, track).riders[0]!.s).toBeCloseTo(a.riders[0]!.s, 12);
  });

  it('blends positions between two steps, so motion is smooth on screens faster than the simulation', () => {
    const mid = frameView(a, b, 0.5, 0, track);
    mid.riders.forEach((r, i) => {
      expect(r.s).toBeCloseTo((a.riders[i]!.s + b.riders[i]!.s) / 2, 12);
      expect(r.d).toBeCloseTo((a.riders[i]!.d + b.riders[i]!.d) / 2, 12);
    });
    expect(mid.moto.s).toBeCloseTo((a.moto.s + b.moto.s) / 2, 12);
  });

  it('keeps a ref who is behind the player behind them, blended, and still watching', () => {
    const behind = (race: typeof a, back: number) => ({
      ...race,
      moto: { ...race.moto, s: race.riders[0]!.s - back, watching: true },
    });
    const view = frameView(behind(a, 30), behind(b, 34), 0.5, 0, track);
    expect(view.moto.s).toBeLessThan(view.riders[0]!.s);
    expect(view.moto.watching).toBe(true);
  });

  it('says how each cup is shown: solid, a ghost while the rule keeps it from the player, an outline while it is away', () => {
    // On the grid the player is fifth of six: the cups are theirs to take.
    expect(frameView(a, b, 1, 0, track).cups.map((c) => c.kind)).toEqual(
      b.pickups.map(() => 'solid'),
    );
    const led = { ...b, riders: b.riders.map((r, i) => (i === 0 ? { ...r, s: 500 } : r)) };
    const gone = {
      ...led,
      pickups: led.pickups.map((p, i) =>
        i === 1 ? { ...p, taken: true, readyAt: led.time + 1 } : p,
      ),
    };
    const cups = frameView(gone, gone, 1, 0, track).cups;
    expect(cups.map((c) => c.kind)).toEqual([
      'ghost',
      'respawning',
      'ghost',
      'ghost',
      'ghost',
      'ghost',
    ]);
    expect(cups[1]).toMatchObject({ progress: 1 - 1 / GAME.pickups.respawn });
    const over = frameView(led, { ...led, phase: 'finished' }, 1, 0, track).cups;
    expect(over.every((c) => c.kind === 'solid')).toBe(true);
  });

  it('does not blend across a restart or a jump', () => {
    const fresh = createRace(track);
    expect(frameView(b, fresh, 0.5, 0, track).riders[0]!.s).toBe(fresh.riders[0]!.s);
    let far = b;
    for (let i = 0; i < 30; i++) far = stepRace(far, idle, track);
    expect(frameView(a, far, 0.5, 0, track).riders[0]!.s).toBe(far.riders[0]!.s);
  });

  it("asks for full effort while the player pushes on, and the effort state's own level when not", () => {
    const push = { steer: 0.5, action: false, push: true };
    let race = createRace(track);
    for (let i = 0; i < 20; i++) race = stepRace(race, push, track);
    const pushing = frameView(race, race, 1, 0, track).riders[0]!;
    expect(race.riders[0]!.pushing).toBe(true);
    expect(pushing.exertion).toBe(1);
    const rest = createRace(track);
    expect(frameView(rest, rest, 1, 0, track).riders[0]!.exertion).toBe(0);
  });

  it('lights only the wake the player is sitting in', () => {
    let race = createRace(track);
    for (let i = 0; i < 120; i++) race = stepRace(race, { steer: 0, action: false }, track);
    const view = frameView(race, race, 1, 0, track);
    const leader = race.riders[0]!.leader;
    view.riders.forEach((r, i) => {
      if (i === leader) expect(r.wakeHeat).toBeGreaterThan(0);
      else expect(r.wakeHeat).toBe(0);
    });
  });

  it('has the ref glare after a close call and watch a rider near the line', () => {
    const race = createRace(track);
    const glaring = { ...race, moto: { ...race.moto, glareLeft: 1 } };
    expect(frameView(glaring, glaring, 1, 0, track).moto.glare).toBe(1);
    expect(frameView(race, race, 1, 0, track).moto.glare).toBe(0);
  });
});
