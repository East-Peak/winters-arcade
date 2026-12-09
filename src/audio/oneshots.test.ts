import { describe, expect, it } from 'vitest';
import { MIXOLYDIAN } from './score';
import { ONE_SHOT_NAMES, oneShot } from './oneshots';

const midiOf = (freq: number) => Math.round(69 + 12 * Math.log2(freq / 440));

describe('oneShot', () => {
  it('defines every named event with at least one note', () => {
    expect([...ONE_SHOT_NAMES].sort()).toEqual(
      [
        'attack',
        'bell',
        'bust',
        'closeCall',
        'disqualified',
        'engine',
        'finish',
        'grab',
        'kom',
        'quack',
        'released',
        'sittingIn',
        'uiTap',
        'uiConfirm',
        'uiOption',
        'uiBack',
        'uiRandom',
        'uiNope',
      ].sort(),
    );
    for (const name of ONE_SHOT_NAMES) {
      const shot = oneShot(name, 0);
      if (name === 'released') expect(shot.notes).toEqual([]);
      else expect(shot.notes.length).toBeGreaterThan(0);
    }
  });

  it('reports a duration that covers every note and stays short', () => {
    for (const name of ONE_SHOT_NAMES) {
      const shot = oneShot(name, 0);
      for (const n of shot.notes)
        expect(n.at + n.duration).toBeLessThanOrEqual(shot.duration + 1e-9);
      expect(shot.duration).toBeLessThan(3);
    }
  });

  it('bust is two high whistle blasts totalling about half a second', () => {
    const shot = oneShot('bust', 0);
    expect(shot.notes).toHaveLength(2);
    expect(shot.notes.every((n) => n.voice === 'whistle' && n.freq >= 2500)).toBe(true);
    expect(shot.duration).toBeGreaterThan(0.45);
    expect(shot.duration).toBeLessThan(0.55);
  });

  it('bell is two rings of the bell voice, the same pitch, quicker than a second', () => {
    const shot = oneShot('bell', 0);
    const rings = shot.notes.filter((n) => n.voice === 'bell');
    expect(rings).toHaveLength(2);
    expect(rings[0]!.freq).toBe(rings[1]!.freq);
    expect(shot.duration).toBeLessThan(1.2);
  });

  it('closeCall is one short dry peep, not the bust whistle', () => {
    const shot = oneShot('closeCall', 0);
    expect(shot.notes).toHaveLength(1);
    expect(shot.notes[0]!.voice).toBe('peep');
    expect(shot.duration).toBeLessThan(oneShot('bust', 0).duration / 2);
  });

  it('kom is a four-note ascending fanfare in key', () => {
    const notes = oneShot('kom', 0).notes;
    expect(notes).toHaveLength(4);
    for (let i = 1; i < 4; i++) expect(notes[i]!.freq).toBeGreaterThan(notes[i - 1]!.freq);
    for (const n of notes) expect(MIXOLYDIAN).toContain((midiOf(n.freq) - 69 + 1200) % 12);
  });

  it('finish is longer than kom and ends on the tonic chord', () => {
    const finish = oneShot('finish', 0);
    expect(finish.duration).toBeGreaterThan(oneShot('kom', 0).duration);
    const last = finish.notes.filter((n) => n.at === Math.max(...finish.notes.map((x) => x.at)));
    expect(last.length).toBeGreaterThanOrEqual(3);
    expect(
      [...new Set(last.map((n) => (midiOf(n.freq) - 69 + 1200) % 12))].sort((a, b) => a - b),
    ).toEqual([0, 4, 7]);
  });

  it('disqualified slides downward', () => {
    const notes = oneShot('disqualified', 0).notes;
    expect(notes.length).toBeGreaterThanOrEqual(3);
    for (const n of notes) expect(n.glideTo!).toBeLessThan(n.freq);
    expect(notes[notes.length - 1]!.freq).toBeLessThan(notes[0]!.freq);
  });

  it('sittingIn is a soft two-note pad and uiTap a tiny click', () => {
    const sit = oneShot('sittingIn', 0);
    expect(sit.notes).toHaveLength(2);
    expect(sit.notes.every((n) => n.voice === 'pad')).toBe(true);
    expect(oneShot('uiTap', 0).duration).toBeLessThan(0.05);
  });

  it('grab chirps upward then glugs low', () => {
    const [chirp, glug] = oneShot('grab', 0).notes;
    expect(chirp!.glideTo!).toBeGreaterThan(chirp!.freq);
    expect(glug!.freq).toBeLessThan(chirp!.freq);
  });

  it('attack sweeps upward with a kick', () => {
    const notes = oneShot('attack', 0).notes;
    expect(notes.some((n) => n.voice === 'thump')).toBe(true);
    const sweep = notes.find((n) => n.glideTo !== undefined)!;
    expect(sweep.glideTo!).toBeGreaterThan(sweep.freq);
  });

  it('lifts keyed notes by the key offset but leaves whistles alone', () => {
    const base = oneShot('kom', 0).notes;
    const up = oneShot('kom', 2).notes;
    up.forEach((n, i) => expect(n.freq / base[i]!.freq).toBeCloseTo(2 ** (2 / 12), 9));
    expect(oneShot('bust', 2)).toEqual(oneShot('bust', 0));
    expect(oneShot('closeCall', 2)).toEqual(oneShot('closeCall', 0));
  });
});
