import { Mesh, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { PERSON_POSES, personFigure } from './personBody';
import {
  chooseCrowd,
  FAR_PERSON_AT,
  FAR_PERSON_HYSTERESIS,
  nextFar,
  type PersonLod,
} from './personLod';

const crowd = (): PersonLod => ({
  near: new Mesh(),
  far: new Mesh(),
  centre: new Vector3(),
  radius: 10,
  isFar: false,
  ready: true,
});

describe('the crowd at a distance', () => {
  it('submits the far version 100 m away and the near version at 30 m', () => {
    const c = crowd();
    expect(chooseCrowd(c, 100)).toBe(c.far);
    expect(chooseCrowd(c, 30)).toBe(c.near);
  });

  it('shows the far version, never nothing, while the near one is not baked yet', () => {
    const c = { ...crowd(), ready: false };
    expect(chooseCrowd(c, 10)).toBe(c.far);
    c.ready = true;
    expect(chooseCrowd(c, 10)).toBe(c.near);
  });

  it('does not flip-flop inside the hysteresis band: it keeps what it has', () => {
    const c = crowd();
    for (const d of [FAR_PERSON_AT - 4, FAR_PERSON_AT, FAR_PERSON_AT + 4]) {
      expect(chooseCrowd(c, d), `near at ${d}`).toBe(c.near);
    }
    chooseCrowd(c, FAR_PERSON_AT + 20);
    for (const d of [FAR_PERSON_AT + 4, FAR_PERSON_AT, FAR_PERSON_AT - 4]) {
      expect(chooseCrowd(c, d), `far at ${d}`).toBe(c.far);
    }
    // Only a clear step past the band brings the near version back.
    expect(chooseCrowd(c, FAR_PERSON_AT - FAR_PERSON_HYSTERESIS)).toBe(c.near);
    expect(nextFar(false, FAR_PERSON_AT + FAR_PERSON_HYSTERESIS)).toBe(true);
  });

  it('has a far person of at most 260 triangles, the same pose and look, in every pose', () => {
    for (const pose of PERSON_POSES) {
      for (const shirt of [0, 1, 2, 3, 4, 5]) {
        const far = personFigure(pose, shirt, 0, 0.7, true).geometry;
        const near = personFigure(pose, shirt, 0, 0.7, false).geometry;
        expect((far.getIndex()?.count ?? 0) / 3, `${pose} ${shirt}`).toBeLessThanOrEqual(260);
        // The same silhouette: the heights agree to a few centimeters, the widths within a hand.
        far.computeBoundingBox();
        near.computeBoundingBox();
        expect(Math.abs(far.boundingBox!.max.y - near.boundingBox!.max.y)).toBeLessThan(0.08);
        expect(Math.abs(far.boundingBox!.max.x - near.boundingBox!.max.x)).toBeLessThan(0.12);
      }
    }
  });
});
