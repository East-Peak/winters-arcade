import { expect, it, vi } from 'vitest';
import { createRace } from '../game/race';
import { loadTrack } from '../track';
import { freezeCourse, type PieceKind } from '../track/course';
import { createHudPainter } from './hudPaint';
import { createRaceReactions } from './raceEffects';

const without = (...kinds: PieceKind[]) => {
  const track = loadTrack('slice');
  const course = { ...track.course };
  Reflect.deleteProperty(course, 'taper');
  return {
    ...track,
    course: freezeCourse({
      ...course,
      pieces: course.pieces.filter((p) => !kinds.includes(p.kind)),
    }),
  };
};

it.each([['feed'], ['kom'], ['feed', 'kom']] as PieceKind[][])(
  'does not invent a climb card or sweep when landmarks are absent: %j',
  (...absent) => {
    const track = without(...absent);
    const readouts = { update: vi.fn(), showClimbCard: vi.fn() };
    const painter = createHudPainter({
      track,
      readouts,
      hud: { update: vi.fn() },
      touch: { setAction: vi.fn() },
      audio: { setTerrain: vi.fn(), setSection: vi.fn() },
      now: () => 0,
    });
    const reactions = createRaceReactions(track);
    const base = createRace(track);
    for (let reset = 0; reset < 2; reset++) {
      for (let s = 0; s < track.length; s += 20) {
        const race = { ...base, riders: base.riders.map((r) => ({ ...r, s })) };
        painter.paint({ race, screen: 'racing', easing: false, canArgue: false });
        if (absent.includes('kom')) {
          expect(reactions.coach(race).popups.some((p) => p.key === 'cleanLine')).toBe(false);
          reactions.react({ type: 'closeCall' }, race);
        }
      }
      reactions.reset();
      painter.reset();
    }
    expect(readouts.showClimbCard).not.toHaveBeenCalled();
    expect(readouts.update).toHaveBeenCalled();
  },
);

it('does not announce ghost cups on a course without cups', () => {
  const track = without('cup');
  const reactions = createRaceReactions(track);
  const base = createRace(track);
  const race = {
    ...base,
    riders: base.riders.map((r, i) => ({
      ...r,
      s: i === 0 ? 200 : 0,
      effort: { ...r.effort, matches: 1 },
    })),
  };
  expect(reactions.coach(race).popups.some((p) => p.key === 'cupLeft')).toBe(false);
});
