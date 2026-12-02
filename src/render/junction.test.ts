import { describe, expect, it } from 'vitest';
import { loadTrack } from '../track';
import { FLARE } from './armMesh';
import { DEAD_END_LENGTH, planDeadEnd } from './junction';
import { withRunOut } from './runout';
import { sceneryFor } from './sceneryRecipes';
import { shoulderAt } from './sceneryZones';

const track = withRunOut(loadTrack('winters'));
const table = sceneryFor(track.course);
const AT = 1058;
const end = planDeadEnd(track, AT, shoulderAt(table, AT).out);

describe('the dead-end road', () => {
  it('leaves the race road cleanly: both its edges clear the asphalt within a flare of each other (no long sliver along the road)', () => {
    const [left, right] = end.mouth.exit;
    expect(Math.abs(left - right)).toBeLessThanOrEqual(2 * FLARE);
  });

  it('is a short stub that stops before it reaches the cross road', () => {
    const length = Math.hypot(end.road.bx - end.road.ax, end.road.bz - end.road.az);
    expect(length - end.mouth.start).toBeCloseTo(DEAD_END_LENGTH, 6);
    expect(DEAD_END_LENGTH).toBeLessThanOrEqual(28);
  });
});
