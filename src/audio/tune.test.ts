import { describe, expect, it } from 'vitest';
import { expandLoop, HURRY_BPM, LOOP_STEPS, targetBpm } from './score';
import { expandLoopB } from './scoreB';
import { expandLoopC } from './scoreC';
import { parseTune, TUNES } from './tune';

const params = (q: string) => new URLSearchParams(q);

describe('parseTune', () => {
  it('plays tune a with no parameter, an empty one, or anything unknown', () => {
    expect(parseTune(params(''))).toBe('a');
    expect(parseTune(params('tune='))).toBe('a');
    expect(parseTune(params('tune=zzz'))).toBe('a');
    expect(parseTune(params('tune=d'))).toBe('a');
  });

  it('plays tune a when asked for it, and tune b when asked for it, in either case', () => {
    expect(parseTune(params('tune=a'))).toBe('a');
    expect(parseTune(params('tune=b'))).toBe('b');
    expect(parseTune(params('tune=B'))).toBe('b');
    expect(parseTune(params('tune=c'))).toBe('c');
    expect(parseTune(params('tune=C'))).toBe('c');
    expect(parseTune(params('picture=c&tune=b'))).toBe('b');
  });
});

describe('TUNES', () => {
  it('keeps tune a exactly as it was', () => {
    const a = TUNES.a;
    expect(a.expandLoop()).toEqual(expandLoop());
    expect(a.loopSteps).toBe(LOOP_STEPS);
    expect(a.hurryBpm).toBe(HURRY_BPM);
    for (const g of [-8, 0, 8]) expect(a.targetBpm(g)).toBe(targetBpm(g));
  });

  it('gives tune b its own loop, length and tempos', () => {
    const b = TUNES.b;
    expect(b.expandLoop()).toEqual(expandLoopB());
    expect(b.loopSteps).toBeGreaterThanOrEqual(LOOP_STEPS);
    expect(b.targetBpm(0)).toBe(124);
    expect(b.targetBpm(8)).toBeLessThan(b.targetBpm(0));
    expect(b.targetBpm(-8)).toBeGreaterThan(b.targetBpm(0));
    expect(b.hurryBpm).toBeGreaterThan(b.targetBpm(-8) + 20);
  });
});

describe('TUNES c', () => {
  it('gives tune c its own loop, a faster flat tempo and its own hurry pace', () => {
    const c = TUNES.c;
    expect(c.expandLoop()).toEqual(expandLoopC());
    expect(c.loopSteps).toBeGreaterThanOrEqual(LOOP_STEPS);
    expect(c.targetBpm(0)).toBe(150);
    expect(c.targetBpm(8)).toBeLessThan(c.targetBpm(0));
    expect(c.targetBpm(-8)).toBeGreaterThan(c.targetBpm(0));
    expect(c.hurryBpm).toBeGreaterThan(c.targetBpm(-8) + 20);
  });
});
