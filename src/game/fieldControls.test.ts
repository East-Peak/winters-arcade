import { describe, expect, it } from 'vitest';
import { loadSliceTrack } from '../track';
import { aiControl } from './brain';
import { createRace, fieldControls } from './race';
import type { Control } from './types';

const track = loadSliceTrack();

describe('fieldControls', () => {
  const race = createRace(track);
  const mine: Control = { steer: 0.25, action: true, push: true };

  it('gives the player their own control and every other rider their own policy', () => {
    const controls = fieldControls(race, mine, track);
    expect(controls).toHaveLength(race.riders.length);
    expect(controls[0]).toBe(mine);
    for (let i = 1; i < controls.length; i++) {
      expect(controls[i]).toEqual(aiControl(i, race, track));
    }
  });
});
