import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { cameraPose, rigForAspect } from './camera';
import { beyondReach, drawsNothing, FOG_FAR, fogHides, seenFromStart } from './cull';
import { loadTrack } from '../track';
import { createTerrainField } from './terrainField';
import { sceneryFor } from './sceneryRecipes';
import { buildTerrainMesh } from './terrainMesh';

/** A deterministic spread of numbers in [0, 1). */
function stream(seed: number): () => number {
  let s = seed;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

describe('what the fog lets us leave out', () => {
  const eye = new Vector3(0, 10, 0);
  const forward = new Vector3(1, -0.1, 0).normalize();
  const depthOf = (p: Vector3): number => p.clone().sub(eye).dot(forward);

  it('hides a sphere only if all of it is deeper than the fog is thick', () => {
    expect(fogHides(eye, forward, new Vector3(FOG_FAR + 100, 10, 0), 50)).toBe(true);
    expect(fogHides(eye, forward, new Vector3(FOG_FAR + 40, 10, 0), 50)).toBe(false);
    // Far to the side, but not deep: the fog is depth, so this is not hidden.
    expect(fogHides(eye, forward, new Vector3(300, 10, 800), 50)).toBe(false);
  });

  it('never hides a sphere that holds a point the fog has not yet swallowed', () => {
    const next = stream(7);
    for (let i = 0; i < 5000; i++) {
      const centre = new Vector3(next() * 3000 - 1000, next() * 200, next() * 3000 - 1500);
      const radius = 10 + next() * 200;
      // A point inside the sphere.
      const p = centre
        .clone()
        .add(new Vector3(next() - 0.5, next() - 0.5, next() - 0.5).multiplyScalar(radius));
      if (p.distanceTo(centre) > radius) continue;
      if (fogHides(eye, forward, centre, radius))
        expect(depthOf(p)).toBeGreaterThan(FOG_FAR - 1e-6);
    }
  });
});

describe('on the slice, at the place a review found terrain culled', () => {
  const track = loadTrack('slice');
  const field = createTerrainField(track);
  const tiles = buildTerrainMesh(field, sceneryFor(track.course)).children.map((tile) => {
    const mesh = tile as import('three').Mesh;
    mesh.geometry.computeBoundingSphere();
    return mesh.geometry.boundingSphere!;
  });

  it.each([1610, 300, 900, 1300, 1900])(
    'hides no tile with ground nearer than the fog, at s=%i',
    (s) => {
      for (const aspect of [0.5, 1.78, 2.4]) {
        const pose = cameraPose(track, s, 1.8, rigForAspect(aspect));
        const eye = new Vector3(pose.position.x, pose.position.y, pose.position.z);
        const forward = new Vector3(pose.target.x, pose.target.y, pose.target.z)
          .sub(eye)
          .normalize();
        for (const sphere of tiles) {
          if (!fogHides(eye, forward, sphere.center, sphere.radius)) continue;
          // Everything in a hidden tile is deeper than the fog: its nearest possible point is too.
          const depth = sphere.center.clone().sub(eye).dot(forward);
          expect(depth - sphere.radius).toBeGreaterThan(FOG_FAR - 1e-6);
        }
      }
    },
  );
});

describe('a mesh with nothing in it', () => {
  it('is known by its geometry: no vertices, or none it would draw', () => {
    expect(drawsNothing(new BufferGeometry())).toBe(true);
    const empty = new BufferGeometry();
    empty.setAttribute('position', new Float32BufferAttribute([], 3));
    expect(drawsNothing(empty)).toBe(true);
    const one = new BufferGeometry();
    one.setAttribute('position', new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
    expect(drawsNothing(one)).toBe(false);
  });

  it('has a sphere at the origin of the world, which is why it must not be left to the culling', () => {
    // The lap starts at the origin: an empty mesh would be "in view" from anywhere that looks at the start.
    const empty = new BufferGeometry();
    empty.setAttribute('position', new Float32BufferAttribute([], 3));
    empty.computeBoundingSphere();
    expect(empty.boundingSphere!.center.length()).toBe(0);
  });
});

describe('what the first frame can see from the start line', () => {
  // The start looks east: heading 90 degrees, forward is +x.
  const start = { x: 100, z: 50, heading: Math.PI / 2 };

  it('is what stands within reach ahead of the line, or beside it', () => {
    expect(seenFromStart(start, 180, 50, 150)).toBe(true);
    expect(seenFromStart(start, 100, 90, 150)).toBe(true);
    expect(seenFromStart(start, 260, 50, 150)).toBe(false);
  });

  it('is not what stands behind the line: on a circuit that is the end of the lap, which the bakery makes after the first frame', () => {
    expect(seenFromStart(start, 40, 50, 150)).toBe(false);
    expect(seenFromStart(start, 0, 80, 150)).toBe(false);
    // A little behind still counts: the camera stands a few metres back from the first rider.
    expect(seenFromStart(start, 80, 50, 150)).toBe(true);
  });
});

describe('what is too far away to show', () => {
  const eye = new Vector3(0, 10, 0);

  it('hides a sphere only if its nearest point is past the reach, in any direction', () => {
    expect(beyondReach(eye, new Vector3(300, 10, 0), 50, 200)).toBe(true);
    expect(beyondReach(eye, new Vector3(240, 10, 0), 50, 200)).toBe(false);
    // To the side and behind counts the same: this is distance, not depth.
    expect(beyondReach(eye, new Vector3(0, 10, -300), 50, 200)).toBe(true);
    expect(beyondReach(eye, new Vector3(0, 10, -240), 50, 200)).toBe(false);
  });

  it('never hides a sphere the eye is inside', () => {
    expect(beyondReach(eye, new Vector3(5, 10, 0), 100, 20)).toBe(false);
  });
});
