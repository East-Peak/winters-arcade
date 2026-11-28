import { describe, expect, it, vi } from 'vitest';
import { frameView } from '../game/frame';
import { createRace } from '../game/race';
import type { Race, RaceEvent, Rider } from '../game/types';
import { loadTrack } from '../track';
import { NO_WILD, type Wild } from '../track/wild';
import { createHudPainter } from './hudPaint';
import { createRaceReactions } from './raceEffects';

/*
 * The surprise prime on screen (spec B3, item 7): nothing on the road, the strip or the minimap
 * shows it until the leading rider is 300 m out. Then a bell rings, its mark joins the strip and
 * minimap list, "PRIME IN 300 m" counts down, and the road gets its line and banner.
 */

const winters = loadTrack('winters');
const start = createRace(winters);
const AT = 1800;
const BELL = AT - 300;
const draw = (surprise: number | null): Wild => ({ surprise, musette: 'one' });

/** The race with the player at `player` and rider 1 (the leader) at `lead`. */
const place = (player: number, lead: number, wild: Wild = draw(AT)): Race => ({
  ...start,
  wild,
  riders: start.riders.map((r, i) =>
    i === 0 ? ({ ...r, s: player } as Rider) : i === 1 ? ({ ...r, s: lead } as Rider) : r,
  ),
});

function rig() {
  const readouts = { update: vi.fn(), showClimbCard: vi.fn() };
  const painter = createHudPainter({
    track: winters,
    hud: { update: vi.fn() },
    touch: { setAction: vi.fn() },
    readouts,
    audio: { setTerrain: vi.fn(), setSection: vi.fn() },
    now: () => 0,
  });
  const paint = (race: Race) =>
    painter.paint({ race, screen: 'racing', easing: false, canArgue: false });
  const last = () => readouts.update.mock.calls.at(-1)?.[0];
  return { paint, last };
}

type Mark = { kind: string; id: string; at?: number };
const surpriseMarks = (marks: readonly Mark[]) => marks.filter((m) => m.id.includes('surprise'));

describe('before the bell: nothing carries the place', () => {
  it('the strip and minimap list is the course’s own, whatever was drawn', () => {
    const a = rig();
    const b = rig();
    a.paint(place(BELL - 100, BELL - 1));
    b.paint(place(BELL - 100, BELL - 1, draw(1950)));
    expect(surpriseMarks(a.last().marks)).toEqual([]);
    expect(a.last().marks).toEqual(b.last().marks);
    expect(a.last().primeCall).toBeNull();
  });

  it('everything handed to the readouts is the same for two different draws, byte for byte', () => {
    const a = rig();
    const b = rig();
    a.paint(place(BELL - 100, BELL - 1));
    b.paint(place(BELL - 100, BELL - 1, draw(4260)));
    expect(JSON.stringify(a.last())).toBe(JSON.stringify(b.last()));
    expect(JSON.stringify(a.last())).not.toContain(String(AT));
  });

  it('the frame the renderer is handed is the same for any draw, and has no place', () => {
    const one = place(BELL - 100, BELL - 1);
    const two = place(BELL - 100, BELL - 1, draw(5200));
    const none = place(BELL - 100, BELL - 1, NO_WILD);
    const view = (r: Race) => frameView(r, r, 1, 0, winters);
    expect(JSON.stringify(view(one))).toBe(JSON.stringify(view(two)));
    expect(JSON.stringify(view(one))).toBe(JSON.stringify(view(none)));
    expect(view(one).surprise).toBeNull();
  });
});

describe('from the bell on', () => {
  it('the mark joins the list, once, and the strip counts down from 300 m', () => {
    const { paint, last } = rig();
    paint(place(BELL - 40, BELL));
    expect(surpriseMarks(last().marks)).toEqual([
      { kind: 'prime', id: 'prime-surprise#0', at: AT },
    ]);
    expect(last().primeCall).toEqual({ id: 'prime-surprise#0', metres: 340 });
    const marks = last().marks;
    paint(place(BELL - 30, BELL + 10));
    expect(last().marks).toBe(marks);
  });

  it('the set primes and pads are still all there', () => {
    const { paint, last } = rig();
    paint(place(BELL, BELL));
    const kinds = (last().marks as Mark[]).map((m) => m.kind);
    expect(kinds.filter((k) => k === 'pad')).toHaveLength(3);
    expect(kinds.filter((k) => k === 'prime')).toHaveLength(3);
  });

  it('the road is handed its place', () => {
    const r = place(BELL, BELL);
    expect(frameView(r, r, 1, 0, winters).surprise).toBe(AT);
  });

  it('the call clears when it is won', () => {
    const { paint, last } = rig();
    const race = place(AT - 100, AT + 5);
    paint({ ...race, primesWon: [{ occurrence: 'prime-surprise#0', rider: 1 }] });
    expect(last().primeCall).toBeNull();
  });

  it('a restart forgets it: a new race has not rung', () => {
    const { paint, last } = rig();
    paint(place(BELL, BELL));
    paint({ ...start, wild: draw(AT) });
    expect(surpriseMarks(last().marks)).toEqual([]);
  });
});

describe('the bell is heard', () => {
  const rung: RaceEvent = { type: 'primeAhead', occurrence: 'prime-surprise#0' };

  it('the surprise prime rings a bell and says nothing over the road', () => {
    const reaction = createRaceReactions(winters).react(rung, place(BELL, BELL));
    expect(reaction).toEqual({ effects: [{ kind: 'sound', name: 'bell' }], popups: [] });
  });

  it('a set prime’s bell stays the strip’s alone', () => {
    const reaction = createRaceReactions(winters).react(
      { type: 'primeAhead', occurrence: 'prime-flats#0' },
      place(900, 900),
    );
    expect(reaction).toEqual({ effects: [], popups: [] });
  });
});
