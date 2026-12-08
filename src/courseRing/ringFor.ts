import type { CourseId } from '../track/course';
import { COURSE_IDS, courseRoad } from '../track/courses';
import { courseRing, type CourseRing } from './courseRing';

const files = import.meta.glob<CourseRing>('../../courses-src/*/out/ring.json', {
  eager: true,
  import: 'default',
});
const savedRings: Readonly<Record<string, CourseRing>> = Object.fromEntries(
  Object.entries(files).map(([path, ring]) => [path.split('/')[3]!, ring]),
);

/** Shipped roads take precedence; generated outlines also cover courses not compiled yet. */
export function ringFor(id: string, rings = savedRings): CourseRing {
  if ((COURSE_IDS as readonly string[]).includes(id)) return courseRing(courseRoad(id as CourseId));
  const ring = Object.hasOwn(rings, id) ? rings[id] : undefined;
  if (ring) return ring;
  throw new RangeError(`unknown course "${id}"; run course:ring to generate its outline`);
}
