import { describe, expect, it } from 'vitest';
import type { CourseId } from '../track/course';
import { createCourseSwitch } from './courseWorld';

/** A world of parts that each remember which course they were built for. */
interface FakeWorld {
  readonly courseId: CourseId;
  readonly parts: Readonly<Record<string, CourseId>>;
}

function rig() {
  const log: string[] = [];
  const mounted: FakeWorld[] = [];
  const world = createCourseSwitch<FakeWorld>(
    {
      build: (id) => {
        log.push(`build:${id}`);
        return {
          courseId: id,
          parts: { track: id, readouts: id, painter: id, reactions: id, scene: id },
        };
      },
      mount: (next, previous) => {
        log.push(`mount:${next.courseId}<-${previous?.courseId ?? 'none'}`);
        mounted.push(next);
      },
      dispose: (old) => log.push(`dispose:${old.courseId}`),
    },
    'winters',
  );
  /** The one course every part of the world is for, or the list of disagreeing ones. */
  const identity = (w: FakeWorld): CourseId[] => [...new Set(Object.values(w.parts))];
  return { world, log, mounted, identity };
}

describe('the course switch', () => {
  it('builds the first world and mounts it with nothing before it', () => {
    const { world, log } = rig();
    expect(world.current.courseId).toBe('winters');
    expect(log).toEqual(['build:winters', 'mount:winters<-none']);
  });

  it('rebuilds every part for a new course, mounts it, and only then lets the old one go', () => {
    const { world, log, identity } = rig();
    log.length = 0;
    const next = world.activate('slice');
    expect(identity(next)).toEqual(['slice']);
    expect(world.current).toBe(next);
    expect(log).toEqual(['build:slice', 'mount:slice<-winters', 'dispose:winters']);
  });

  it('does nothing when asked for the course it already has', () => {
    const { world, log } = rig();
    const first = world.current;
    log.length = 0;
    expect(world.activate('winters')).toBe(first);
    expect(log).toEqual([]);
  });

  it('goes full, slice, full: each time one course in every part, and nothing left of the last', () => {
    const { world, mounted, identity, log } = rig();
    for (const id of ['slice', 'winters', 'slice', 'winters'] as const) {
      const now = world.activate(id);
      expect(identity(now)).toEqual([id]);
      expect(world.current.courseId).toBe(id);
    }
    expect(mounted.map((w) => w.courseId)).toEqual([
      'winters',
      'slice',
      'winters',
      'slice',
      'winters',
    ]);
    // Every world that was replaced was disposed of, once, and the live one never.
    expect(log.filter((l) => l.startsWith('dispose'))).toEqual([
      'dispose:winters',
      'dispose:slice',
      'dispose:winters',
      'dispose:slice',
    ]);
  });
});
