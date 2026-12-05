import { describe, expect, it } from 'vitest';
import type { CourseId } from '../track/course';
import { createCourseSwitch } from './courseWorld';

/** A world of parts that each remember which course they were built for. */
interface FakeWorld {
  readonly courseId: CourseId;
  readonly laps: number;
  readonly parts: Readonly<Record<string, CourseId>>;
}

function rig() {
  const log: string[] = [];
  const mounted: FakeWorld[] = [];
  const world = createCourseSwitch<FakeWorld>(
    {
      build: (id, laps) => {
        log.push(laps === 1 ? `build:${id}` : `build:${id}x${laps}`);
        return {
          courseId: id,
          laps,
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

  it('builds a new world for the same course over another number of laps, and none for the same again', () => {
    const { world, log } = rig();
    log.length = 0;
    const three = world.activate('winters', 3);
    expect(three.laps).toBe(3);
    expect(world.activate('winters', 3)).toBe(three);
    expect(world.activate('winters').laps).toBe(1);
    expect(log.filter((l) => l.startsWith('build'))).toEqual(['build:wintersx3', 'build:winters']);
  });
});
