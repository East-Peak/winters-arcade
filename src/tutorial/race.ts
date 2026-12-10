/** Training-only setup and controls. Normal races never call these adapters. */
import { createRace, livePlace, stepRace } from '../game/race';
import { fieldPlan } from '../game/field';
import { rosterFor } from '../game/roster';
import type { IntentTable } from '../game/brain';
import { steerToward } from '../game/brain/view';
import { clamp } from '../game/dynamics';
import type { Control, Race } from '../game/types';
import { padAt } from '../track/course';
import { strongestDraft } from '../sim';
import type { Track } from '../track/types';
import type { Lesson, Observation } from './director';
import { TUTORIAL_COPY } from '../ui/copy';

export const MENTOR_KIT = { jersey: 0xffffff, shorts: 0x202332, helmet: 0xffffff } as const;
export function trainingTrack(track: Track): Track {
  const from = straight(track).start + 100;
  return {
    ...track,
    course: {
      ...track.course,
      tactics: false,
      lesson: { freeUntil: 0, quietUntil: 0 },
      pieces: [
        ...track.course.pieces.filter((p) => p.kind !== 'cup' && p.kind !== 'pad'),
        { kind: 'cup', id: 'tutorial-cup', at: from - 40, d: -1.4 },
        { kind: 'pad', id: 'tutorial-pad', from, to: from + 60 },
      ],
    },
  };
}
/** Longest straight leaves room to teach before the real next bend. */
function straight(track: Track): { start: number; end: number } {
  let start = 0;
  let best = { start: 0, end: 0 };
  for (const p of track.samples) {
    if (Math.abs(p.curvature) >= 0.002) start = p.s + track.step;
    else if (p.s - start > best.end - best.start) best = { start, end: p.s };
  }
  return best;
}
export function setupLesson(track: Track, lesson: Lesson, seed: number): Race {
  const base = createRace(track, rosterFor(track.course, fieldPlan(6)));
  const s = straight(track).start + (lesson.setup.atPad ? 105 : 30);
  const lane = 0.8 + ((seed >>> 0) % 3) * 0.1;
  return {
    ...base,
    riders: base.riders.map((r, i) => {
      const ahead =
        lesson.setup.position === 'front' ? -5 : lesson.setup.position === 'back' ? 20 : 4;
      const d = i <= 1 ? lane : lane + (i % 2) * 1.2;
      return {
        ...r,
        s: i === 0 ? s : s + ahead - (i === 1 ? 0 : i * 3.5),
        d,
        v: 10,
        effort: {
          ...r.effort,
          legs: i === 0 ? lesson.setup.legs : 1,
          matches: i === 0 ? (lesson.setup.matches ?? r.effort.matches) : r.effort.matches,
        },
        profile: {
          ...r.profile,
          name: i === 1 ? TUTORIAL_COPY.mentor : r.profile.name,
          strength: 1,
          abilities: { flat: 1, climb: 1, sprint: 1, endurance: 1 },
          lane: d,
          attacksAt: [],
          takesBottle: false,
          timid: true,
        },
      };
    }),
  };
}
const trainingIntents: IntentTable = {
  ride: {
    think(view) {
      const { me, race, index } = view;
      const player = race.riders[0]!;
      // Mentor waits ahead of a dropped player; no teleporting or player speed assistance.
      const target = index === 1 ? player.s + 4 : race.riders[1]!.s - (index - 1) * 3.5;
      const cap = clamp(10 + (target - me.s) * 0.6, 4, 12);
      return { control: { steer: steerToward(view, me.profile.lane), action: false, cap } };
    },
  },
};
export function stepTraining(race: Race, control: Control, track: Track): Race {
  return stepRace(race, control, track, trainingIntents);
}
export function observe(race: Race, track: Track, steer = 0, before: Race = race): Observation {
  const p = race.riders[0]!;
  const shelter = strongestDraft(p, race.riders);
  const lap = Math.floor(p.s / track.length);
  const next = track.samples.find(
    (s) => s.s > p.s % track.length && Math.abs(s.curvature) >= 0.002,
  );
  return {
    time: race.time,
    d: p.d,
    steer,
    speed: p.v,
    gained: race.events.some((e) => e.type === 'pickup' && e.rider === 0),
    attack: race.events.some((e) => e.type === 'attack' && e.rider === 0),
    boosted: padAt(track.course, before.riders[0]!.s) !== null,
    s: p.s,
    legs: p.effort.legs,
    pushing: p.pushing,
    easing: p.easing,
    place: livePlace(race),
    onWheel: !p.offRoad && shelter.reduction >= 0.05,
    corner: next ? lap * track.length + next.s : (lap + 1) * track.length,
    racing: race.phase === 'racing',
  };
}
