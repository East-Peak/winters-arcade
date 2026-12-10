import { describe, expect, it, vi } from 'vitest';
import { GAME } from '../game/config';
import { createRace } from '../game/race';
import type { Race } from '../game/types';
import { loadTrack } from '../track/courses';
import { fakeRecord } from './testRecords';
import {
  parseStudyArgs,
  studyJobs,
  withLeaderRule,
  createLeaderObserver,
  runStudyRace,
  mergeStudy,
  renderStudy,
} from './leaderRuleStudy';
import { playRace } from './play';
vi.mock('./play', () => ({ playRace: vi.fn() }));

const job = { course: 'slice', wind: 'calm', mode: 2, persona: 'competent', seed: 1 } as const;
const raceAt = (time: number, gap: number): Race => {
  const r = createRace(loadTrack('slice'));
  return {
    ...r,
    time,
    riders: r.riders.map((r, i) => ({ ...r, s: i === 0 ? 100 + gap * 10 : 100 - i, v: 10 })),
  };
};
describe('leader rule study', () => {
  it('strictly parses one-based shards and merge mode', () => {
    expect(parseStudyArgs(['--shard', '2/4', '--seeds', '200', '--out', 'x.json'])).toEqual({
      kind: 'run',
      shard: 2,
      shards: 4,
      seeds: 200,
      out: 'x.json',
    });
    for (const args of [
      [],
      ['--shard', '0/4', '--out', 'x'],
      ['--seeds', 'NaN', '--out', 'x'],
      ['--out', 'x', '--wat'],
      ['--merge'],
      ['--merge', 'a', '--seeds', '2'],
    ])
      expect(() => parseStudyArgs(args)).toThrow();
  });
  it('partitions seeds, preserving every paired matrix cell exactly once', () => {
    const all = studyJobs(5, 1, 1);
    const split = [1, 2, 3].flatMap((i) => studyJobs(5, i, 3));
    expect(new Set(split.map((j) => JSON.stringify(j))).size).toBe(all.length);
    expect(split.map((j) => JSON.stringify(j)).sort()).toEqual(
      all.map((j) => JSON.stringify(j)).sort(),
    );
    expect(studyJobs(200, 1, 1)).toHaveLength(153600);
    expect(new Set(all.map((j) => j.course))).toEqual(
      new Set(['slice', 'winters', 'berkeley', 'pescadero']),
    );
  });
  it('adds a matched free + chase arm and a bounded local matrix', () => {
    const jobs = studyJobs(30, 1, 1, true);
    expect(jobs).toHaveLength(2160);
    expect(new Set(jobs.map((j) => j.course))).toEqual(new Set(['slice', 'winters']));
    expect(new Set(jobs.map((j) => j.mode))).toEqual(new Set([2, 1, 'free-chase']));
    vi.mocked(playRace).mockImplementation((o) =>
      fakeRecord(2, { seed: o.seed, course: o.course ?? 'slice', persona: o.persona }),
    );
    runStudyRace({ ...job, mode: 'free-chase' });
    expect(playRace).toHaveBeenLastCalledWith(expect.objectContaining({ leaderFree: true }));
    expect(renderStudy([])).toContain('Free + chase');
    expect(parseStudyArgs(['--mini', 'true', '--out', 'x'])).toMatchObject({ mini: true });
  });
  it('uses the existing override and restores it even on failure', () => {
    const saved = JSON.stringify(GAME);
    expect(() =>
      withLeaderRule(1, () => {
        expect(GAME.pickups.leaderTakes).toBe(1);
        throw Error('probe');
      }),
    ).toThrow('probe');
    expect(JSON.stringify(GAME)).toBe(saved);
    withLeaderRule(2, () => expect(JSON.stringify(GAME)).toBe(saved));
  });
  it('counts clear leader pickups and chase time before the first finish only', () => {
    const watch = createLeaderObserver();
    const before = raceAt(1, 2);
    const after = {
      ...raceAt(1 + GAME.dt, 2),
      events: [{ type: 'pickup', index: 0, rider: 0, occurrence: 'cup#0' }],
      allocation: { ...before.allocation, roles: ['chase'] },
    } as Race;
    watch.observe(before, after);
    const finish = {
      ...after,
      time: 1 + 2 * GAME.dt,
      riders: after.riders.map((r, i) => (i === 0 ? { ...r, finishTime: 1.02 } : r)),
    };
    watch.observe(after, finish);
    watch.observe(finish, { ...after, time: 20 });
    const r = watch.result();
    expect(r.clearLeaderPickups).toBe(1);
    expect(r.leaderClearSeconds).toBeCloseTo(0.02, 8);
    expect(r.chaseSeconds).toBeCloseTo(0.02, 8);
    expect(r.largestLeaderGap).toBeCloseTo(2.1);
    expect(r.moves[0]?.survived).toBe(true);
  });
  it('counts winner attacks during settlement and does not mutate a record', () => {
    const record = fakeRecord(2, { seed: 1 });
    const bytes = JSON.stringify(record);
    vi.mocked(playRace).mockImplementation((o) => {
      const before = raceAt(1, 0);
      o.onStep?.(before, { ...before, events: [{ type: 'attack', rider: 1 }] });
      return record;
    });
    const row = runStudyRace(job);
    expect(row.winner).toEqual({ kind: 'AI', id: 'diesel' });
    expect(row.winnerMatchesBurnt).toBe(1);
    expect(JSON.stringify(row.record)).toBe(bytes);
  });
  it('rejects duplicate, incomplete, and mismatched shard files', () => {
    vi.mocked(playRace).mockImplementation((o) =>
      fakeRecord(2, { seed: o.seed, course: o.course ?? 'slice', persona: o.persona }),
    );
    const rows = studyJobs(1, 1, 1).map((j) => ({ ...runStudyRace(j), ...j }));
    const file = { version: 1 as const, fingerprint: 'test', seeds: 1, shard: 1, shards: 1, rows };
    expect(mergeStudy([file])).toHaveLength(768);
    expect(() => mergeStudy([file, file])).toThrow();
    expect(() => mergeStudy([{ ...file, rows: rows.slice(1) }])).toThrow();
    expect(() => mergeStudy([file, { ...file, fingerprint: 'other' }])).toThrow();
    expect(() =>
      mergeStudy([
        {
          ...file,
          rows: rows.map((r, i) =>
            i
              ? r
              : {
                  ...r,
                  observation: { ...r.observation, chaseSeconds: null as unknown as number },
                },
          ),
        },
      ]),
    ).toThrow();
    expect(() =>
      mergeStudy([
        {
          ...file,
          rows: rows.map((r, i) => (i ? r : { ...r, record: { ...r.record, seed: 999 } })),
        },
      ]),
    ).toThrow();
    expect(() =>
      mergeStudy([{ ...file, rows: rows.map((r, i) => (i ? r : { ...r, winningMargin: 999 })) }]),
    ).toThrow();
    const table = renderStudy(rows);
    expect(table).toContain('Attacker win rate');
    expect(table).toContain('INFO');
    expect(table).toContain('MISS');
    expect(table).toContain('not calibrated');
  });
  it('tracks caught and reformed moves without editing race states', () => {
    const watch = createLeaderObserver();
    const states = [raceAt(0, 0), raceAt(1, 2), raceAt(2, 0), raceAt(3, 2)];
    const bytes = JSON.stringify(states);
    for (let i = 1; i < states.length; i++) watch.observe(states[i - 1]!, states[i]!);
    expect(watch.result().moves.map((m) => m.end)).toEqual(['caught', 'censored']);
    expect(watch.result().moves.map((m) => m.initialSize)).toEqual([1, 1]);
    expect(JSON.stringify(states)).toBe(bytes);
  });
  it('excludes censored moves from survival and reports them explicitly', () => {
    vi.mocked(playRace).mockImplementation((o) =>
      fakeRecord(2, { seed: o.seed, course: o.course ?? 'slice', persona: o.persona }),
    );
    const row = runStudyRace(job);
    row.observation.moves.push({
      formedAt: 1,
      initialSize: 1,
      riders: ['you'],
      endedAt: null,
      end: 'censored',
      survived: false,
      maxGap: 2,
    });
    expect(renderStudy([row])).toContain('not observed; 1 censored');
  });
});
