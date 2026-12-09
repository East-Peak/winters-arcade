import { describe, expect, it } from 'vitest';
import type { SetPiece } from '../track/course';
import type { SectorConfig } from '../track/types';
import { MIN_SECTOR_GAME_M } from './mapping';
import {
  REFERENCE_SPEED_MS,
  flagsOf,
  makeCard,
  raceLengths,
  renderReport,
  sectorRows,
} from './report';
import type { RoadFile } from './types';

/** 21 points, 100 m apart: 5 % up for 1,000 m, then flat. */
const road: RoadFile = {
  length_m: 2000,
  step_m: 100,
  points: Array.from({ length: 21 }, (_, i) => ({
    lat: 37,
    lon: -122 + i * 0.001,
    m: i * 100,
    ele: Math.min(i, 10) * 5,
  })),
};
const sector = (over: Partial<SectorConfig>): SectorConfig => ({
  name: 's',
  gameStart: 0,
  gameEnd: 400,
  realStartM: 0,
  realEndM: 1000,
  turnScale: 0.5,
  maxCurvature: 1 / 35,
  gradeScale: 3.2,
  maxGrade: 0.16,
  musicLift: 0,
  ...over,
});
const sectors = [
  sector({ name: 'up', maxGrade: 0.12 }),
  sector({
    name: 'flat',
    gameStart: 400,
    gameEnd: 800,
    realStartM: 1000,
    realEndM: 2000,
    gradeScale: 1.5,
    maxGrade: 0.06,
  }),
];
const pieces: SetPiece[] = [
  { kind: 'cup', id: 'c', at: 100, d: 1 },
  { kind: 'kom', id: 'summit', at: 400, label: 'KOM' },
  { kind: 'finish', id: 'finish', at: 790 },
  { kind: 'bales', id: 'b', from: 500, to: 600, side: 1 },
];

describe('makeCard', () => {
  const card = makeCard(road, sectors, pieces);

  it('measures the lap in game and real metres and times it at the reference speed', () => {
    expect(card.lapGameM).toBe(800);
    expect(card.lapRealM).toBe(2000);
    expect(card.estLapSeconds).toBeCloseTo(800 / REFERENCE_SPEED_MS, 6);
  });

  it('counts the share of the lap that climbs (3 % over 300 m) and the climbing', () => {
    expect(card.climbingShare).toBeCloseTo(0.5, 6);
    expect(card.climbGainM).toBe(50);
  });

  it('finds the longest stretch with no decision, scenery not counting', () => {
    // anchors: 0, 100, 400, 790, 800: the gap from 400 to 790 is the longest, 390.
    expect(card.longestGapM).toBe(390);
    expect(card.longestGapBetween).toEqual(['KOM', 'Finish']);
  });

  it('reads the steepest game grade after the scale and the cap', () => {
    expect(card.steepestGameGrade).toBeCloseTo(0.12, 6);
  });
});

describe('sectorRows', () => {
  it('lists each sector with its real and game grade, and says when the cap flattened it', () => {
    const [up, flat] = sectorRows(road, sectors);
    expect(up).toMatchObject({ name: 'up', realMaxGrade: 0.05, capped: true });
    expect(up!.gameMaxGrade).toBeCloseTo(0.12, 6);
    expect(flat).toMatchObject({ name: 'flat', realMaxGrade: 0, capped: false });
  });

  it('carries the display name of each sector, falling back to its id', () => {
    const [up, flat] = sectorRows(road, sectors, { up: 'The Big Climb' });
    expect(up!.label).toBe('The Big Climb');
    expect(flat!.label).toBe('flat');
  });
});

describe('flagsOf', () => {
  const card = makeCard(road, sectors, pieces);

  it('names sectors and pieces by display name in flags and in the gap line', () => {
    const rows = sectorRows(road, sectors, { up: 'The Big Climb' });
    const flags = flagsOf(card, rows, pieces, undefined).join('\n');
    expect(flags).toMatch(/The Big Climb.*cap/);
    expect(flags).not.toMatch(/\bup\b/);
    const text = renderReport({ title: 'T', card, rows, flags: [] });
    expect(text).toMatch(/Longest gap lies between \| (Cup|Lap start|KOM|Finish)/);
    expect(text).not.toMatch(/cup c\b/);
  });

  it('flags a grade the cap flattened', () => {
    expect(flagsOf(card, sectorRows(road, sectors), pieces, undefined).join('\n')).toMatch(
      /up.*cap/,
    );
  });

  it('flags every sector sitting at the minimum length, and the ones of unequal road that come out the same', () => {
    const row = (name: string, realM: number, gameM: number) => ({
      name,
      realM,
      gameM,
      realMeanGrade: 0,
      realMaxGrade: 0,
      gameMaxGrade: 0,
      capped: false,
      label: name,
    });
    const rows = [
      row('baby-bear', 417, MIN_SECTOR_GAME_M),
      row('papa-bear', 1605, MIN_SECTOR_GAME_M),
      row('long', 4000, 500),
    ];
    const text = flagsOf(card, rows, pieces, undefined).join('\n');
    expect(text).toMatch(new RegExp(`baby-bear.*minimum \\(${MIN_SECTOR_GAME_M} m\\)`));
    expect(text).toMatch(new RegExp(`papa-bear.*minimum \\(${MIN_SECTOR_GAME_M} m\\)`));
    expect(text).not.toMatch(/long.*minimum/);
    expect(text).toMatch(
      /baby-bear \(417 real m\) and papa-bear \(1,605 real m\) come out the same length/,
    );
  });

  it('flags a KOM within 100 m of the finish', () => {
    const close: SetPiece[] = [
      ...pieces.slice(0, 1),
      { kind: 'kom', id: 'summit', at: 750, label: 'K' },
      ...pieces.slice(2),
    ];
    const flags = flagsOf(makeCard(road, sectors, close), [], close, undefined);
    expect(flags.join('\n')).toMatch(/KOM.*finish/);
  });

  it('says the finish is not at the lap line when it is not', () => {
    const short: SetPiece[] = [{ kind: 'finish', id: 'finish', at: 700 }];
    expect(flagsOf(card, [], short, undefined).join('\n')).toMatch(/lap line/);
    expect(flagsOf(card, [], pieces, undefined).join('\n')).not.toMatch(/lap line/);
  });

  it('flags a lap far from the baseline length and a long gap against the baseline gap', () => {
    const baseline = { ...card, lapGameM: 3000, longestGapM: 100 };
    const text = flagsOf(card, [], pieces, baseline).join('\n');
    expect(text).toMatch(/lap length/);
    expect(text).toMatch(/longest stretch/);
  });

  it('has nothing to say about a card that matches its baseline', () => {
    const clean: SetPiece[] = [
      { kind: 'cup', id: 'c', at: 400, d: 1 },
      { kind: 'finish', id: 'finish', at: 800 },
    ];
    const ok = makeCard(road, [sector({ gameEnd: 800, maxGrade: 0.5 })], clean);
    expect(flagsOf(ok, [], clean, ok)).toEqual([]);
  });
});

describe('renderReport', () => {
  it('lists the notes the rules made', () => {
    const card = makeCard(road, sectors, pieces);
    const md = renderReport({ title: 'T', card, rows: [], flags: [], notes: ['The KOM moved.'] });
    expect(md).toContain('## Notes\n\n- The KOM moved.');
  });

  it('sets the course beside the baseline', () => {
    const card = makeCard(road, sectors, pieces);
    const md = renderReport({
      title: 'Test',
      card,
      baselineName: 'Winters',
      baseline: { ...card, lapGameM: 6000 },
      rows: sectorRows(road, sectors),
      flags: ['one flag'],
    });
    expect(md).toContain('| Lap length, game metres | 800 | 6000 |');
    expect(md).toContain('- one flag');
    expect(md.endsWith('\n')).toBe(true);
  });
});

describe('raceLengths', () => {
  it('is the laps before the last, plus the way to the finish, at the reference speed', () => {
    const rows = raceLengths(5000, 3400);
    expect(rows.map((r) => r.times)).toEqual([1, 2, 3]);
    expect(rows.map((r) => r.gameM)).toEqual([3400, 8400, 13400]);
    expect(rows[0]!.seconds).toBeCloseTo(3400 / REFERENCE_SPEED_MS, 9);
    expect(rows[2]!.seconds).toBeCloseTo(13400 / REFERENCE_SPEED_MS, 9);
  });

  it('is whole laps when the finish is on the lap line', () => {
    expect(raceLengths(6000, 6000).map((r) => r.gameM)).toEqual([6000, 12000, 18000]);
  });
});

describe('the race lengths table', () => {
  const card = { ...makeCard(road, sectors, pieces), lapGameM: 5000 };
  const text = (finishClimb?: string) =>
    renderReport({
      title: 'T',
      card,
      rows: [],
      flags: [],
      races: { finishGameM: 3400, climbName: finishClimb },
    });

  it('names the climb, and gives game metres and time for 1, 2 and 3 times up it', () => {
    const t = text('Papa Bear');
    expect(t).toContain('## Race lengths');
    expect(t).toMatch(/N minus 1 laps plus the distance to the finish/i);
    expect(t).toContain('| 1 time up Papa Bear | 3400 | 2:16 |');
    expect(t).toContain('| 2 times up Papa Bear | 8400 | 5:36 |');
    expect(t).toContain('| 3 times up Papa Bear | 13400 | 8:56 |');
  });

  it('counts laps when the finish is not on a climb, and is left out with no finish given', () => {
    expect(text()).toContain('| 2 laps | 8400 | 5:36 |');
    expect(renderReport({ title: 'T', card, rows: [], flags: [] })).not.toContain('Race lengths');
  });
});

it('describes whole laps when a fractional finish is exactly on the lap line', () => {
  const text = renderReport({
    title: 'Early Birds',
    card: { ...makeCard(road, sectors, pieces), lapGameM: 971.9 },
    rows: [],
    flags: [],
    races: { finishGameM: 971.9 },
  });
  expect(text).toContain('The finish is on the lap line');
  expect(text).not.toContain('short of the lap line');
});
