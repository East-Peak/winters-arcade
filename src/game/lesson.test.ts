import { describe, expect, it } from 'vitest';
import profile from '../data/course-profile.json';
import { buildTrack, courseDefinition, trackConfig, type CoursePoint, type Track } from '../track';
import { GAME } from './config';
import { holdLaneSteer } from './dynamics';
import { newMoto } from './moto';
import { createRace, stepRace } from './race';
import type { Race, RaceEvent } from './types';

/** The slice with its lesson windows moved: proof that the race reads them from course data. */
function withLesson(freeUntil: number, quietUntil: number): Track {
  const base = trackConfig('slice');
  return buildTrack(profile.points as readonly CoursePoint[], {
    ...base,
    course: { ...base.course, lesson: { freeUntil, quietUntil } },
  });
}

const ride = (track: Track, race: Race, seconds: number, lane: number): RaceEvent[] => {
  const events: RaceEvent[] = [];
  let current = race;
  for (let i = 0; i < seconds / GAME.dt && current.phase === 'racing'; i++) {
    const me = current.riders[0]!;
    const steer = Math.max(-1, Math.min(1, (lane - me.d) * 3 + holdLaneSteer(me.v, 0)));
    current = stepRace(current, { steer, action: false, ease: false }, track);
    events.push(...current.events);
  }
  return events;
};

describe('the free lesson is course data', () => {
  const lawlessAt = (track: Track, s: number): Race => {
    const race = createRace(track);
    return {
      ...race,
      riders: race.riders.map((r, i) => (i === 0 ? { ...r, s, d: -1.2, v: 12 } : r)),
      moto: { ...newMoto(s), offset: 15, s: s + 15 },
    };
  };

  it('busts over the line wherever the course says the lesson is over', () => {
    // Inside the slice's own feed zone, but past this course's lesson.
    const short = withLesson(60, 40);
    const types = ride(short, lawlessAt(short, 100), 3, -1.2).map((e) => e.type);
    expect(types).toContain('bust');
    const full = courseDefinition('slice');
    expect(full.lesson.freeUntil).toBe(300);
    const normal = withLesson(300, 175);
    const free = ride(normal, lawlessAt(normal, 100), 3, -1.2).map((e) => e.type);
    expect(free).not.toContain('bust');
    expect(free).toContain('closeCall');
  });

  it('holds "sitting in" until the course says the quiet is over', () => {
    const wake = (track: Track, s: number): Race => {
      const race = createRace(track);
      return {
        ...race,
        riders: race.riders.map((r, i) =>
          i === 0
            ? { ...r, s, d: 2, v: 17, draftTime: 2.4 }
            : i === 1
              ? { ...r, s: s + 5, d: 2, v: 17 }
              : { ...r, s: s - 300, d: 3 },
        ),
        moto: { ...newMoto(s - 300), offset: 120, s: s - 180 },
      };
    };
    // Well clear of the feed zone at 400 m: said at once on the slice (quiet until 175)...
    const slice = withLesson(300, 175);
    expect(ride(slice, wake(slice, 400), 2, 2).map((e) => e.type)).toContain('sittingIn');
    // ...but held back on a course whose quiet runs to 600 m.
    const quiet = withLesson(300, 600);
    expect(ride(quiet, wake(quiet, 400), 2, 2).map((e) => e.type)).not.toContain('sittingIn');
  });
});
