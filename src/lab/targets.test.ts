import { describe, expect, it } from 'vitest';
import { summarizePersona, summarizeScenario, type PersonaSummary } from './metrics';
import {
  ENFORCED_TARGETS,
  TARGETS,
  evaluateTargets,
  OPEN_AT_TWELVE,
  failingEnforced,
  invalidEnforced,
  openPinProblems,
  openPinReport,
  unmeasuredEnforced,
  type Summaries,
} from './targets';
import { fakeRecord } from './testRecords';

const basePersona = summarizePersona([fakeRecord()]);
const persona = (over: Partial<PersonaSummary>): PersonaSummary => ({ ...basePersona, ...over });
const scen = (over: object) => ({ ...summarizeScenario([fakeRecord()], [fakeRecord()]), ...over });

/** A world where every target passes. */
function good(): Summaries {
  const shares = { diesel: 0.2, feather: 0.2, metronome: 0.2, limpet: 0.2, rookie: 0.2 };
  return {
    personas: {
      'first-timer': persona({
        finishRate: 1,
        within8Rate: 0.8,
        lastRate: 0.3,
        aiWinShare: shares,
      }),
      casual: persona({ podiumRate: 0.25, winRate: 0.1, aiWinShare: shares }),
      competent: persona({
        winRate: 0.5,
        marginMedian: 1,
        leadChangesMedian: 3,
        aiWinShare: shares,
      }),
      expert: persona({ winRate: 0.8 }),
      'sit-in': persona({ winRate: 0 }),
      masher: persona({ winRate: 0.02 }),
      'shoulder-cutter': persona({ winRate: 0 }),
      'line-crosser': persona({ winRate: 0 }),
      'cup-hunter': persona({ winRate: 0.01 }),
    },
    scenarios: {
      'drop-4-summit': scen({ drop: { recoveredRate: 0.6 } }),
      'drop-8-500': scen({ drop: { recoveredRate: 0.4 } }),
      'drop-2-kite': scen({ podiumRate: 0.4 }),
      'ablate-draft': scen({ costMean: 2 }),
      'ablate-push': scen({ costMean: 2 }),
      'ablate-boost': scen({ costMean: 2 }),
      'ablate-cups': scen({ costMean: 1 }),
      'ablate-cut': scen({ costMean: 1 }),
      bust: scen({ costMean: 3, podiumRate: 0.3 }),
      bale: scen({ costMean: 3, podiumRate: 0.3 }),
    },
    pooledField: shares,
  };
}

const byId = (s: Summaries) => Object.fromEntries(evaluateTargets(s).map((r) => [r.id, r]));

describe('the targets', () => {
  it('has unique ids and the enforced list names only real ones', () => {
    const ids = TARGETS.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ENFORCED_TARGETS) expect(ids).toContain(id);
  });

  it('enforces every target that holds, and names the three that wait for a mechanic', () => {
    // Accepted as needing mechanics (round 3 report): not enforced, still printed as MISS.
    const waiting = ['back.kite2top3', 'mech.cut', 'mistake.bust.podium'];
    const holding = TARGETS.filter((t) => !t.info && !waiting.includes(t.id)).map((t) => t.id);
    expect([...ENFORCED_TARGETS].sort()).toEqual([...holding].sort());
  });

  it('all pass in a world that meets the brief', () => {
    const results = evaluateTargets(good());
    expect(results.filter((r) => r.status === 'MISS')).toEqual([]);
    expect(failingEnforced(results)).toEqual([]);
  });

  it('judges the boundaries as written', () => {
    const w = good();
    w.personas['first-timer'] = persona({ finishRate: 0.979, within8Rate: 0.7, lastRate: 0.5 });
    const r = byId(w);
    expect(r['first.finish']!.status).toBe('MISS');
    expect(r['first.within8']!.status).toBe('PASS');
    expect(r['first.notLast']!.status).toBe('PASS');
  });

  it('range targets miss on both sides', () => {
    for (const [cost, ok] of [
      [0.49, false],
      [0.5, true],
      [4, true],
      [4.01, false],
    ] as const) {
      const w = good();
      w.scenarios['ablate-draft'] = scen({ costMean: cost });
      expect(byId(w)['mech.draft']!.status).toBe(ok ? 'PASS' : 'MISS');
    }
  });

  it('a podium is a share of the field: the casual band is 0.7 to 1.2 fair podium shares (3 of 12 riders)', () => {
    // At six riders the band was 35 to 60 %: 0.7 to 1.2 of the fair half. At twelve a fair podium is 25 %.
    const podium = (x: number) => {
      const w = good();
      w.personas.casual = persona({ podiumRate: x, winRate: 0.1 });
      return byId(w)['casual.podium']!;
    };
    expect(podium(0.25).status).toBe('PASS');
    expect(podium(0.18).status).toBe('PASS');
    expect(podium(0.29).status).toBe('PASS');
    expect(podium(0.16).status).toBe('MISS');
    expect(podium(0.31).status).toBe('MISS');
    expect(podium(0.25).target).toBe('17.5 % – 30.0 %');
  });

  it('the expert wins most races, and clearly more than the competent rider, but never every time', () => {
    // Six riders: 65 to 90 %. Twelve: the same bot wins 56 % against eleven rivals, so the floor is a
    // majority (50 %) and the edge over the competent rider (12 points measured) is held at 10.
    const expert = (x: number, competent: number) => {
      const w = good();
      w.personas.expert = persona({ winRate: x });
      w.personas.competent = persona({
        winRate: competent,
        marginMedian: 1,
        leadChangesMedian: 3,
        aiWinShare: w.pooledField as Record<string, number>,
      });
      return byId(w)['skill.expertWins']!;
    };
    expect(expert(0.56, 0.44).status).toBe('PASS');
    expect(expert(0.9, 0.5).status).toBe('PASS');
    expect(expert(0.49, 0.3).status).toBe('MISS');
    expect(expert(0.56, 0.5).status).toBe('MISS');
    expect(expert(0.92, 0.5).status).toBe('MISS');
    expect(expert(0.56, 0.44).target).toBe(
      '50.0 % – 90.0 %, and at least 10.0 points over the competent rider',
    );
  });

  it('does not pass the expert unmeasured against the competent rider: with no competent run it is not run', () => {
    const w = good();
    delete w.personas.competent;
    const r = byId(w);
    expect(r['skill.expertWins']!.status).toBe('SKIP');
    // And --check counts it as a failure to measure, not as a pass.
    expect(unmeasuredEnforced(evaluateTargets(w)).map((t) => t.id)).toContain('skill.expertWins');
  });

  it('the expert must win often but never every time', () => {
    const w = good();
    w.personas.expert = persona({ winRate: 1 });
    const r = byId(w);
    expect(r['skill.expertWins']!.status).toBe('MISS');
    expect(r['skill.expertNever100']!.status).toBe('MISS');
  });

  it('flags a rider who wins too little or too much of what the player leaves', () => {
    const w = good();
    w.pooledField = { diesel: 0.5, feather: 0.2, metronome: 0.2, limpet: 0.1, rookie: 0.0 };
    const r = byId(w);
    expect(r['field.min']!.status).toBe('MISS');
    expect(r['field.max']!.status).toBe('MISS');
    expect(r['field.min']!.measured).toContain('rookie');
    expect(r['field.max']!.measured).toContain('diesel');
  });

  it('skips what was not run, and prints cup-hunter as information only', () => {
    const w = good();
    delete w.scenarios['bust'];
    delete w.personas.masher;
    const r = byId(w);
    expect(r['mistake.bust.cost']!.status).toBe('SKIP');
    expect(r['degen.masher']!.status).toBe('SKIP');
    expect(r['degen.cuphunter']!.status).toBe('INFO');
    expect(failingEnforced(evaluateTargets(w))).toEqual([]);
  });

  it('names the enforced targets that never ran, and only those', () => {
    const w = good();
    delete w.scenarios['bust'];
    delete w.personas.masher;
    const ids = unmeasuredEnforced(evaluateTargets(w)).map((r) => r.id);
    expect(ids).toContain('mistake.bust.cost');
    expect(ids).toContain('degen.masher');
    expect(ids).not.toContain('degen.cuphunter');
    expect(unmeasuredEnforced(evaluateTargets(w), [])).toEqual([]);
    expect(unmeasuredEnforced(evaluateTargets(good()))).toEqual([]);
  });

  it('check fails only on enforced misses', () => {
    const w = good();
    w.personas.casual = persona({ podiumRate: 0.9, winRate: 0.1 });
    const results = evaluateTargets(w);
    expect(failingEnforced(results).map((r) => r.id)).toContain('casual.podium');
    expect(failingEnforced(results, [])).toEqual([]);
  });
});

describe('the sly line-crosser information row', () => {
  it('prints the paired time and podium gain of crossing unseen, never pass/fail', () => {
    const w = good();
    w.personas['sly-line-crosser'] = persona({ podiumRate: 0.34 });
    w.personas['legal-rider'] = persona({ podiumRate: 0.13 });
    w.scenarios['sly-gain'] = scen({ costMean: -0.45 });
    const row = byId(w)['degen.slygain']!;
    expect(row.status).toBe('INFO');
    expect(row.measured).toContain('+0.45 s');
    expect(row.measured).toContain('13.0 %');
    expect(row.measured).toContain('34.0 %');
  });

  it('is skipped when the control was not run', () => {
    expect(byId(good())['degen.slygain']!.status).toBe('SKIP');
  });
});

describe('mech.cups: cups matter by time or by denial', () => {
  const withCups = (cost: number, win: number) => {
    const w = good();
    w.personas.competent = persona({ ...w.personas.competent, winRate: 0.5 });
    w.scenarios['ablate-cups'] = scen({ costMean: cost, winRate: win });
    return byId(w)['mech.cups']!;
  };

  it('passes on time alone', () => {
    expect(withCups(0.5, 0.5).status).toBe('PASS');
  });
  it('passes on win rate alone, but says so: PASS* and a note with the time cost', () => {
    const r = withCups(-0.1, 0.4);
    expect(r.status).toBe('PASS*');
    expect(r.note).toBe('passes on win rate only; time cost is -0.10 s — target moved, see report');
  });
  it('a pass on time carries no asterisk, even when the win rate also moved', () => {
    const r = withCups(0.8, 0.4);
    expect(r.status).toBe('PASS');
    expect(r.note).toBeUndefined();
  });
  it('a moved-target pass never fails --check', () => {
    const w = good();
    w.scenarios['ablate-cups'] = scen({ costMean: -0.1, winRate: 0.4 });
    expect(failingEnforced(evaluateTargets(w))).toEqual([]);
  });
  it('misses when neither is enough, and prints both numbers', () => {
    const r = withCups(0.2, 0.45);
    expect(r.status).toBe('MISS');
    expect(r.measured).toContain('+0.20 s');
    expect(r.measured).toContain('-5.0 points');
  });
});

describe('open at twelve riders: ACCEPTED EXCEPTION', () => {
  const IDS = ['field.min', 'mech.cups'];
  const pin = (id: string) => OPEN_AT_TWELVE.find((p) => p.id === id)!;
  /** `x` is how far from the pin the reading sits: 0 = at the pin, negative = worse. */
  const world = (x: number): Summaries => {
    const w = good();
    // 1e-6 keeps x = 0 clear of floating-point fuzz at the floor itself.
    const at = (id: string, key: string) => pin(id).floor[key]! + x + 1e-6;
    w.pooledField = {
      diesel: 0.2,
      feather: 0.2,
      metronome: 0.2,
      limpet: 0.2,
      rookie: at('field.min', 'value'),
    };
    w.personas.competent = persona({ ...w.personas.competent, winRate: 0.5 });
    w.scenarios['ablate-cups'] = scen({
      costMean: at('mech.cups', 'mean'),
      winRate: 0.5 - at('mech.cups', 'winDrop'),
    });
    return w;
  };
  const results = (x: number) => evaluateTargets(world(x));

  it('pins exactly the two ids, and they stay enforced', () => {
    expect(OPEN_AT_TWELVE.map((p) => p.id).sort()).toEqual(IDS);
    for (const id of IDS) expect(ENFORCED_TARGETS).toContain(id);
  });

  it('(b) at the pin the two miss but do not fail the check', () => {
    const r = results(0);
    for (const id of IDS) expect(r.find((t) => t.id === id)!.status).toBe('MISS');
    expect(failingEnforced(r)).toEqual([]);
    expect(openPinProblems(r)).toEqual([]);
  });

  it('(b) a reading better than the pin, still short of the target, does not fail', () => {
    const r = results(0.01);
    expect(failingEnforced(r)).toEqual([]);
    expect(openPinProblems(r)).toEqual([]);
  });

  it('(c) worse than the pin fails, one id at a time', () => {
    const r = results(-0.001);
    expect(
      failingEnforced(r)
        .map((t) => t.id)
        .sort(),
    ).toEqual(IDS);
    const w = world(0);
    w.pooledField = { ...w.pooledField!, rookie: pin('field.min').floor.value! - 0.001 };
    expect(failingEnforced(evaluateTargets(w)).map((t) => t.id)).toEqual(['field.min']);
  });

  it('(c) a cups reading worse on either number fails', () => {
    for (const key of ['mean', 'winDrop']) {
      const w = world(0);
      const c = pin('mech.cups').floor;
      w.scenarios['ablate-cups'] = scen({
        costMean: c.mean! + 1e-6 - (key === 'mean' ? 0.001 : 0),
        winRate: 0.5 - (c.winDrop! + 1e-6 - (key === 'winDrop' ? 0.001 : 0)),
      });
      expect(failingEnforced(evaluateTargets(w)).map((t) => t.id)).toEqual(['mech.cups']);
    }
  });

  it('(d) a target that is met again fails the check and says to remove the pin', () => {
    const w = good();
    const problems = openPinProblems(evaluateTargets(w));
    expect(problems.map((p) => p.id).sort()).toEqual(IDS);
    for (const p of problems) {
      expect(p.kind).toBe('met');
      expect(p.text).toMatch(/remove the pin/i);
      expect(p.text).toContain(p.id);
    }
  });

  it('(d) one target met while the other stays open fails for that one only', () => {
    const w = world(0);
    w.pooledField = { diesel: 0.2, feather: 0.2, metronome: 0.2, limpet: 0.2, rookie: 0.2 };
    const problems = openPinProblems(evaluateTargets(w));
    expect(problems.map((p) => p.id)).toEqual(['field.min']);
  });

  it('back.summit4 is enforced for real: no pin, and under 50 % fails the check', () => {
    expect(ENFORCED_TARGETS).toContain('back.summit4');
    expect(OPEN_AT_TWELVE.map((p) => p.id)).not.toContain('back.summit4');
    const w = good();
    w.scenarios['drop-4-summit'] = scen({ drop: { recoveredRate: 0.49 } });
    expect(failingEnforced(evaluateTargets(w)).map((t) => t.id)).toContain('back.summit4');
  });

  it('(b) a cups mean cost above 4 s with the win rate still short is not "improved": it fails', () => {
    const w = world(0);
    w.scenarios['ablate-cups'] = scen({
      costMean: 4.5,
      winRate: 0.5 - pin('mech.cups').floor.winDrop! - 1e-6,
    });
    expect(failingEnforced(evaluateTargets(w)).map((t) => t.id)).toEqual(['mech.cups']);
  });

  it('(a) prints each as OPEN with the wanted target and the pinned number', () => {
    const lines = openPinReport(results(0));
    expect(lines).toHaveLength(2);
    for (const id of IDS) {
      const line = lines.find((l) => l.includes(id))!;
      expect(line).toContain('OPEN');
      expect(line).toContain('ACCEPTED EXCEPTION (2026-12-07, twelve riders)');
      expect(line).not.toContain('OWNER RULING NEEDED');
      expect(line).toContain(`follow-up: ${pin(id).followUp}`);
      expect(line).toContain(pin(id).wanted);
      expect(line).toContain(pin(id).pinned);
    }
  });

  it('names the follow-ups', () => {
    expect(pin('field.min').followUp).toBe('start-order fairness + field retune');
    expect(pin('mech.cups').followUp).toBe('cup value at twelve riders');
  });

  it('prints nothing for a pin that is not open (met or worse is a failure line, not an OPEN line)', () => {
    expect(openPinReport(evaluateTargets(good()))).toEqual([]);
  });

  it('an unmeasured pinned id is not open: it stays an unmeasured failure', () => {
    const w = world(0);
    delete w.scenarios['ablate-cups'];
    const r = evaluateTargets(w);
    expect(openPinProblems(r)).toEqual([]);
    expect(unmeasuredEnforced(r).map((t) => t.id)).toContain('mech.cups');
  });
});

describe('invalidEnforced: an enforced id with no usable result fails --check', () => {
  it('is empty when every enforced target has a finite result', () => {
    expect(invalidEnforced(evaluateTargets(good()))).toEqual([]);
  });

  it('names an enforced id that has no result at all', () => {
    const results = evaluateTargets(good()).filter((r) => r.id !== 'close.margin');
    expect(invalidEnforced(results).map((p) => p.id)).toEqual(['close.margin']);
    expect(invalidEnforced(results)[0]!.text).toMatch(/no result/i);
  });

  it('names an enforced result whose number is not finite', () => {
    const results = evaluateTargets(good()).map((r) =>
      r.id === 'close.margin' ? { ...r, values: { value: Number.NaN } } : r,
    );
    expect(invalidEnforced(results).map((p) => p.id)).toEqual(['close.margin']);
    const inf = evaluateTargets(good()).map((r) =>
      r.id === 'close.lead' ? { ...r, values: { median: Infinity } } : r,
    );
    expect(invalidEnforced(inf).map((p) => p.id)).toEqual(['close.lead']);
  });

  it('does not count a target that was not run (that is the unmeasured failure) or one not enforced', () => {
    const w = good();
    delete w.scenarios.bale;
    expect(invalidEnforced(evaluateTargets(w))).toEqual([]);
    const results = evaluateTargets(good()).map((r) =>
      r.id === 'mech.cut' ? { ...r, values: { mean: Number.NaN } } : r,
    );
    expect(invalidEnforced(results)).toEqual([]);
  });

  it('a reading that is optional and absent is left out of values, not stored as NaN', () => {
    const w = good();
    delete w.personas.competent;
    const cups = evaluateTargets(w).find((r) => r.id === 'mech.cups')!;
    expect(Object.values(cups.values).every(Number.isFinite)).toBe(true);
    const lc = evaluateTargets(w).find((r) => r.id === 'degen.linecrosser')!;
    expect(Object.values(lc.values).every(Number.isFinite)).toBe(true);
    delete w.personas['line-crosser'];
    w.personas['sly-line-crosser'] = persona({ winRate: 0 });
    const lc2 = evaluateTargets(w).find((r) => r.id === 'degen.linecrosser')!;
    expect(Object.values(lc2.values).every(Number.isFinite)).toBe(true);
  });
});
