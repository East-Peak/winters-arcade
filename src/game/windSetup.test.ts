import { describe, expect, it } from 'vitest';
import { CALM, pickWind } from '../sim';
import { NO_WILD } from '../track/wild';
import { courseDefinition, loadTrack } from '../track/courses';
import { createRace } from './race';
import { rosterFor, ROSTER } from './roster';

describe('wind in the race setup', () => {
  it('lists only calm for the slice, so its races cannot change', () => {
    const { winds } = courseDefinition('slice');
    expect(winds).toHaveLength(1);
    expect(winds[0]?.wind).toEqual(CALM);
  });
  it('lists three winds for the full lap: prevailing, the same strong, and a northerly', () => {
    const options = courseDefinition('winters').winds;
    expect(options).toHaveLength(3);
    const [prevailing, strong, north] = options.map((o) => o.wind);
    expect(prevailing?.from).toBe(225);
    expect(strong?.from).toBe(225);
    expect(strong?.speed).toBeGreaterThan(prevailing?.speed ?? Infinity);
    expect(north?.from).toBe(0);
    expect(options[0]?.weight).toBeGreaterThan(options[1]?.weight ?? Infinity);
  });
  it('starts a race in calm air unless told otherwise, and keeps the wind it was given', () => {
    const track = loadTrack('winters');
    expect(createRace(track).wind).toBe(CALM);
    const wind = { from: 270, speed: 4 };
    expect(createRace(track, rosterFor(track.course, ROSTER), wind).wind).toBe(wind);
  });
  it('draws the same wind for the same seed, and the slice always draws calm', () => {
    const winters = courseDefinition('winters').winds;
    expect(pickWind(winters, 9)).toBe(pickWind(winters, 9));
    expect(pickWind(courseDefinition('slice').winds, 9)).toEqual(CALM);
  });
});

describe('wild cards in the race setup', () => {
  it('a race carries the wild cards it was given, and none unless told', () => {
    const track = loadTrack('winters');
    expect(createRace(track).wild).toBe(NO_WILD);
    const wild = { surprise: 4240, musette: 'two' as const };
    expect(createRace(track, rosterFor(track.course, ROSTER), CALM, wild).wild).toBe(wild);
  });
});
