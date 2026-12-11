import {
  markCenterLine,
  centerLine,
  constrainCenterLine,
  lineContact,
  LINE_END_CLEARANCE,
} from './centerLine';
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
  return markCenterLine(
    {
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
    },
    straight(track).start + 180,
  );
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
  if (lesson.id === 'graduation') return createRace(track, rosterFor(track.course, fieldPlan(12)));
  const base = createRace(track, rosterFor(track.course, fieldPlan(6)));
  const s =
    lesson.id === 'center-line'
      ? centerLine(track)!.from - 20
      : lesson.id === 'sprint'
        ? base.riders[0]!.s
        : lesson.id === 'corners'
          ? (track.samples.find((p) => p.s > 20 && Math.abs(p.curvature) < 0.002)?.s ?? 20) + 20
          : straight(track).start + (lesson.setup.atPad ? 105 : 30);
  const lane = 0.8 + ((seed >>> 0) % 3) * 0.1;
  return {
    ...base,
    riders: base.riders.map((r, i) => {
      const ahead =
        lesson.id === 'center-line' && i === 1
          ? 12
          : lesson.setup.position === 'front'
            ? -5
            : lesson.setup.position === 'back'
              ? 20
              : 4;
      const d = i <= 1 ? lane : lane + (i % 2) * 1.2;
      return {
        ...r,
        s: i === 0 ? s : s + ahead - (i === 1 ? 0 : i * 3.5),
        d,
        v: 12.5,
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
const pacingIntents = (demo: boolean): IntentTable => ({
  ride: {
    think(view) {
      const { me, race, index } = view;
      const player = race.riders[0]!;
      // Mentor eases for a dropped player, but keeps rolling: stopping ahead of a
      // blocked player creates a feedback deadlock. Corner safety still applies.
      const target =
        index === 1 ? player.s + (demo ? 12 : 4) : race.riders[1]!.s - (index - 1) * 3.5;
      let cap = clamp(
        Math.min(demo ? 10 : 14, player.v) + (target - me.s) * 0.6,
        0,
        demo ? 12 : 16,
      );
      if (me.s > player.s && me.s - player.s < 8) cap = Math.max(cap, Math.min(8, player.v + 2));
      return { control: { steer: steerToward(view, me.profile.lane), action: false, cap } };
    },
  },
});
const trainingIntents = pacingIntents(false);
const demonstrationIntents = pacingIntents(true);
const rollingTracks = new WeakMap<Track, { laps: number; track: Track }>();
/** Keep a finish beyond the field, and repeat cups/zones on every practice lap. */
function rollingTrack(track: Track, race: Race): Track {
  const laps = Math.max(2, Math.floor(Math.max(...race.riders.map((r) => r.s)) / track.length) + 2);
  let cached = rollingTracks.get(track);
  if (cached?.laps !== laps) {
    cached = { laps, track: { ...track, course: { ...track.course, laps } } };
    rollingTracks.set(track, cached);
  }
  return cached.track;
}
export function stepTraining(
  race: Race,
  control: Control,
  track: Track,
  demo = false,
  finish = false,
): Race {
  const next = stepRace(
    race,
    demo
      ? {
          steer: clamp((race.riders[0]!.profile.lane - race.riders[0]!.d) * 2, -1, 1),
          action: false,
        }
      : control,
    finish ? track : rollingTrack(track, race),
    demo ? demonstrationIntents : trainingIntents,
  );
  // Guided demonstration: roll the camera rider with Mentor, ignoring player input.
  // Integrate the same displacement so the teaching gap cannot drift with draft acceleration.
  const guided = demo
    ? {
        ...next,
        riders: [
          {
            ...next.riders[0]!,
            s: race.riders[0]!.s + next.riders[1]!.s - race.riders[1]!.s,
            v: next.riders[1]!.v,
          },
          ...next.riders.slice(1),
        ],
      }
    : next;
  return constrainCenterLine(race, guided, track);
}

const cornerRanges = new WeakMap<Track, readonly { from: number; to: number }[]>();
/** Contiguous curved samples form one real corner, including a turn across the lap seam. */
export function cornerAt(track: Track, distance: number): number | null {
  let ranges = cornerRanges.get(track);
  if (!ranges) {
    const found: { from: number; to: number }[] = [];
    for (const point of track.samples) {
      if (Math.abs(point.curvature) < 0.002) continue;
      const end = Math.min(track.length, point.s + track.step);
      const last = found.at(-1);
      if (last && point.s <= last.to + 1e-6) last.to = end;
      else found.push({ from: point.s, to: end });
    }
    ranges = found;
    cornerRanges.set(track, ranges);
  }
  const lap = Math.floor(distance / track.length);
  const local = distance - lap * track.length;
  const range = ranges.find((r) => local >= r.from && local < r.to);
  if (!range) return null;
  const last = ranges.at(-1);
  const from =
    range.from === 0 && last?.to === track.length ? last.from - track.length : range.from;
  return lap * track.length + from;
}
export function observe(race: Race, track: Track, steer = 0, before: Race = race): Observation {
  const p = race.riders[0]!;
  const shelter = strongestDraft(p, race.riders);
  const lap = Math.floor(p.s / track.length);
  const next = track.samples.find(
    (s) => s.s > p.s % track.length && Math.abs(s.curvature) >= 0.002,
  );
  return {
    lineContact: lineContact(race),
    lineStart: centerLine(track)?.from,
    offRoad: p.offRoad,
    lineEnd: centerLine(track) ? centerLine(track)!.to + LINE_END_CLEARANCE : undefined,
    time: race.time,
    d: p.d,
    steer,
    speed: p.v,
    gained: race.events.some((e) => e.type === 'pickup' && e.rider === 0),
    attack: race.events.some((e) => e.type === 'attack' && e.rider === 0),
    boosted: padAt(track.course, before.riders[0]!.s % track.length) !== null,
    s: p.s,
    legs: p.effort.legs,
    pushing: p.pushing,
    easing: p.easing,
    place: livePlace(race),
    onWheel: !p.offRoad && shelter.reduction >= 0.05,
    corner: next ? lap * track.length + next.s : (lap + 1) * track.length,
    racing: race.phase === 'racing',
    cornerId: cornerAt(track, p.s),
    crashed: race.events.some((e) => e.type === 'crash' && e.rider === 0),
    finished: race.phase === 'finished' && p.finishTime !== null,
    finishTime: p.finishTime,
  };
}
