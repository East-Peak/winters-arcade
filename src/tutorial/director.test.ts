import { describe, expect, it } from 'vitest';
import { beginLesson, tickLesson, advanceLesson, LESSONS, type Observation } from './director';

const sample = (patch: Partial<Observation> = {}): Observation => ({
  time: 0,
  onWheel: true,
  legs: 0.5,
  pushing: false,
  easing: false,
  place: 6,
  s: 50,
  corner: 200,
  racing: true,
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
    s = tickLesson(LESSONS, s, sample({ time: 6 }));
    expect(s.progress).toBe(0.6);
    s = tickLesson(LESSONS, s, sample({ time: 7, onWheel: false }));
    expect(s.progress).toBe(0);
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
  it('requires a draining eight-second pull, followed by dropping into a wheel', () => {
    let s = advanceLesson(
      LESSONS,
      beginLesson(LESSONS, 'wind', sample({ legs: 1 })),
      sample({ legs: 1 }),
    );
    s = tickLesson(
      LESSONS,
      s,
      sample({ time: 8, place: 1, onWheel: false, pushing: true, legs: 0.8 }),
    );
    expect(s.phase).toBe('live');
    expect(s.memory.pulled).toBe(1);
    expect(tickLesson(LESSONS, s, sample({ time: 9, place: 2 })).phase).toBe('nice');
    const cold = advanceLesson(LESSONS, beginLesson(LESSONS, 'wind', sample()), sample());
    expect(tickLesson(LESSONS, cold, sample({ time: 9, place: 1, onWheel: false })).progress).toBe(
      0,
    );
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
  it('times out to retry, never success; skips are distinct; reorder uses the script order', () => {
    let s = advanceLesson(LESSONS, beginLesson(LESSONS, 'line', sample()), sample());
    s = tickLesson(LESSONS, s, sample({ time: 100, onWheel: false }));
    expect(s.phase).toBe('retry');
    const skipped = advanceLesson(
      LESSONS,
      advanceLesson(LESSONS, beginLesson(LESSONS, 'line', sample()), sample()),
      sample(),
    );
    expect(skipped.id).toBe('draft');
    expect(skipped.skipped).toEqual(['line']);
    expect(skipped.completed).toEqual([]);
    const reordered = [...LESSONS].reverse();
    expect(beginLesson(reordered, 'unknown', sample()).id).toBe('move-up');
    expect(run('line', 20).phase).toBe('card');
  });
});
