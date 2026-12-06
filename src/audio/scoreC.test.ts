import { describe, expect, it } from 'vitest';
import {
  BAR,
  PARTS,
  expandLoop,
  layersFor,
  noteToMidi,
  terrainMode,
  type Part,
  type ScoreEvent,
  type TerrainMode,
} from './score';
import { expandLoopB, PROGRESSION_B } from './scoreB';
import {
  BLUE_NOTES,
  HOOK_C,
  LOOP_BARS_C,
  LOOP_STEPS_C,
  MAJOR_C,
  PROGRESSION_C,
  expandLoopC,
  hurryBpmC,
  targetBpmC,
} from './scoreC';

const TONIC_PC = 5; // F
const PITCHED: Part[] = ['bass', 'lead', 'arp', 'arpDouble'];
const events = expandLoopC();
const pc = (note: string) => (noteToMidi(note) - TONIC_PC + 120) % 12;
const inBar = (p: Part, bar: number) =>
  events.filter((e) => e.part === p && Math.floor(e.time / BAR) === bar);
const steps = (p: Part, bar: number) =>
  inBar(p, bar)
    .map((e) => e.time - bar * BAR)
    .sort((a, b) => a - b);
const range = (n: number, f = (i: number) => i) => Array.from({ length: n }, (_, i) => f(i));
const FILL_BARS = [7, 15, 23];
const BASS_STEPS = [0, 3, 4, 6, 8, 11, 12, 14, 15];

describe('tempo', () => {
  it('runs 150 on the flat, slower climbing, faster descending, hurrying past that', () => {
    expect(targetBpmC(0)).toBe(150);
    expect(targetBpmC(8)).toBe(132);
    expect(targetBpmC(-8)).toBe(164);
    expect(hurryBpmC()).toBe(188);
  });
});

describe('structure', () => {
  it('is 24 bars: an A section, a contrasting B section, A and a turnaround', () => {
    expect(LOOP_BARS_C).toBe(24);
    expect(LOOP_STEPS_C).toBe(LOOP_BARS_C * BAR);
    expect(PROGRESSION_C).toHaveLength(LOOP_BARS_C);
    expect(HOOK_C).toHaveLength(LOOP_BARS_C);
  });

  it('makes the B section differ from the A section in chords and in melody', () => {
    const roots = (a: number, b: number) => PROGRESSION_C.slice(a, b);
    expect(roots(8, 16)).not.toEqual(roots(0, 8));
    expect(HOOK_C.slice(8, 16)).not.toEqual(HOOK_C.slice(0, 8));
    expect(roots(16, 20)).toEqual(roots(0, 4));
    expect(HOOK_C.slice(16, 20)).toEqual(HOOK_C.slice(0, 4));
    expect(HOOK_C.slice(20)).not.toEqual(HOOK_C.slice(4, 8));
  });

  it('is in F major, with a different progression from tune b', () => {
    expect(MAJOR_C).toEqual([0, 2, 4, 5, 7, 9, 11]);
    expect(BLUE_NOTES).toEqual([3, 6, 10]);
    expect(PROGRESSION_C[0]).toEqual({ root: 0, quality: 'maj' });
    expect(PROGRESSION_C[3]).toEqual({ root: 7, quality: 'dom' });
    expect(PROGRESSION_C.slice(0, 8).map((c) => c.quality)).toContain('min');
    expect(PROGRESSION_C.slice(0, 8).map((c) => c.root)).not.toEqual(
      PROGRESSION_B.slice(0, 8).map((d) => [0, 2, 4, 5, 7, 9, 11][d]),
    );
    const first = events.find((e) => e.part === 'bass')!;
    expect(pc(first.note)).toBe(0);
  });
});

describe('expandLoopC', () => {
  it('is deterministic and sorted by time', () => {
    expect(expandLoopC()).toEqual(events);
    for (let i = 1; i < events.length; i++) {
      expect(events[i]!.time).toBeGreaterThanOrEqual(events[i - 1]!.time);
    }
  });

  it('keeps every event inside the loop on whole sixteenths', () => {
    for (const e of events) {
      expect(e.duration).toBeGreaterThan(0);
      expect(Number.isInteger(e.time) && Number.isInteger(e.duration)).toBe(true);
      expect(e.time).toBeGreaterThanOrEqual(0);
      expect(e.time + e.duration).toBeLessThanOrEqual(LOOP_STEPS_C);
    }
  });

  it('keeps every pitched note in F major or on a blue note', () => {
    const allowed = [...MAJOR_C, ...BLUE_NOTES];
    for (const e of events.filter((x) => PITCHED.includes(x.part))) {
      expect(allowed).toContain(pc(e.note));
    }
  });

  it('uses blue and passing notes in the lead, but only briefly', () => {
    const lead = events.filter((e) => e.part === 'lead');
    const blue = lead.filter((e) => !MAJOR_C.includes(pc(e.note)));
    expect(blue.length).toBeGreaterThan(0);
    for (const e of blue) expect(e.duration).toBeLessThanOrEqual(2);
  });

  it('writes every hook bar to exactly 16 sixteenths, and plays it without overlaps', () => {
    for (const bar of HOOK_C) expect(bar.reduce((n, [, d]) => n + d, 0)).toBe(BAR);
    const lead = events.filter((e) => e.part === 'lead');
    for (let i = 1; i < lead.length; i++) {
      expect(lead[i]!.time).toBeGreaterThanOrEqual(lead[i - 1]!.time + lead[i - 1]!.duration);
    }
    for (let bar = 0; bar < LOOP_BARS_C; bar++) {
      const sum = inBar('lead', bar).reduce((n, e) => n + e.duration, 0);
      expect(sum).toBeGreaterThan(8);
      expect(sum).toBeLessThanOrEqual(BAR);
    }
  });

  it('leaps around: the lead jumps a fourth or more often in every A-section bar', () => {
    for (let bar = 0; bar < 8; bar++) {
      const m = inBar('lead', bar).map((e) => noteToMidi(e.note));
      const leaps = m.slice(1).filter((n, i) => Math.abs(n - m[i]!) >= 5).length;
      expect(leaps, `bar ${bar}`).toBeGreaterThanOrEqual(1);
    }
  });

  it('plays a syncopated bass: the same bouncing steps every bar, a walk up into each loop turn', () => {
    for (let bar = 0; bar < LOOP_BARS_C; bar++) {
      expect(steps('bass', bar)).toEqual(
        bar === 23 ? [0, 3, 4, 6, 8, 11, 12, 13, 14, 15] : BASS_STEPS,
      );
    }
    const last = inBar('bass', 23)
      .filter((e) => e.time >= 23 * BAR + 12)
      .map((e) => noteToMidi(e.note));
    // a chromatic climb, C D Eb E, into the F at the top
    expect(last.map((n, i) => n - last[0]! - [0, 2, 3, 4][i]!)).toEqual([0, 0, 0, 0]);
  });

  it('puts the bass on the chord root at the top of each bar', () => {
    for (let bar = 0; bar < LOOP_BARS_C; bar++) {
      const top = inBar('bass', bar).find((e) => e.time === bar * BAR)!;
      expect(pc(top.note)).toBe(PROGRESSION_C[bar]!.root);
    }
  });

  it('stabs the chord on the off-beats: third on the arp, fifth or seventh on the double', () => {
    for (let bar = 0; bar < LOOP_BARS_C; bar++) {
      expect(steps('arp', bar)).toEqual([2, 6, 10, 14]);
      expect(steps('arpDouble', bar)).toEqual([2, 6, 10, 14]);
      const { root, quality } = PROGRESSION_C[bar]!;
      const arp = inBar('arp', bar)[0]!;
      const dbl = inBar('arpDouble', bar)[0]!;
      expect(pc(arp.note)).toBe((root + (quality === 'min' ? 3 : 4)) % 12);
      expect(pc(dbl.note)).toBe((root + (quality === 'dom' ? 10 : 7)) % 12);
      expect(inBar('arp', bar).every((e) => e.duration === 1)).toBe(true);
    }
  });

  it('keeps the drum machine on its pattern: busy sixteenth hats, snare on two and four, a fill closing each section', () => {
    for (let bar = 0; bar < LOOP_BARS_C; bar++) {
      expect(steps('kick', bar)).toEqual([0, 6, 8, 11]);
      expect(steps('hat', bar)).toEqual(range(16));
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

  it('shares no opening melody, bass line or rhythm with tune a or tune b', () => {
    const open = (list: ScoreEvent[], part: Part) =>
      list
        .filter((e) => e.part === part && e.time < 2 * BAR)
        .map((e) => [e.time, e.note, e.duration]);
    for (const other of [expandLoop(), expandLoopB()]) {
      for (const part of ['lead', 'bass', 'arp'] as const) {
        expect(open(events, part)).not.toEqual(open(other, part));
      }
    }
  });
});
