import { COURSE_IDS, courseRoad } from '../track/courses';
import { courseRing, type CourseRing } from './courseRing';

type Loaders = Readonly<Record<string, () => Promise<CourseRing>>>;

/** The picker needs one outline at a time, not every route in the calendar. */
export function createRingLoader(
  loaders: Loaders,
  initial: ReadonlyMap<string, CourseRing> = new Map(),
) {
  const ready = new Map(initial);
  const pending = new Map<string, Promise<CourseRing>>();
  return {
    peek: (id: string): CourseRing | null => ready.get(id) ?? null,
    load(id: string): Promise<CourseRing> {
      const cached = ready.get(id);
      if (cached) return Promise.resolve(cached);
      const active = pending.get(id);
      if (active) return active;
      if (!Object.hasOwn(loaders, id))
        return Promise.reject(new RangeError(`unknown course "${id}"`));
      const task = loaders[id]!().then((ring) => {
        ready.set(id, ring);
        return ring;
      });
      pending.set(id, task);
      void task.catch(() => pending.delete(id));
      return task;
    },
  };
}

const files = import.meta.glob<CourseRing>('../../courses-src/*/out/ring.json', {
  import: 'default',
});
export const pickerRings = createRingLoader(
  Object.fromEntries(Object.entries(files).map(([path, load]) => [path.split('/')[3]!, load])),
  // Preserve the four shipped outlines exactly; their roads are already used by the menu.
  new Map(
    COURSE_IDS.filter((id) => ['slice', 'winters', 'berkeley', 'pescadero'].includes(id)).map(
      (id) => [id, courseRing(courseRoad(id))],
    ),
  ),
);
