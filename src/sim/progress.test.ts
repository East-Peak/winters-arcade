import { describe, expect, it } from 'vitest';
import { newCenterline, stepCenterline } from './centerline';
import { bust, newPenalty, speedCapFactor, tickPenalty } from './penalty';
import { centerlineProgress, newCutState, stepProgress, type CutState } from './progress';
import { TUNING } from './tuning';

describe('centerlineProgress', () => {
  it('is speed x dt on a straight', () => {
    expect(centerlineProgress(10, 2, 0, 3)).toBe(20);
  });
  it('is speed x dt on the centerline of any bend', () => {
    expect(centerlineProgress(10, 2, 0.05, 0)).toBe(20);
  });
  it('gains on the inside of a bend, loses on the outside', () => {
    expect(centerlineProgress(10, 1, -1 / 90, -3.5)).toBeGreaterThan(10);
    expect(centerlineProgress(10, 1, -1 / 90, 1)).toBeLessThan(10);
  });
  it('clamps the denominator to [0.8, 1.25] (max 25% gain)', () => {
    expect(centerlineProgress(10, 1, -0.5, -3.5)).toBeCloseTo(12.5, 12);
    expect(centerlineProgress(10, 1, -0.5, 3.5)).toBeCloseTo(8, 12);
  });
  it('the boundary of the clamp is exact', () => {
    expect(centerlineProgress(10, 1, 0.2 / 3.5, 3.5)).toBeCloseTo(12.5, 9);
  });
});

const LINE = TUNING.centerline.overLineD;
const SPEED = 30;
const DT = 1 / 60;
const KAPPAS = [-1 / 90, -1 / 70, -1 / 30, -0.057, -0.1];
const DURATIONS = [0.5, 1, 2, 3, 5, 7, 10, 20, 30, 60];

describe('stepProgress', () => {
  it('legal riding equals centerlineProgress and spends no budget', () => {
    const r = stepProgress(newCutState(), { speed: 30, dt: 0.1, curvature: -0.01, d: 1 });
    expect(r.ds).toBe(centerlineProgress(30, 0.1, -0.01, 1));
    expect(r.cut.saved).toBe(0);
    expect(r.cut.legalTime).toBeCloseTo(0.1, 12);
  });
  it('over the line on a left bend gains more than the legal line and spends budget', () => {
    const legal = centerlineProgress(30, 0.1, -1 / 70, LINE);
    const r = stepProgress(newCutState(), { speed: 30, dt: 0.1, curvature: -1 / 70, d: -3.5 });
    expect(r.ds).toBeGreaterThan(legal);
    expect(r.cut.saved).toBeGreaterThan(0);
    expect(r.cut.legalTime).toBe(0);
  });
  it('over the line on a right bend (or straight) never beats the legal line', () => {
    for (const k of [0, 0.02]) {
      const r = stepProgress(newCutState(), { speed: 30, dt: 0.1, curvature: k, d: -3.5 });
      expect(r.ds).toBe(centerlineProgress(30, 0.1, k, LINE));
      expect(r.cut.saved).toBe(0);
    }
  });
  it('once the budget is spent ds falls back to the legal line; saved never exceeds the cap', () => {
    const spent: CutState = { saved: TUNING.progress.maxCutSaving, legalTime: 0 };
    const r = stepProgress(spent, { speed: 30, dt: 0.1, curvature: -1 / 70, d: -3.5 });
    expect(r.ds).toBe(centerlineProgress(30, 0.1, -1 / 70, LINE));
    expect(r.cut.saved).toBe(TUNING.progress.maxCutSaving);
    const near: CutState = { saved: TUNING.progress.maxCutSaving - 0.01, legalTime: 0 };
    const c = stepProgress(near, { speed: 30, dt: 1, curvature: -0.1, d: -3.5 });
    expect(c.cut.saved).toBeCloseTo(TUNING.progress.maxCutSaving, 12);
    expect(c.ds).toBeLessThan(centerlineProgress(30, 1, -0.1 * 3, -3.5));
  });
  it('re-arms the budget after cutRearmTime of legal riding', () => {
    let cut: CutState = { saved: 1, legalTime: 0 };
    for (let i = 0; i < 179; i++)
      cut = stepProgress(cut, { speed: 30, dt: DT, curvature: 0, d: 1 }).cut;
    expect(cut.saved).toBe(1);
    cut = stepProgress(cut, { speed: 30, dt: DT, curvature: 0, d: 1 }).cut;
    cut = stepProgress(cut, { speed: 30, dt: DT, curvature: 0, d: 1 }).cut;
    expect(cut.saved).toBe(0);
  });
  it('speed <= 0 or non-finite dt: ds 0, state unchanged', () => {
    const cut: CutState = Object.freeze({ saved: 0.5, legalTime: 1 });
    for (const input of [
      { speed: 0, dt: 0.1, curvature: -0.01, d: -3 },
      { speed: -5, dt: 0.1, curvature: -0.01, d: -3 },
      { speed: 30, dt: NaN, curvature: -0.01, d: -3 },
      { speed: 30, dt: Infinity, curvature: -0.01, d: -3 },
    ]) {
      expect(stepProgress(cut, input)).toEqual({ ds: 0, cut });
    }
  });
});

describe('corner-cut cap is a rule (property tests)', () => {
  /** Distance covered riding `seconds` at d = -3.5 with the moto far away. */
  function cutDistance(kappa: number, seconds: number): number {
    let cut = newCutState();
    let s = 0;
    for (let i = 0; i < Math.round(seconds / DT); i++) {
      const r = stepProgress(cut, { speed: SPEED, dt: DT, curvature: kappa, d: -3.5 });
      s += r.ds;
      cut = r.cut;
    }
    return s;
  }
  /** Time the legal line (d = overLineD) needs to cover `distance`. */
  const legalTime = (kappa: number, distance: number): number =>
    distance / centerlineProgress(SPEED, 1, kappa, LINE);

  it('(a) the saving never exceeds maxCutSaving (< the spec 2 s)', () => {
    expect(TUNING.progress.maxCutSaving).toBeLessThan(2);
    for (const k of KAPPAS) {
      for (const secs of DURATIONS) {
        const saving = legalTime(k, cutDistance(k, secs)) - secs;
        expect(saving).toBeLessThanOrEqual(TUNING.progress.maxCutSaving + 1e-6);
        expect(saving).toBeGreaterThanOrEqual(-1e-9);
      }
    }
  });

  it('the cut is tempting: kappa -1/70 for 7 s saves at least 0.6 s', () => {
    const saving = legalTime(-1 / 70, cutDistance(-1 / 70, 7)) - 7;
    expect(saving).toBeGreaterThanOrEqual(0.6);
  });

  it('(b) a busted cutter (moto in range) is strictly slower than the clean rider', () => {
    let checked = 0;
    for (const k of KAPPAS) {
      for (const secs of DURATIONS) {
        let cut = newCutState();
        let cl = newCenterline();
        let p = newPenalty();
        let s = 0;
        for (let i = 0; i < Math.round(secs / DT); i++) {
          const ev = stepCenterline(cl, { d: -3.5, motoDistance: 10, dt: DT });
          cl = ev.state;
          if (ev.event === 'offense') p = bust(p);
          const r = stepProgress(cut, {
            speed: SPEED * speedCapFactor(p),
            dt: DT,
            curvature: k,
            d: -3.5,
          });
          s += r.ds;
          cut = r.cut;
          p = tickPenalty(p, DT);
        }
        if (p.busts === 0) continue; // never caught: just a legal-length cut, covered by (a)
        checked++;
        const cutterTotal = secs + p.penaltySeconds;
        expect(cutterTotal).toBeGreaterThan(legalTime(k, s));
      }
    }
    expect(checked).toBeGreaterThan(0);
  });
});
