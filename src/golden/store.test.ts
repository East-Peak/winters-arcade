import { describe, expect, it } from 'vitest';
import { applyOverrides, realRoots } from '../lab/overrides';
import { courseDefinition, type CourseDefinition } from '../track';
import { configFingerprint, pinProblems, vitestVersion, type Manifest } from './store';

const manifest: Manifest = {
  course: 'slice',
  goldenVersion: 'v1',
  node: 'v26.4.0',
  vitest: '5.1.2',
  checkpointEvery: 60,
  configFingerprint: 'abc',
  fixtures: [],
};

describe('the config fingerprint', () => {
  it('does not depend on the order of keys', () => {
    const a = { GAME: { x: 1, y: 2 }, TUNING: {}, ROSTER: [], AI: {} };
    const b = { GAME: { y: 2, x: 1 }, TUNING: {}, ROSTER: [], AI: {} };
    expect(configFingerprint(a)).toBe(configFingerprint(b));
  });

  it('sees a number change in any of the four roots', () => {
    const base = () => ({ GAME: { x: 1 }, TUNING: { x: 1 }, ROSTER: [{ x: 1 }], AI: { x: 1 } });
    const plain = configFingerprint(base());
    for (const root of ['GAME', 'TUNING', 'AI'] as const) {
      const changed = base();
      changed[root].x = 1 + Number.EPSILON;
      expect(configFingerprint(changed), root).not.toBe(plain);
    }
    const roster = base();
    (roster.ROSTER[0] as { x: number }).x = 2;
    expect(configFingerprint(roster)).not.toBe(plain);
  });

  it('sees any change to the course: a mark moved, a piece added, a lap more', () => {
    const roots = realRoots();
    const plain = configFingerprint(roots, courseDefinition('slice'));
    expect(configFingerprint(roots, courseDefinition('slice'))).toBe(plain);
    const moved = (edit: (c: CourseDefinition) => CourseDefinition) =>
      configFingerprint(roots, edit(courseDefinition('slice')));
    const kom = courseDefinition('slice').pieces.findIndex((p) => p.kind === 'kom');
    expect(
      moved((c) => ({
        ...c,
        pieces: c.pieces.map((p, i) => (i === kom ? { ...p, at: 1101 } : p)),
      })),
    ).not.toBe(plain);
    expect(moved((c) => ({ ...c, laps: 2 }))).not.toBe(plain);
    expect(
      moved((c) => ({ ...c, pieces: [...c.pieces, { kind: 'cup', id: 'x', at: 1, d: 1 }] })),
    ).not.toBe(plain);
    expect(
      moved((c) => ({
        ...c,
        sectors: c.sectors.map((s, i) => (i === 0 ? { ...s, musicLift: 1 } : s)),
      })),
    ).not.toBe(plain);
  });

  it('is moved by a lab --set on the real config', () => {
    const before = configFingerprint(realRoots());
    const draft = realRoots().TUNING as { draft: { maxGap: number } };
    const saved = draft.draft.maxGap;
    try {
      applyOverrides(['TUNING.draft.maxGap=11'], realRoots());
      expect(configFingerprint(realRoots())).not.toBe(before);
    } finally {
      draft.draft.maxGap = saved;
    }
    expect(configFingerprint(realRoots())).toBe(before);
  });
});

describe('what a golden is pinned to', () => {
  const now = { node: 'v26.4.0', vitest: '5.1.2', configFingerprint: 'abc' };

  it('has no complaint when nothing moved', () => {
    expect(pinProblems(manifest, now)).toEqual([]);
  });

  it('names a different Node', () => {
    const [message, ...rest] = pinProblems(manifest, { ...now, node: 'v22.23.1' });
    expect(rest).toEqual([]);
    expect(message).toContain('Node');
    expect(message).toContain('v22.23.1');
    expect(message).toContain('v26.4.0');
  });

  it('names a different Vitest', () => {
    expect(pinProblems(manifest, { ...now, vitest: '5.2.0' }).join()).toContain('Vitest 5.2.0');
  });

  it('says the config moved, and that no number may have been overridden', () => {
    const text = pinProblems(manifest, { ...now, configFingerprint: 'xyz' }).join();
    expect(text).toContain('GAME, TUNING, AI, ROSTER or the course');
    expect(text).toContain('golden:repin');
    expect(text).toContain('golden:update only in the one commit');
  });

  it('reads the Vitest that is running', () => {
    expect(vitestVersion()).toMatch(/^\d+\.\d+\.\d+/);
  });
});
