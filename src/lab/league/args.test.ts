import { describe, expect, it } from 'vitest';
import { parseLeagueArgs } from './args';

describe('the league’s command line', () => {
  it('measures by default: every style on every course, 100 races, seed 1, four threads', () => {
    const o = parseLeagueArgs(['measure']);
    expect(o).toMatchObject({ command: 'measure', workers: 4, out: 'league-out' });
    if (o.command !== 'measure') throw new Error('not measure');
    expect(o.measure).toMatchObject({ races: 100, seed: 1, set: [] });
    expect(o.measure.courses).toEqual(['slice', 'winters']);
    expect(o.measure.styles).toEqual([
      'honest',
      'shelter-crosser',
      'wheel-sucker',
      'attacker',
      'occasional-crosser',
    ]);
    expect(o.measure.field).toBeUndefined();
    expect(o.measure.laps).toBeUndefined();
  });

  it('takes the courses, styles, tuning, field size and lap count', () => {
    const o = parseLeagueArgs(
      'measure --races 40 --seed 9 --course slice --style honest,attacker,expert --field 12 --laps 2 --set GAME.chase.bonus=0.9 --set TUNING.effort.attackPower=1.5 --workers 2 --out /tmp/x'.split(
        ' ',
      ),
    );
    if (o.command !== 'measure') throw new Error('not measure');
    expect(o.workers).toBe(2);
    expect(o.out).toBe('/tmp/x');
    expect(o.measure).toEqual({
      races: 40,
      seed: 9,
      courses: ['slice'],
      styles: ['honest', 'attacker', 'expert'],
      field: 12,
      laps: 2,
      set: ['GAME.chase.bonus=0.9', 'TUNING.effort.attackPower=1.5'],
    });
  });

  it('searches the slice attacker by default, with a holdout and the frozen balance check', () => {
    const o = parseLeagueArgs(['search']);
    if (o.command !== 'search') throw new Error('not search');
    expect(o.night).toEqual({
      problem: 'slice-attacker',
      seed: 1,
      candidates: 96,
      rungs: [16, 48, 144],
      keep: 1 / 3,
      finalists: 3,
      holdoutRaces: 304,
      balanceRaces: 500,
    });
  });

  it('takes the size of the search, and the field and laps it is ridden with', () => {
    const o = parseLeagueArgs(
      'search --problem slice-attacker --seed 4 --candidates 300 --rungs 8,24 --keep 0.25 --finalists 5 --holdout-races 400 --no-balance --field 12 --laps 3'.split(
        ' ',
      ),
    );
    if (o.command !== 'search') throw new Error('not search');
    expect(o.night).toMatchObject({
      seed: 4,
      candidates: 300,
      rungs: [8, 24],
      keep: 0.25,
      finalists: 5,
      holdoutRaces: 400,
      balanceRaces: 0,
      field: 12,
      laps: 3,
    });
  });

  it('can search a chosen few of the knobs', () => {
    const o = parseLeagueArgs(['search', '--knobs', 'TUNING.effort.fatigueFloor,LAB.reserve']);
    if (o.command !== 'search') throw new Error('not search');
    expect(o.night.knobs?.map((k) => k.path)).toEqual([
      'TUNING.effort.fatigueFloor',
      'LAB.reserve',
    ]);
    expect(() => parseLeagueArgs(['search', '--knobs', 'GAME.nope'])).toThrow(
      /unknown knob "GAME.nope"/,
    );
  });

  it('can search under a fixed tuning: every race of the search rides with it', () => {
    const o = parseLeagueArgs([
      'search',
      '--set',
      'LAB.slice.tactics=1',
      '--set',
      'GAME.chase.bonus=1',
    ]);
    if (o.command !== 'search') throw new Error('not search');
    expect(o.night.fixed).toEqual(['LAB.slice.tactics=1', 'GAME.chase.bonus=1']);
  });

  it('can measure the rows of a problem: its whole attacker family, under any tuning', () => {
    const o = parseLeagueArgs([
      'measure',
      '--problem',
      'slice-attacker',
      '--set',
      'GAME.chase.bonus=1',
    ]);
    if (o.command !== 'measure') throw new Error('not measure');
    expect(o.measure.cells?.some((c) => c.as === 'attacker:waits-40')).toBe(true);
    expect(o.measure.set).toEqual(['GAME.chase.bonus=1']);
  });

  it('rides a problem’s own field, laps and knobs unless the command line says otherwise', () => {
    const o = parseLeagueArgs(['search', '--problem', 'winters-pack12']);
    if (o.command !== 'search') throw new Error('not search');
    expect(o.night).toMatchObject({ problem: 'winters-pack12', field: 12, laps: 1 });
    expect(o.night.knobs?.map((k) => k.path)).toEqual([
      'GAME.chase.bonus',
      'GAME.chase.from',
      'GAME.chase.full',
      'GAME.hesitate.share',
      'GAME.block.floor',
      'GAME.aiAttackShare',
    ]);
    const own = parseLeagueArgs(
      'search --problem winters-pack12 --field 8 --laps 2 --knobs GAME.chase.bonus'.split(' '),
    );
    if (own.command !== 'search') throw new Error('not search');
    expect(own.night).toMatchObject({ field: 8, laps: 2 });
    expect(own.night.knobs?.map((k) => k.path)).toEqual(['GAME.chase.bonus']);
    const m = parseLeagueArgs(['measure', '--problem', 'winters-pack12']);
    if (m.command !== 'measure') throw new Error('not measure');
    expect(m.measure).toMatchObject({ field: 12, laps: 1 });
    expect(m.measure.cells?.map((c) => c.style)).toContain('shelter-crosser');
  });

  it('takes one slice of a search: --shard i/n', () => {
    const o = parseLeagueArgs(['search', '--shard', '2/4']);
    if (o.command !== 'search') throw new Error('not search');
    expect(o.night.shard).toEqual({ index: 2, of: 4 });
    const whole = parseLeagueArgs(['search']);
    if (whole.command !== 'search') throw new Error('not search');
    expect(whole.night.shard).toBeUndefined();
    for (const bad of ['0/4', '5/4', '2', '2/0', 'a/b', '1.5/4']) {
      expect(() => parseLeagueArgs(['search', '--shard', bad]), bad).toThrow(/--shard needs/);
    }
    expect(() => parseLeagueArgs(['measure', '--shard', '1/2'])).toThrow(/only for search/);
  });

  it('never rides on more than four threads, the limit on the shared second Mac', () => {
    expect(() => parseLeagueArgs(['measure', '--workers', '8'])).toThrow(/at most 4/);
  });

  it('stops on anything it does not know', () => {
    expect(() => parseLeagueArgs([])).toThrow(/measure or search/);
    expect(() => parseLeagueArgs(['tune'])).toThrow(/measure or search/);
    expect(() => parseLeagueArgs(['measure', '--bogus'])).toThrow(/unknown option --bogus/);
    expect(() => parseLeagueArgs(['measure', '--course', 'moon'])).toThrow(/unknown course "moon"/);
    expect(() => parseLeagueArgs(['measure', '--style', 'sprinter'])).toThrow(/unknown style/);
    expect(() => parseLeagueArgs(['search', '--problem', 'nope'])).toThrow(/unknown problem/);
    expect(() => parseLeagueArgs(['measure', '--races', '0'])).toThrow(/positive/);
    expect(() => parseLeagueArgs(['search', '--rungs', '48,16'])).toThrow(/rising/);
    expect(() => parseLeagueArgs(['search', '--keep', '1.5'])).toThrow(/between 0 and 1/);
    expect(() => parseLeagueArgs(['measure', '--field', '1'])).toThrow(/at least 2/);
    expect(() => parseLeagueArgs(['measure', '--set', 'GAME.chase.bonus'])).toThrow(/path=value/);
    expect(() => parseLeagueArgs(['measure', '--holdout-races', '5'])).toThrow(/only for search/);
  });
});
