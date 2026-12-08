import type { CourseRing, RingShape } from './courseRing';

export interface IndexedRing {
  readonly id: string;
  readonly name: string;
  readonly ring: CourseRing;
  readonly shape?: RingShape;
}

/** Heights remain in real meters so all picker outlines can share one vertical scale. */
export function ringIndex(entries: readonly IndexedRing[]) {
  const courses = [...entries]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map(({ id, name, ring, shape }) => ({
      id,
      name,
      shape: ring.shape ?? shape ?? 'loop',
      lapM: ring.lapM,
      climbM: ring.climbM,
      source: ring.source ?? 'compiled',
      maxHeightM: ring.points.reduce((max, p) => Math.max(max, p[2]), 0),
    }));
  return {
    courses,
    maxClimbM: courses.reduce((max, c) => Math.max(max, c.climbM), 0),
    maxHeightM: courses.reduce((max, c) => Math.max(max, c.maxHeightM), 0),
  };
}
