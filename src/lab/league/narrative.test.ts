import { describe, expect, it } from 'vitest';
import { fakeRecord } from '../testRecords';
import { clock, narrate } from './narrative';
import { raceQuality } from './quality';
import type { ToldRace } from './run';
import type { RaceTrace, Sample } from './trace';

const IDS = ['you', 'diesel', 'feather', 'metronome', 'limpet', 'rookie'];
const sample = (t: number, over: Partial<Sample>): Sample => ({
  t,
  leader: 1,
  leaderS: t * 20,
  place: 3,
  gap: 0.5,
  clear: 0.2,
  ...over,
});

function told(trace: Partial<RaceTrace>, place = 1, over = {}): ToldRace {
  const full: RaceTrace = {
    line: 2000,
    ids: IDS,
    opening: 1,
    takes: [],
    km: { toGo: 1000, t: 45, behind: [0, 3.4, 3.6, 5, 9, 12] },
    moments: [],
    samples: [],
    firstAcross: 0,
    ...trace,
  };
  const record = fakeRecord(place, { persona: 'attacker', seed: 42, ...over }, 1.5);
  return { record, trace: full, quality: raceQuality(record, full) };
}

describe('the race clock', () => {
  it('reads as minutes and seconds', () => {
    expect(clock(0)).toBe('0:00');
    expect(clock(9.6)).toBe('0:09');
    expect(clock(83.2)).toBe('1:23');
    expect(clock(254)).toBe('4:14');
  });
});

describe('a race told as a story', () => {
  it('opens with who rode, on what, and how it ended', () => {
    const [head] = narrate(told({}));
    expect(head).toBe('slice · attacker · seed 42 · 6 riders · 1st of 6, won by 1.50 s');
    expect(narrate(told({}, 3))[0]).toMatch(/3rd of 6, 3\.00 s behind the winner$/);
    expect(narrate(told({}, 6, { status: 'dq', totalTime: null, gapToWinner: null }))[0]).toMatch(
      /disqualified$/,
    );
  });

  it('tells every time the lead was taken, by name', () => {
    const lines = narrate(
      told({
        takes: [
          { t: 12.4, s: 231, rider: 0 },
          { t: 61, s: 1502, rider: 2 },
        ],
      }),
    );
    expect(lines).toContain('  0:00  diesel leads from the start');
    expect(lines).toContain('  0:12  you take the lead at 231 m');
    expect(lines).toContain('  1:01  feather takes the lead at 1502 m');
  });

  it('keeps a see-saw short: the first and last few changes, and how many between', () => {
    const takes = Array.from({ length: 20 }, (_, i) => ({
      t: 5 + i * 3,
      s: 100 + i * 60,
      rider: i % 3,
    }));
    const lines = narrate(told({ takes }));
    expect(lines.filter((l) => l.includes('the lead at'))).toHaveLength(7);
    expect(lines).toContain('        … 13 more lead changes …');
  });

  it('says when a rider goes clear and when the field is back on it', () => {
    const samples = [
      sample(10, { leader: 0, clear: 0.4, gap: 0, place: 1 }),
      sample(12, { leader: 0, clear: 2.3, gap: 0, place: 1 }),
      sample(14, { leader: 0, clear: 4.1, gap: 0, place: 1 }),
      sample(16, { leader: 0, clear: 0.3, gap: 0, place: 1 }),
    ];
    const lines = narrate(told({ samples }));
    expect(lines).toContain('  0:12  you are clear: 2.3 s on the next rider');
    expect(lines).toContain('  0:16  the field is back on you (most you had: 4.1 s)');
    expect(lines.filter((l) => l.includes('clear:'))).toHaveLength(1);
  });

  it('says when the player loses the front and when they are back', () => {
    const samples = [
      sample(10, { gap: 0.5 }),
      sample(12, { gap: 3.2, place: 5 }),
      sample(14, { gap: 6.5, place: 6 }),
      sample(16, { gap: 1.1, place: 4 }),
    ];
    const lines = narrate(told({ samples }, 4));
    expect(lines).toContain('  0:12  you lose the front: 3.2 s behind diesel, 5th on the road');
    expect(lines).toContain('  0:16  you are back in it (furthest back: 6.5 s)');
  });

  it('sums the boosts in one line and gives the KOM, the ref and the bales a line each', () => {
    const lines = narrate(
      told({
        moments: [
          { t: 10, s: 190, kind: 'attack', rider: 0 },
          { t: 18, s: 330, kind: 'attack', rider: 0 },
          { t: 30, s: 600, kind: 'attack', rider: 2 },
          { t: 52, s: 1100, kind: 'kom', rider: 0 },
          { t: 60, s: 1300, kind: 'bust', rider: 0 },
          { t: 66, s: 1400, kind: 'crash', rider: 0 },
        ],
      }),
    );
    expect(lines).toContain('  boosts: you 2 (0:10 0:18) · the field 1');
    expect(lines).toContain('  0:52  KOM: you');
    expect(lines).toContain('  1:00  you are busted by the ref at 1300 m');
    expect(lines).toContain('  1:06  you hit the bales at 1400 m');
  });

  it('reads the race at the last kilometre and at the line', () => {
    const lines = narrate(told({}));
    expect(lines).toContain(
      '  0:45  1000 m to go: you lead; nobody else within 2 s (next: diesel +3.4, feather +3.6)',
    );
    expect(lines).toContain(
      '  line  you 80.0 · diesel +1.50 · feather +3.00 · metronome +4.50 · limpet +6.00 · rookie +7.50',
    );
  });

  it('closes with the quality numbers of that race', () => {
    const lines = narrate(told({ takes: [{ t: 12, s: 230, rider: 0 }] }));
    expect(lines[lines.length - 1]).toBe(
      '  score: 1 lead change · 1 contender at 1000 m · decided 1770 m out · bunch 82 % / solo 12 % / off 6 %',
    );
  });

  it('puts the moments in the order they happened', () => {
    const lines = narrate(
      told({
        takes: [{ t: 61, s: 1502, rider: 2 }],
        moments: [{ t: 52, s: 1100, kind: 'kom', rider: 0 }],
      }),
    );
    const at = (text: string): number => lines.findIndex((l) => l.includes(text));
    expect(at('1000 m to go')).toBeGreaterThan(0);
    expect(at('1000 m to go')).toBeLessThan(at('KOM'));
    expect(at('KOM')).toBeLessThan(at('feather takes'));
  });
});
