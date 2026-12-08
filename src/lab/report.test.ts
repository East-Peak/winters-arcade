import { describe, expect, it } from 'vitest';
import { analyse } from './analysis';
import { defaultOptions } from './cli';
import { renderReport, renderTable } from './report';
import { OPEN_AT_TWELVE, evaluateTargets, type TargetResult } from './targets';
import { fakeRecord } from './testRecords';

describe('renderTable', () => {
  it('aligns columns and draws a rule under the header', () => {
    const t = renderTable(
      ['name', 'n'],
      [
        ['a', '1'],
        ['longer', '22'],
      ],
      ['l', 'r'],
    );
    expect(t.split('\n')).toEqual(['name     n', '------  --', 'a        1', 'longer  22']);
  });
});

describe('renderReport', () => {
  const records = [fakeRecord(1), fakeRecord(3), fakeRecord(5)];
  const results = {
    personas: { competent: records, casual: records },
    scenarios: { bust: records, 'drop-4-summit': records, 'ablate-draft': records },
    baseline: records,
  };
  const analysis = analyse(results);
  const text = renderReport({
    options: { ...defaultOptions(), races: 3, seed: 7, set: ['GAME.chase.bonus=0.6'] },
    analysis,
    targets: evaluateTargets(analysis.summaries),
  });

  it('prints the overrides, seed and race count in the header', () => {
    expect(text).toContain('GAME.chase.bonus=0.6');
    expect(text).toMatch(/seed\s*7/);
    expect(text).toMatch(/races\s*3/);
  });

  it('prints every target with its result, then the persona and scenario tables', () => {
    expect(text).toContain('TARGETS');
    expect(text).toMatch(/SKIP\s+first\.finish/);
    expect(text).toMatch(/(PASS|MISS)\s+casual\.podium/);
    expect(text).toContain('PERSONAS');
    expect(text).toContain('SCENARIOS');
    expect(text).toContain('dropped 4 s at the summit');
    expect(text).toContain('one bust on the descent');
  });

  it('prints the drop table with the recovery rate, the thin-reference count and the old median reading', () => {
    expect(text).toContain('recovered to the rear of the original group');
    expect(text).toMatch(/thin ref/);
    expect(text).toMatch(/old median/);
  });

  it("prints each ablation's change in win and podium rate beside its time cost", () => {
    expect(text).toMatch(/Δ win/);
    expect(text).toMatch(/Δ podium/);
  });

  it('labels every column of the diagnostics table, the seconds held behind a wheel included', () => {
    const block = text.split('Diagnostics')[1]!.split('\n');
    const head = block[1]!.trim().split(/\s{2,}/);
    const row = block
      .find((l) => l.startsWith('competent'))!
      .trim()
      .split(/\s{2,}/);
    expect(head).toContain('held s');
    expect(row).toHaveLength(head.length);
  });

  it('counts a pass on a moved target apart, and prints its note under the table', () => {
    const targets = evaluateTargets(analysis.summaries).map((t) =>
      t.id === 'mech.cups'
        ? { ...t, status: 'PASS*' as const, note: 'passes on win rate only; time cost is -0.20 s' }
        : t,
    );
    const moved = renderReport({ options: defaultOptions(), analysis, targets });
    expect(moved).toMatch(/\d+ PASS, 1 PASS on a moved target, \d+ MISS/);
    expect(moved).toMatch(/PASS\*\s+mech\.cups/);
    expect(moved).toContain('mech.cups: passes on win rate only; time cost is -0.20 s');
    expect(text).not.toContain('moved target');
  });

  it('says "none" when nothing is overridden', () => {
    const plain = renderReport({
      options: defaultOptions(),
      analysis,
      targets: evaluateTargets(analysis.summaries),
    });
    expect(plain).toMatch(/overrides\s*none/);
  });
});

describe('renderReport: targets open at twelve riders', () => {
  const analysis = analyse({ personas: {}, scenarios: {}, baseline: [fakeRecord(1)] });
  const row = (id: string, status: TargetResult['status'], values: Record<string, number>) =>
    ({ id, question: 'q', label: id, target: 't', measured: 'm', status, values }) as TargetResult;
  const render = (targets: TargetResult[]) =>
    renderReport({ options: { ...defaultOptions(), check: true }, analysis, targets });
  const atPin = OPEN_AT_TWELVE.map((p) => row(p.id, 'MISS', p.floor));

  it('prints each open pin loudly, with the wanted target and the pinned number', () => {
    const text = render(atPin);
    for (const p of OPEN_AT_TWELVE) {
      expect(text).toContain(`OPEN ${p.id}`);
      expect(text).toContain(p.wanted);
      expect(text).toContain(p.pinned);
      expect(text).toContain(`follow-up: ${p.followUp}`);
    }
    expect(text).toContain('ACCEPTED EXCEPTION (2026-12-07, twelve riders)');
    expect(text).not.toContain('OWNER RULING NEEDED');
  });

  it('says to remove the pin when a pinned target is met again', () => {
    const text = render(OPEN_AT_TWELVE.map((p) => row(p.id, 'PASS', p.floor)));
    expect(text).toMatch(/remove the pin/i);
    expect(text).not.toContain('OPEN back.summit4');
  });
});
