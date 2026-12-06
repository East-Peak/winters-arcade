import { describe, expect, it } from 'vitest';
import {
  BAR,
  expandLoop,
  PARTS,
  layersFor,
  noteToMidi,
  terrainMode,
  type Part,
  type ScoreEvent,
  type TerrainMode,
} from './score';
import {
  HOOK_B,
  LOOP_BARS_B,
  LOOP_STEPS_B,
  MAJOR,
  PROGRESSION_B,
  expandLoopB,
  hurryBpmB,
  targetBpmB,
} from './scoreB';

const TONIC_PC = 2; // D
const PITCHED: Part[] = ['bass', 'lead', 'arp', 'arpDouble'];
const events = expandLoopB();
const inBar = (p: Part, bar: number) =>
  events.filter((e) => e.part === p && Math.floor(e.time / BAR) === bar);
const steps = (p: Part, bar: number) =>
  inBar(p, bar)
    .map((e) => e.time - bar * BAR)
    .sort((a, b) => a - b);
const range = (n: number, f = (i: number) => i) => Array.from({ length: n }, (_, i) => f(i));
const FILL_BARS = [7, 15, 23];

describe('tempo', () => {
  it('runs 124 on the flat, slower climbing, faster descending, hurrying past that', () => {
    expect(targetBpmB(0)).toBe(124);
    expect(targetBpmB(8)).toBe(110);
    expect(targetBpmB(-8)).toBe(140);
    expect(hurryBpmB()).toBe(168);
  });
});

describe('structure', () => {
  it('is at least the 16 bars of tune a: an A section, a contrasting B section, A again', () => {
    expect(LOOP_BARS_B).toBe(24);
    expect(LOOP_STEPS_B).toBe(LOOP_BARS_B * BAR);
    expect(PROGRESSION_B).toHaveLength(LOOP_BARS_B);
    expect(HOOK_B).toHaveLength(LOOP_BARS_B);
  });

  it('makes the B section differ from the A section in chords and in melody', () => {
    const a = PROGRESSION_B.slice(0, 8);
    const b = PROGRESSION_B.slice(8, 16);
    expect(b).not.toEqual(a);
    expect(HOOK_B.slice(8, 16)).not.toEqual(HOOK_B.slice(0, 8));
    // the last A section is the first, but for its closing bar
    expect(PROGRESSION_B.slice(16)).toEqual(a);
    expect(HOOK_B.slice(16, 23)).toEqual(HOOK_B.slice(0, 7));
    expect(HOOK_B[23]).not.toEqual(HOOK_B[7]);
  });

  it('is in D major, not tune a key or mode', () => {
    expect(MAJOR).toEqual([0, 2, 4, 5, 7, 9, 11]);
    const first = events.find((e) => e.part === 'bass')!;
    expect(noteToMidi(first.note) % 12).toBe(TONIC_PC);
    // it opens on the tonic chord and ends on the dominant that turns it round
    expect(PROGRESSION_B[0]).toBe(0);
    expect(PROGRESSION_B.at(-1)).toBe(4);
  });
});

describe('expandLoopB', () => {
  it('is deterministic and sorted by time', () => {
    expect(expandLoopB()).toEqual(events);
    for (let i = 1; i < events.length; i++) {
      expect(events[i]!.time).toBeGreaterThanOrEqual(events[i - 1]!.time);
    }
  });

  it('keeps every event inside the loop on whole sixteenths', () => {
    for (const e of events) {
      expect(e.time).toBeGreaterThanOrEqual(0);
      expect(e.duration).toBeGreaterThan(0);
      expect(Number.isInteger(e.time) && Number.isInteger(e.duration)).toBe(true);
      expect(e.time + e.duration).toBeLessThanOrEqual(LOOP_STEPS_B);
    }
  });

  it('keeps every pitched note in D major', () => {
    for (const e of events.filter((x) => PITCHED.includes(x.part))) {
      expect(MAJOR).toContain((noteToMidi(e.note) - TONIC_PC + 120) % 12);
    }
  });

  it('writes every hook bar to exactly 16 sixteenths, and plays it without overlaps', () => {
    for (const bar of HOOK_B) expect(bar.reduce((n, [, d]) => n + d, 0)).toBe(BAR);
    const lead = events.filter((e) => e.part === 'lead');
    for (let i = 1; i < lead.length; i++) {
      expect(lead[i]!.time).toBeGreaterThanOrEqual(lead[i - 1]!.time + lead[i - 1]!.duration);
    }
    for (let bar = 0; bar < LOOP_BARS_B; bar++) {
      const sum = inBar('lead', bar).reduce((n, e) => n + e.duration, 0);
      expect(sum).toBeGreaterThan(8);
      expect(sum).toBeLessThanOrEqual(BAR);
    }
  });

  it('opens with a fanfare that leaps up the tonic chord', () => {
    const first = events.filter((e) => e.part === 'lead').slice(0, 3);
    expect(first.map((e) => e.time)).toEqual([0, 2, 4]);
    const midis = first.map((e) => noteToMidi(e.note));
    expect(midis[1]! - midis[0]!).toBeGreaterThanOrEqual(3);
    expect(midis[2]! - midis[1]!).toBeGreaterThanOrEqual(3);
  });

  it('drives the bass in sixteenths, a note on every step of every bar', () => {
    for (let bar = 0; bar < LOOP_BARS_B; bar++) {
      expect(steps('bass', bar)).toEqual(range(16));
      expect(inBar('bass', bar).every((e) => e.duration === 1)).toBe(true);
    }
  });

  it('puts the bass on the chord root at the top of each bar', () => {
    for (let bar = 0; bar < LOOP_BARS_B; bar++) {
      const top = inBar('bass', bar).find((e) => e.time === bar * BAR)!;
      const pc = (noteToMidi(top.note) - TONIC_PC + 120) % 12;
      expect(pc).toBe(MAJOR[PROGRESSION_B[bar]! % 7]);
    }
  });

  it('keeps the arpeggio on the grid, eighths for the main layer and the gaps for the double', () => {
    for (let bar = 0; bar < LOOP_BARS_B; bar++) {
      expect(steps('arp', bar)).toEqual(range(8, (i) => i * 2));
      expect(steps('arpDouble', bar)).toEqual(range(8, (i) => i * 2 + 1));
    }
  });

  it('keeps the drum machine on its pattern, with a snare fill closing each section', () => {
    for (let bar = 0; bar < LOOP_BARS_B; bar++) {
      expect(steps('kick', bar)).toEqual([0, 8, 10]);
      expect(steps('hat', bar)).toEqual(range(8, (i) => i * 2));
      expect(steps('snare', bar)).toEqual(FILL_BARS.includes(bar) ? [4, 12, 13, 14, 15] : [4, 12]);
    }
  });

  it('has the parts each terrain mode asks for', () => {
    const present = (mode: TerrainMode) => {
      const on = layersFor(mode);
      return PARTS.filter((p) => {
        if (p === 'hat' && !on.hats) return false;
        if (p === 'arpDouble' && !on.arpDouble) return false;
        return events.some((e: ScoreEvent) => e.part === p);
      });
    };
    expect(present(terrainMode(8))).toEqual(['bass', 'lead', 'arp', 'kick', 'snare']);
    expect(present(terrainMode(0))).toEqual(['bass', 'lead', 'arp', 'kick', 'snare', 'hat']);
    expect(present(terrainMode(-8))).toEqual(PARTS);
  });

  it('shares no opening melody, bass line or chord rhythm with tune a', () => {
    const open = (list: ScoreEvent[], part: Part) =>
      list
        .filter((e) => e.part === part && e.time < 2 * BAR)
        .map((e) => [e.time, e.note, e.duration]);
    const a = expandLoop();
    for (const part of ['lead', 'bass', 'arp'] as const) {
      expect(open(events, part)).not.toEqual(open(a, part));
    }
    expect(steps('bass', 0)).not.toEqual(
      a.filter((e) => e.part === 'bass' && e.time < BAR).map((e) => e.time),
    );
  });
});
