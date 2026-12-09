import { describe, expect, it } from 'vitest';
import {
  SCREEN_EVENTS,
  SCREEN_STATES,
  TRANSITIONS,
  isLegal,
  isRaceScreen,
  raceMode,
  nextScreen,
  type ScreenEvent,
  type ScreenState,
} from './screenFlow';

/** Every legal move, written out: the table in the code must say exactly this and no more. */
const LEGAL: readonly [ScreenState, ScreenEvent, ScreenState][] = [
  ['title', 'start', 'racing'],
  ['racing', 'pause', 'paused'],
  ['racing', 'finished', 'finishing'],
  ['racing', 'disqualified', 'disqualified'],
  ['paused', 'resume', 'racing'],
  ['paused', 'restart', 'racing'],
  ['paused', 'quit', 'title'],
  ['paused', 'changeRace', 'title'],
  ['results', 'changeRace', 'title'],
  ['finishing', 'delayElapsed', 'podium'],
  ['disqualified', 'delayElapsed', 'podium'],
  ['podium', 'podiumDone', 'results'],
  ['results', 'start', 'racing'],
];

describe('screen flow', () => {
  it.each(LEGAL)('%s + %s -> %s', (from, event, to) => {
    expect(nextScreen(from, event)).toBe(to);
  });

  it('ignores every other event in every state (the state is returned unchanged)', () => {
    const legal = new Set(LEGAL.map(([from, event]) => `${from}/${event}`));
    let ignored = 0;
    for (const state of SCREEN_STATES)
      for (const event of SCREEN_EVENTS) {
        if (legal.has(`${state}/${event}`)) continue;
        expect(nextScreen(state, event), `${state} + ${event}`).toBe(state);
        ignored += 1;
      }
    expect(ignored).toBe(SCREEN_STATES.length * SCREEN_EVENTS.length - LEGAL.length);
  });

  it('has a table row for every state and nothing in it that the list above lacks', () => {
    expect(Object.keys(TRANSITIONS).sort()).toEqual([...SCREEN_STATES].sort());
    const count = Object.values(TRANSITIONS).reduce((n, row) => n + Object.keys(row).length, 0);
    expect(count).toBe(LEGAL.length);
  });

  it('cannot pause anywhere but while racing', () => {
    for (const state of SCREEN_STATES)
      if (state !== 'racing') expect(nextScreen(state, 'pause')).toBe(state);
  });

  it('every state can be reached from the title and the title from a pause', () => {
    const seen = new Set<ScreenState>(['title']);
    const queue: ScreenState[] = ['title'];
    for (let state = queue.shift(); state; state = queue.shift())
      for (const event of SCREEN_EVENTS) {
        const next = nextScreen(state, event);
        if (!seen.has(next)) {
          seen.add(next);
          queue.push(next);
        }
      }
    expect([...seen].sort()).toEqual([...SCREEN_STATES].sort());
  });

  it('a race is on screen while racing and paused, and not otherwise', () => {
    expect(SCREEN_STATES.filter(isRaceScreen)).toEqual(['racing', 'paused']);
  });

  it('says which events a screen can take', () => {
    for (const [from, event] of LEGAL) expect(isLegal(from, event)).toBe(true);
    expect(isLegal('title', 'pause')).toBe(false);
  });

  it('keeps the old three-word mode: a paused race is still racing', () => {
    expect(SCREEN_STATES.map(raceMode)).toEqual([
      'title',
      'racing',
      'racing',
      'over',
      'over',
      'over',
      'over',
    ]);
  });
});
