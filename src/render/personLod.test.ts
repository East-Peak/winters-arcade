import { Mesh, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { PERSON_POSES, personFigure } from './personBody';
import {
  chooseCrowd,
  DENSE_NEAR_AT,
  DISTANT_AT,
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

describe('a dense tile and a distant version', () => {
  it('goes far at 45 m when the tile is dense, where a light one is still near', () => {
    const light = crowd();
    const dense = { ...crowd(), nearAt: DENSE_NEAR_AT };
    expect(chooseCrowd(light, 60)).toBe(light.near);
    expect(chooseCrowd(dense, 60)).toBe(dense.far);
    expect(chooseCrowd(dense, 30)).toBe(dense.near);
  });

  it('shows the distant version past its distance, when the tile has one', () => {
    const c = { ...crowd(), distant: new Mesh() };
    expect(chooseCrowd(c, DISTANT_AT + 20)).toBe(c.distant);
    expect(chooseCrowd(c, 100)).toBe(c.far);
  });
});
