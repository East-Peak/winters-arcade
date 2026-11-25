import { describe, expect, it } from 'vitest';
import {
  BAR,
  HOOK,
  HOOK_VARIATION_LAST_BAR,
  LOOP_BARS,
  LOOP_STEPS,
  MIXOLYDIAN,
  PARTS,
  easeBpm,
  expandLoop,
  layersFor,
  midiToFreq,
  noteToMidi,
  targetBpm,
  terrainMode,
  transpose,
  type Part,
} from './score';

const PITCHED: Part[] = ['bass', 'lead', 'arp', 'arpDouble'];

describe('terrain mapping', () => {
  it('maps grade to mode with a +/-3% dead band', () => {
    expect(terrainMode(0)).toBe('flat');
    expect(terrainMode(3)).toBe('flat');
    expect(terrainMode(-3)).toBe('flat');
    expect(terrainMode(3.01)).toBe('climb');
    expect(terrainMode(-3.01)).toBe('descent');
  });

  it('targets 112 climbing, 132 flat, 156 descending', () => {
    expect(targetBpm(8)).toBe(112);
    expect(targetBpm(0)).toBe(132);
    expect(targetBpm(-8)).toBe(156);
  });

  it('drops hats on the climb and doubles the arpeggio on the descent', () => {
    expect(layersFor('climb')).toEqual({ hats: false, arpDouble: false });
    expect(layersFor('flat')).toEqual({ hats: true, arpDouble: false });
    expect(layersFor('descent')).toEqual({ hats: true, arpDouble: true });
  });
});

describe('easeBpm', () => {
  it('moves toward the target at 12 BPM per second', () => {
    expect(easeBpm(132, 156, 1)).toBeCloseTo(144);
    expect(easeBpm(132, 112, 0.5)).toBeCloseTo(126);
  });

  it('never overshoots the target', () => {
    expect(easeBpm(150, 156, 10)).toBe(156);
    expect(easeBpm(115, 112, 10)).toBe(112);
    expect(easeBpm(132, 132, 1)).toBe(132);
  });

  it('is frame-rate independent', () => {
    let a = 132;
    for (let i = 0; i < 60; i++) a = easeBpm(a, 156, 1 / 60);
    let b = 132;
    for (let i = 0; i < 20; i++) b = easeBpm(b, 156, 1 / 20);
    expect(a).toBeCloseTo(b, 9);
    expect(a).toBeCloseTo(144, 9);
  });

  it('ignores zero or negative dt', () => {
    expect(easeBpm(132, 156, 0)).toBe(132);
    expect(easeBpm(132, 156, -1)).toBe(132);
  });
});

describe('transpose', () => {
  it('lifts the descent a whole tone', () => {
    expect(transpose('feed')).toBe(0);
    expect(transpose('climb')).toBe(0);
    expect(transpose('descent')).toBe(2);
  });
});

describe('pitch helpers', () => {
  it('converts note names to midi and frequency', () => {
    expect(noteToMidi('A4')).toBe(69);
    expect(noteToMidi('C#5')).toBe(73);
    // Spellings the table doesn't have must fail loudly, not land an octave-step out.
    expect(() => noteToMidi('E#4')).toThrow(/bad note name/);
    expect(() => noteToMidi('B#3')).toThrow(/bad note name/);
    expect(() => noteToMidi('H2')).toThrow(/bad note name/);
    expect(noteToMidi('A2')).toBe(45);
    expect(midiToFreq(69)).toBeCloseTo(440);
    expect(midiToFreq(81)).toBeCloseTo(880);
  });
});

describe('expandLoop', () => {
  const events = expandLoop();

  it('is deterministic', () => {
    expect(expandLoop()).toEqual(events);
  });

  it('is exactly 16 bars of sixteenths', () => {
    expect(LOOP_BARS).toBe(16);
    expect(LOOP_STEPS).toBe(16 * BAR);
  });

  it('keeps every event inside the loop with positive durations', () => {
    for (const e of events) {
      expect(e.time).toBeGreaterThanOrEqual(0);
      expect(e.duration).toBeGreaterThan(0);
      expect(e.time + e.duration).toBeLessThanOrEqual(LOOP_STEPS);
    }
  });

  it('has every part present', () => {
    for (const p of PARTS) expect(events.some((e) => e.part === p)).toBe(true);
  });

  it('keeps every pitched note in A mixolydian', () => {
    for (const e of events.filter((x) => PITCHED.includes(x.part))) {
      const pc = (noteToMidi(e.note) - 69 + 1200) % 12;
      expect(MIXOLYDIAN).toContain(pc);
    }
  });

  it('fills the lead hook with no overlaps and exactly 16 sixteenths per bar', () => {
    const lead = events.filter((e) => e.part === 'lead').sort((a, b) => a.time - b.time);
    for (let i = 1; i < lead.length; i++) {
      expect(lead[i]!.time).toBeGreaterThanOrEqual(lead[i - 1]!.time + lead[i - 1]!.duration);
    }
    expect(lead.every((e) => e.time % 1 === 0 && e.duration % 1 === 0)).toBe(true);
  });

  it('writes every hook bar to exactly 16 sixteenths', () => {
    for (const bar of [...HOOK, HOOK_VARIATION_LAST_BAR]) {
      expect(bar.reduce((n, [, d]) => n + d, 0)).toBe(BAR);
    }
    expect(HOOK).toHaveLength(4);
  });

  it('plays bass in driving eighths, 8 notes in every bar', () => {
    const bass = events.filter((e) => e.part === 'bass');
    for (let bar = 0; bar < LOOP_BARS; bar++) {
      const inBar = bass.filter((e) => Math.floor(e.time / BAR) === bar);
      expect(inBar.map((e) => e.time % BAR)).toEqual([0, 2, 4, 6, 8, 10, 12, 14]);
    }
  });

  it('sums to exactly 16 bars of real event time for the gapless parts', () => {
    const total = (p: Part) =>
      events.filter((e) => e.part === p).reduce((n, e) => n + e.duration, 0);
    expect(total('bass')).toBe(LOOP_STEPS);
    expect(total('hat')).toBe(LOOP_STEPS);
    expect(total('arp')).toBe(LOOP_BARS * 4);
    expect(total('arpDouble')).toBe(LOOP_BARS * 4);
    expect(total('kick')).toBe(LOOP_BARS * 4);
    expect(total('snare')).toBe(LOOP_BARS * 4);
    const lead = events.filter((e) => e.part === 'lead');
    for (let bar = 0; bar < LOOP_BARS; bar++) {
      const sum = lead
        .filter((e) => Math.floor(e.time / BAR) === bar)
        .reduce((n, e) => n + e.duration, 0);
      expect(sum).toBeLessThanOrEqual(BAR);
      expect(sum).toBeGreaterThan(8);
    }
  });

  it('keeps the rhythm section on the grid in every bar', () => {
    const steps = (p: Part, bar: number) =>
      events
        .filter((e) => e.part === p && Math.floor(e.time / BAR) === bar)
        .map((e) => e.time - bar * BAR)
        .sort((a, b) => a - b);
    for (let bar = 0; bar < LOOP_BARS; bar++) {
      expect(steps('kick', bar)).toEqual([0, 8]);
      expect(steps('snare', bar)).toEqual([4, 12]);
      expect(steps('hat', bar)).toEqual(Array.from({ length: 16 }, (_, i) => i));
      expect(steps('arp', bar)).toEqual([2, 6, 10, 14]);
      expect(steps('arpDouble', bar)).toEqual([3, 7, 11, 15]);
    }
  });

  it('repeats the 4-bar hook with exactly one variation', () => {
    const lead = events.filter((e) => e.part === 'lead');
    const phrase = (n: number) =>
      lead
        .filter((e) => e.time >= n * 4 * BAR && e.time < (n + 1) * 4 * BAR)
        .map((e) => ({ t: e.time - n * 4 * BAR, note: e.note, d: e.duration }));
    expect(phrase(1)).toEqual(phrase(0));
    expect(phrase(2)).toEqual(phrase(0));
    expect(phrase(3)).not.toEqual(phrase(0));
    // the variation is confined to the last bar of the phrase
    const head = (p: ReturnType<typeof phrase>) => p.filter((e) => e.t < 3 * BAR);
    expect(head(phrase(3))).toEqual(head(phrase(0)));
  });

  it('sorts events by time for stable scheduling', () => {
    for (let i = 1; i < events.length; i++) {
      expect(events[i]!.time).toBeGreaterThanOrEqual(events[i - 1]!.time);
    }
  });
});
