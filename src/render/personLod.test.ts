import { Mesh, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { PERSON_POSES, personFigure } from './personBody';
import {
  chooseCrowd,
  crowdBounds,
  DENSE_NEAR_AT,
  DISTANT_AT,
  CROWDED_NEAR_AT,
  CROWDED_PEOPLE,
  FAR_PERSON_AT,
  FAR_PERSON_HYSTERESIS,
  peopleNearAt,
  nextFar,
  type PersonLod,
} from './personLod';

const crowd0 = (): PersonLod => ({
  near: new Mesh(),
  far: new Mesh(),
  centre: new Vector3(),
  radius: 10,
  isFar: false,
  ready: true,
});

describe('the crowd at a distance', () => {
  it('submits the far version 100 m away and the near version at 30 m', () => {
    const c = crowd0();
    expect(chooseCrowd(c, 100)).toBe(c.far);
    expect(chooseCrowd(c, 30)).toBe(c.near);
  });

  it('shows the far version, never nothing, while the near one is not baked yet', () => {
    const c = { ...crowd0(), ready: false };
    expect(chooseCrowd(c, 10)).toBe(c.far);
    c.ready = true;
    expect(chooseCrowd(c, 10)).toBe(c.near);
  });

  it('does not flip-flop inside the hysteresis band: it keeps what it has', () => {
    const c = crowd0();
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

  it('has a far person of at most 380 triangles (the riders proportions kept: a round head, a chunky torso, limbs of the same weight), the same pose and look, in every pose', () => {
    for (const pose of PERSON_POSES) {
      for (const shirt of [0, 1, 2, 3, 4, 5]) {
        const far = personFigure(pose, shirt, 0, 1.1, true).geometry;
        const near = personFigure(pose, shirt, 0, 1.1, false).geometry;
        expect((far.getIndex()?.count ?? 0) / 3, `${pose} ${shirt}`).toBeLessThanOrEqual(380);
        // The same silhouette: the heights agree to a few centimeters, the widths within a hand.
        far.computeBoundingBox();
        near.computeBoundingBox();
        expect(Math.abs(far.boundingBox!.max.y - near.boundingBox!.max.y)).toBeLessThan(0.08);
        expect(Math.abs(far.boundingBox!.max.x - near.boundingBox!.max.x)).toBeLessThan(0.12);
        // As wide as the near one across the shoulders (a thin stick figure would fall short).
        const width = (g: typeof far): number => g.boundingBox!.max.x - g.boundingBox!.min.x;
        expect(width(far) / width(near), `${pose} ${shirt}`).toBeGreaterThan(0.93);
      }
    }
  });
});

describe('a dense tile and a distant version', () => {
  it('goes far sooner (70 m) when the tile is dense, where a light one is still near', () => {
    const light = crowd0();
    const dense = { ...crowd0(), nearAt: DENSE_NEAR_AT };
    expect(chooseCrowd(light, DENSE_NEAR_AT + 10)).toBe(light.near);
    expect(chooseCrowd(dense, DENSE_NEAR_AT + 10)).toBe(dense.far);
    expect(chooseCrowd(dense, 30)).toBe(dense.near);
  });

  it('shows the distant version past its distance, when the tile has one', () => {
    const c = { ...crowd0(), distant: new Mesh() };
    expect(chooseCrowd(c, DISTANT_AT + 20)).toBe(c.distant);
    expect(chooseCrowd(c, 100)).toBe(c.far);
  });
});

describe('where a crowd really is', () => {
  const at = (x: number, y: number, z: number) => ({
    matrix: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1] },
  });

  it('centres on the people, height included: a crowd 300 m up is not at sea level', () => {
    const b = crowdBounds([at(0, 300, 0), at(30, 310, 40)], 2);
    expect(b.x).toBeCloseTo(15, 6);
    expect(b.y).toBeCloseTo(305, 6);
    expect(b.z).toBeCloseTo(20, 6);
  });

  it('holds every figure inside its sphere and its ground circle', () => {
    const figures = [at(0, 300, 0), at(30, 310, 40), at(-12, 296, 9)];
    const b = crowdBounds(figures, 2);
    for (const f of figures) {
      const [x, y, z] = [f.matrix.elements[12]!, f.matrix.elements[13]!, f.matrix.elements[14]!];
      expect(Math.hypot(x - b.x, y - b.y, z - b.z)).toBeLessThanOrEqual(b.radius);
      expect(Math.hypot(x - b.x, z - b.z)).toBeLessThanOrEqual(b.edge);
    }
  });

  it('reads the distance to the crowd, not to sea level under it', () => {
    const b = crowdBounds([at(0, 300, 0)], 2);
    const camera = new Vector3(0, 301, 40);
    const crowd = { ...crowd0(), centre: new Vector3(b.x, b.y, b.z), edge: b.edge };
    // 40 m away on the same level: near (the old centre at y = 0 put it 300 m off, far).
    expect(chooseCrowd(crowd, Math.max(0, camera.distanceTo(crowd.centre) - b.edge))).toBe(
      crowd.near,
    );
  });
});

describe('where a crowd of people goes far', () => {
  const at = (x: number, z: number) => ({ x, z });
  const row = (n: number, from: number, gap: number) =>
    Array.from({ length: n }, (_, i) => at(from + i * gap, 0));

  it('is the usual distance for a crowd of the usual size', () => {
    expect(peopleNearAt(at(0, 0), row(CROWDED_PEOPLE, -60, 2), 110)).toBe(110);
    expect(peopleNearAt(at(0, 0), [], 110)).toBe(110);
  });

  it('is sooner where two crowds stand together: more than twenty-four people within 150 m', () => {
    expect(peopleNearAt(at(0, 0), row(CROWDED_PEOPLE + 1, -60, 2), 110)).toBe(CROWDED_NEAR_AT);
    // People further off than that do not count.
    const away = [...row(20, -40, 2), ...row(60, 200, 2)];
    expect(peopleNearAt(at(0, 0), away, 110)).toBe(110);
  });

  it('never moves a crowd further out than it was', () => {
    expect(peopleNearAt(at(0, 0), row(200, -60, 1), 60)).toBe(60);
    // Far people 24 px tall on a 540-line picture are 67 m off: the sooner distance keeps clear of that.
    expect(CROWDED_NEAR_AT).toBeGreaterThanOrEqual(75);
  });
});
