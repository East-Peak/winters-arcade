import { describe, expect, it } from 'vitest';
import { CALM, onRoad, type Wind } from '../sim';
import { loadTrack } from '../track/courses';
import { realHeadingAt } from '../track/query';
import { frameView } from './frame';
import { GAME } from './config';
import { createRace, stepRace } from './race';
import { raceReadout } from './readout';
import { crosswindMark, sheltersOf } from './shelters';
import type { Race, Rider } from './types';

const track = loadTrack('winters');

/** A wind that blows straight across the road at race distance `s`. */
function acrossAt(s: number, speed: number): Wind {
  const heading = (realHeadingAt(track, s) * 180) / Math.PI;
  return { from: (heading - 90 + 360) % 360, speed };
}

function setPlayer(race: Race, s: number): Race {
  return { ...race, riders: race.riders.map((r, i): Rider => (i === 0 ? { ...r, s } : r)) };
}

describe('the crosswind warning', () => {
  it('has no mark in calm air, and none on a road the wind never crosses strongly', () => {
    expect(crosswindMark(track, CALM)).toBeNull();
    const behind: Wind = {
      from: ((realHeadingAt(track, 500) * 180) / Math.PI + 180) % 360,
      speed: 0.4,
    };
    expect(crosswindMark(track, behind)).toBeNull();
  });

  it('marks the first stretch where the crosswind is strong', () => {
    const wind = acrossAt(500, 5);
    const at = crosswindMark(track, wind);
    expect(at).not.toBeNull();
    expect(Math.abs(onRoad(wind, realHeadingAt(track, at as number)).cross)).toBeGreaterThanOrEqual(
      GAME.wind.crosswindWarn,
    );
  });

  it('is told once, as the player rides into it, and never in calm air', () => {
    const wind = acrossAt(500, 5);
    const at = crosswindMark(track, wind) as number;
    let told = 0;
    let again = setPlayer(createRace(track, undefined, wind), at - 0.1);
    for (let i = 0; i < 120; i++) {
      again = stepRace(again, { steer: 0, action: false }, track);
      told += again.events.filter((e) => e.type === 'crosswind').length;
    }
    expect(told).toBe(1);
    let calm = setPlayer(createRace(track), at - 0.1);
    for (let i = 0; i < 120; i++) {
      calm = stepRace(calm, { steer: 0, action: false }, track);
      expect(calm.events.some((e) => e.type === 'crosswind')).toBe(false);
    }
  });
});

describe('what the screens read of the wind', () => {
  it('puts the wind in the readout the map and the title read', () => {
    const wind = acrossAt(500, 5);
    expect(raceReadout(createRace(track, undefined, wind), track).wind).toBe(wind);
  });

  it('gives every rider the shelter the rules use, for the drawn arrows', () => {
    const wind = acrossAt(26, 5);
    const race = createRace(track, undefined, wind);
    const view = frameView(race, race, 1, 0, track);
    const shelters = sheltersOf(race, track);
    view.riders.forEach((r, i) => expect(r.shelter).toEqual(shelters?.[i]));
    const calm = createRace(track);
    frameView(calm, calm, 1, 0, track).riders.forEach((r) =>
      expect(r.shelter).toEqual({ shear: 0, length: 1 }),
    );
  });
});
