import { describe, expect, it } from 'vitest';
import { compileShape } from '../test/courseShapes';
import { finishLine, lapLength } from '../track/course';
import { lapReadout, startsFinalLap } from './courseRules';
import { createRace, stepRace } from './race';
import type { Race } from './types';
import { sixRiders } from './testScene';

const control = { steer: 0, action: false };

describe('criterium lap boundaries', () => {
  const { track } = compileShape('criterium', 40);
  const { course } = track;
  const final = finishLine(course).at;
  const bell = final - lapLength(course);

  it('counts the current lap as remaining, then shows zero at and beyond the finish', () => {
    for (const [s, text] of [
      [0, '40 LAPS TO GO'],
      [bell - 0.01, '2 LAPS TO GO'],
      [bell, '1 LAP TO GO'],
      [final - 0.01, '1 LAP TO GO'],
      [final, '0 LAPS TO GO'],
      [final + 10, '0 LAPS TO GO'],
    ] as const) {
      expect(lapReadout(course, s)).toBe(text);
    }
  });

  it('fires at the final-lap boundary, never just before or again just after it', () => {
    expect(startsFinalLap(course, bell - 1, bell - 0.01, 10)).toBe(false);
    expect(startsFinalLap(course, bell - 0.01, bell, 10)).toBe(true);
    expect(startsFinalLap(course, bell, bell + 1, 10)).toBe(false);
  });

  it('rings for an AI leader, not again for the trailing player or a lead change', () => {
    const base = createRace(track, sixRiders(track));
    let race: Race = {
      ...base,
      time: 10,
      riders: base.riders.map((r, i) => ({ ...r, s: bell - (i === 1 ? 0.01 : 10 + i * 10) })),
    };
    race = stepRace(race, control, track);
    expect(race.events.filter((e) => e.type === 'finalLapBell')).toHaveLength(1);
    race = { ...race, riders: race.riders.map((r, i) => ({ ...r, s: bell - 0.01 - i * 10 })) };
    race = stepRace(race, control, track);
    expect(race.events.filter((e) => e.type === 'finalLapBell')).toHaveLength(0);
    expect(createRace(track, sixRiders(track)).finalLapBellRung).toBeUndefined();
  });
});

it('rings a one-lap rolling-start criterium on its first step only', () => {
  const { track } = compileShape('criterium');
  let race = stepRace(createRace(track, sixRiders(track)), control, track);
  expect(race.events.filter((e) => e.type === 'finalLapBell')).toHaveLength(1);
  race = stepRace(race, control, track);
  expect(race.events.filter((e) => e.type === 'finalLapBell')).toHaveLength(0);
});

it('does not count point-to-point laps and rejects invalid direct race settings', () => {
  const { track } = compileShape('point-to-point');
  expect(lapReadout(track.course, 0)).toBe('');
  expect(startsFinalLap(track.course, -1, 1, 0)).toBe(false);
  expect(() =>
    createRace({ ...track, course: { ...track.course, laps: 2 } }, sixRiders(track)),
  ).toThrow(/one pass/);
});

it('never judges center-line crossing on a closed criterium', () => {
  const { track } = compileShape('criterium', 3);
  let race = createRace(track, sixRiders(track));
  for (let i = 0; i < 200; i++) {
    race = {
      ...race,
      riders: race.riders.map((r, j) => ({ ...r, s: 300 + j * 20, d: -2 })),
      moto: { ...race.moto, s: 300, offset: 0 },
    };
    race = stepRace(race, control, track);
    expect(race.riders[0]!.centerline).toEqual(
      createRace(track, sixRiders(track)).riders[0]!.centerline,
    );
    expect(race.events.some((e) => ['bust', 'closeCall', 'disqualified'].includes(e.type))).toBe(
      false,
    );
    expect(race.moto.suspicion).toBe(0);
  }
});

it('ignores the opt-in referee gamble on a criterium with no center-line rule', () => {
  const { track } = compileShape('criterium', 3);
  const roster = sixRiders(track);
  let classic = createRace(track, roster);
  let gamble = createRace(track, roster, undefined, undefined, 'gamble');
  expect(gamble).toEqual(classic);
  for (let i = 0; i < 120; i++) {
    classic = stepRace(classic, { steer: -1, action: false }, track);
    gamble = stepRace(gamble, { steer: -1, action: false }, track);
    expect(gamble).toEqual(classic);
  }
});
