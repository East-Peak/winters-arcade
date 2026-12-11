import { describe, expect, it } from 'vitest';
import {
  nextLesson,
  beginLesson,
  tickLesson,
  advanceLesson as acknowledge,
  LESSONS,
  type Observation,
} from './director';

const advanceLesson: typeof acknowledge = (script, state, observation) => {
  let next = acknowledge(script, state, observation);
  while (next.phase === 'card' && next.id === state.id)
    next = acknowledge(script, next, observation);
  return next;
};
const sample = (patch: Partial<Observation> = {}): Observation => ({
  time: 0,
  d: 1,
  steer: 0,
  speed: 10,
  gained: false,
  attack: false,
  boosted: false,
  onWheel: true,
  legs: 0.5,
  pushing: false,
  easing: false,
  place: 6,
  s: 50,
  corner: 200,
  racing: true,
  cornerId: null,
  crashed: false,
  finished: false,
  finishTime: null,
  ...patch,
});
const run = (id: string, seconds: number, patch: Partial<Observation> = {}) => {
  let state = beginLesson(LESSONS, id, sample());
  for (let time = 1; time <= seconds; time++)
    state = tickLesson(LESSONS, state, sample({ time, ...patch }));
  return state;
};
describe('lesson director', () => {
  it('holds the goal card until acknowledged; ignores repeated and backward clocks', () => {
    const card = beginLesson(LESSONS, 'line', sample());
    expect(card.phase).toBe('card');
    expect(tickLesson(LESSONS, card, sample({ time: 20 }))).toEqual(card);
    const live = advanceLesson(LESSONS, card, sample());
    expect(tickLesson(LESSONS, live, sample())).toEqual(live);
    expect(tickLesson(LESSONS, live, sample({ time: -1 }))).toEqual(live);
  });
  it('requires ten continuous seconds on a wheel and resets when lost', () => {
    let s = advanceLesson(LESSONS, beginLesson(LESSONS, 'line', sample()), sample());
    s = { ...s, memory: { left: 1, right: 1, steered: 1 } };
    s = tickLesson(LESSONS, s, sample({ time: 6 }));
    expect(s.progress).toBeCloseTo(0.72);
    s = tickLesson(LESSONS, s, sample({ time: 7, onWheel: false }));
    expect(s.progress).toBe(0.3);
    s = tickLesson(LESSONS, s, sample({ time: 16 }));
    expect(s.phase).toBe('live');
    s = tickLesson(LESSONS, s, sample({ time: 17 }));
    expect(s.phase).toBe('nice');
    expect(tickLesson(LESSONS, s, sample({ time: 18 })).phase).toBe('nice');
    expect(tickLesson(LESSONS, s, sample({ time: 18.2 })).phase).toBe('card');
  });
  it('refill requires real drafting, full Legs, and an increase from setup', () => {
    const s = advanceLesson(LESSONS, beginLesson(LESSONS, 'draft', sample()), sample());
    expect(tickLesson(LESSONS, s, sample({ time: 1, legs: 1, onWheel: false })).phase).toBe(
      'retry',
    );
    expect(tickLesson(LESSONS, s, sample({ time: 1, legs: 0.99 })).phase).toBe('live');
    expect(tickLesson(LESSONS, s, sample({ time: 1, legs: 1 })).phase).toBe('nice');
  });
  it('does not credit recovery earned off the wheel or by holding Ease', () => {
    for (const recovery of [{ onWheel: false }, { easing: true }]) {
      let s = advanceLesson(LESSONS, beginLesson(LESSONS, 'draft', sample()), sample());
      s = tickLesson(LESSONS, s, sample({ time: 1, legs: 1, ...recovery }));
      s = tickLesson(LESSONS, s, sample({ time: 2, legs: 1 }));
      expect(s.phase).toBe('retry');
      expect(s.progress).toBe(0);
    }
  });
  it('requires pushing to drain Legs, then easing to refill; neither alone counts', () => {
    const initial = sample({ legs: 1 });
    const live = advanceLesson(LESSONS, beginLesson(LESSONS, 'wind', initial), initial);
    expect(tickLesson(LESSONS, live, sample({ time: 2, legs: 1, easing: true })).phase).toBe(
      'live',
    );
    let s = tickLesson(LESSONS, live, sample({ time: 2, legs: 0.5, pushing: true }));
    expect(s.memory.drained).toBe(1);
    expect(s.phase).toBe('live');
    expect(tickLesson(LESSONS, s, sample({ time: 3, legs: 1 })).phase).toBe('retry');
    s = tickLesson(LESSONS, s, sample({ time: 4, legs: 1, easing: true }));
    expect(s.phase).toBe('nice');
  });
  it('requires actual steering both ways before a wheel hold can count', () => {
    let s = advanceLesson(
      LESSONS,
      beginLesson(LESSONS, 'line', sample({ d: 1 })),
      sample({ d: 1 }),
    );
    s = tickLesson(LESSONS, s, sample({ time: 10, d: 1 }));
    expect(s.progress).toBe(0);
    s = tickLesson(LESSONS, s, sample({ time: 11, d: 0.5, steer: -1 }));
    s = tickLesson(LESSONS, s, sample({ time: 12, d: 1.5, steer: 1 }));
    expect(s.memory.steered).toBe(1);
    expect(s.phase).toBe('live');
    s = tickLesson(LESSONS, s, sample({ time: 22, d: 1 }));
    expect(s.phase).toBe('nice');
  });
  it('move-up must start at the back and finish before the setup corner', () => {
    const s = advanceLesson(LESSONS, beginLesson(LESSONS, 'move-up', sample()), sample());
    expect(tickLesson(LESSONS, s, sample({ time: 2, place: 3, s: 199 })).phase).toBe('nice');
    expect(tickLesson(LESSONS, s, sample({ time: 2, place: 3, s: 200 })).phase).toBe('retry');
    const front = advanceLesson(
      LESSONS,
      beginLesson(LESSONS, 'move-up', sample({ place: 1 })),
      sample({ place: 1 }),
    );
    expect(tickLesson(LESSONS, front, sample({ time: 2, place: 2 })).phase).toBe('live');
  });
  it('allows unlimited practice without timeout; skips are distinct; reorder uses the script order', () => {
    let s = advanceLesson(LESSONS, beginLesson(LESSONS, 'line', sample()), sample());
    s = tickLesson(LESSONS, s, sample({ time: 100, onWheel: false }));
    expect(s.phase).toBe('live');
    const skipped = advanceLesson(
      LESSONS,
      advanceLesson(LESSONS, beginLesson(LESSONS, 'line', sample()), sample()),
      sample(),
    );
    expect(skipped.id).toBe('wind');
    expect(skipped.skipped).toEqual(['line']);
    expect(skipped.completed).toEqual([]);
    const reordered = [...LESSONS].reverse();
    expect(beginLesson(reordered, 'unknown', sample()).id).toBe('graduation');
    expect(run('line', 20).phase).toBe('card');
  });
});

it('teaches matches before zones and requires earned matches, a real ignition, and acceleration', () => {
  expect(LESSONS.map((l) => l.id)).toEqual([
    'line',
    'wind',
    'draft',
    'matches',
    'boost',
    'center-line',
    'move-up',
    'corners',
    'sprint',
    'graduation',
  ]);
  let s = advanceLesson(LESSONS, beginLesson(LESSONS, 'matches', sample()), sample());
  s = tickLesson(LESSONS, s, sample({ time: 1, attack: true, speed: 12 }));
  expect(s.phase).toBe('live');
  s = tickLesson(LESSONS, s, sample({ time: 2, gained: true, speed: 10 }));
  expect(s.memory.earned).toBe(1);
  s = tickLesson(LESSONS, s, sample({ time: 3, attack: true, speed: 10 }));
  expect(s.phase).toBe('live');
  s = tickLesson(LESSONS, s, sample({ time: 4, speed: 11 }));
  expect(s.phase).toBe('nice');
});
it('requires ignition inside the attack zone; riding in with a previously lit match does not count', () => {
  const live = advanceLesson(LESSONS, beginLesson(LESSONS, 'boost', sample()), sample());
  let s = tickLesson(LESSONS, live, sample({ time: 1, attack: true, speed: 10 }));
  s = tickLesson(LESSONS, s, sample({ time: 2, speed: 15 }));
  expect(s.phase).toBe('live');
  s = tickLesson(LESSONS, s, sample({ time: 3, attack: true, boosted: true, speed: 10 }));
  expect(tickLesson(LESSONS, s, sample({ time: 4, speed: 11 })).phase).toBe('nice');
});
it('skipping NICE preserves the earned completion, and skipping the ending is a no-op', () => {
  const nice = { ...beginLesson(LESSONS, 'wind', sample()), phase: 'nice' as const };
  const next = nextLesson(LESSONS, nice, sample(), true);
  expect(next.completed).toContain('wind');
  expect(next.skipped).not.toContain('wind');
  const done = { ...nice, phase: 'done' as const };
  expect(nextLesson(LESSONS, done, sample(), true)).toBe(done);
});

it('requires the halfway drain promised by the existing hint', () => {
  const initial = sample({ legs: 1 });
  const live = advanceLesson(LESSONS, beginLesson(LESSONS, 'wind', initial), initial);
  const shallow = tickLesson(LESSONS, live, sample({ time: 1, legs: 0.85, pushing: true }));
  expect(shallow.memory.drained).toBe(0);
});

it('offers a same-lesson retry if most recovery happened without Ease', () => {
  const initial = sample({ legs: 1 });
  let s = advanceLesson(LESSONS, beginLesson(LESSONS, 'wind', initial), initial);
  s = tickLesson(LESSONS, s, sample({ time: 1, legs: 0.5, pushing: true }));
  s = tickLesson(LESSONS, s, sample({ time: 2, legs: 0.65, easing: true }));
  s = tickLesson(LESSONS, s, sample({ time: 3, legs: 1 }));
  expect(s).toMatchObject({ id: 'wind', phase: 'retry' });
});
