import { expect, it } from 'vitest';
import { loadTrack } from '../track';
import { createRace } from './race';
import { newCooperation, stepCooperation } from './cooperation';
import { tacticsLine } from './tacticsLine';
import { createRaceReactions } from '../app/raceEffects';

it('reports actual recent pullers, not willing or assigned riders; sparse radio resets', () => {
  const track = loadTrack('slice');
  const base = createRace(track);
  const riders = base.riders.map((r, i) => ({ ...r, s: i === 0 ? 650 : 500 - i * 3, v: 22 }));
  const state = stepCooperation(newCooperation(1, riders.length), riders, 0, 2000, () => 1);
  const race = {
    ...base,
    riders,
    time: 20,
    cooperation: { ...state, lastPull: riders.map(() => -Infinity) },
    move: {
      ...base.move,
      move: { riders: [riders[0]!.profile.id], since: 0, gap: 6, trend: 0, streak: {} },
    },
  };
  expect(tacticsLine(race)).toEqual({ kind: 'hesitating', working: 0 });
  const working = {
    ...race,
    cooperation: {
      ...race.cooperation,
      lastPull: riders.map((_, i) => (i >= 1 && i <= 4 ? 19 : -Infinity)),
    },
  };
  expect(tacticsLine(working)).toEqual({ kind: 'chase', working: 4 });
  const fx = createRaceReactions(track);
  expect(fx.coach(working).popups.map((p) => p.text)).toContain('Four taking turns behind');
  expect(fx.coach(working).popups).toEqual([]);
  fx.reset();
  expect(fx.coach(working).popups.map((p) => p.text)).toContain('Four taking turns behind');
});
