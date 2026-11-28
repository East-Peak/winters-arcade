import { describe, expect, it } from 'vitest';
import { draftReduction, strongestDraft } from './draft';
import { NO_SHELTER, shelterLane, shelterOf } from './shelter';
import { TUNING } from './tuning';

const { minGap, maxGap, maxLateral, maxReduction } = TUNING.draft;

describe('shelterOf: the shape a leader casts', () => {
  it('is the old straight box in calm air, whatever the speed', () => {
    for (const v of [0, 2, 9, 23, 40]) expect(shelterOf(v, 0, 0)).toEqual(NO_SHELTER);
  });
  it('shears downwind by crosswind over air speed', () => {
    expect(shelterOf(20, 0, 4).shear).toBeCloseTo(0.2, 12);
    expect(shelterOf(20, 0, -4).shear).toBeCloseTo(-0.2, 12);
  });
  it('shears more into a headwind speed-wise: the air along the road is road speed plus headwind', () => {
    expect(shelterOf(20, 5, 5).shear).toBeCloseTo(0.2, 12);
  });
  it('never shears more than 45 degrees, and never divides by nothing', () => {
    expect(shelterOf(20, 0, 100).shear).toBe(1);
    expect(shelterOf(20, 0, -100).shear).toBe(-1);
    expect(Number.isFinite(shelterOf(0, -10, 5).shear)).toBe(true);
    expect(shelterOf(5, -10, 2).shear).toBeCloseTo(2 / TUNING.wind.minAirSpeed, 12);
  });
  it('is longer into a headwind and shorter with a tailwind, within the caps', () => {
    expect(shelterOf(20, 5, 0).length).toBeCloseTo(1.25, 12);
    expect(shelterOf(20, -5, 0).length).toBeCloseTo(0.75, 12);
    expect(shelterOf(10, 40, 0).length).toBe(TUNING.wind.lengthMax);
    expect(shelterOf(20, -19, 0).length).toBe(TUNING.wind.lengthMin);
  });
});

describe('draftReduction in the wind', () => {
  it('is today exactly with no shelter given, or the calm one', () => {
    for (let gap = 0; gap < 12; gap += 0.37) {
      for (let lat = -1.2; lat < 1.2; lat += 0.11) {
        expect(draftReduction(gap, lat, TUNING.draft, NO_SHELTER)).toBe(draftReduction(gap, lat));
      }
    }
  });
  it('puts the best shelter downwind: the leader is up wind of a rider who is sheltered', () => {
    // Wind toward +d (shear > 0): the sheltered rider is to the right of the leader, so the
    // leader's lateral offset from the rider is negative.
    const s = { shear: 0.3, length: 1 };
    expect(draftReduction(5, -1.5, TUNING.draft, s)).toBeGreaterThan(0);
    expect(draftReduction(5, 1.5, TUNING.draft, s)).toBe(0);
  });
  it('no longer shelters a rider straight behind in a crosswind', () => {
    expect(draftReduction(5, 0, TUNING.draft, { shear: 0.3, length: 1 })).toBe(0);
  });
  it('gets narrower as it swings, to half the width at full shear', () => {
    const full = { shear: 1, length: 1 };
    const gap = 2;
    // Centered at -2; half the width is maxLateral / 2.
    expect(draftReduction(gap, -gap + maxLateral / 2 - 0.01, TUNING.draft, full)).toBeGreaterThan(
      0,
    );
    expect(draftReduction(gap, -gap + maxLateral / 2 + 0.01, TUNING.draft, full)).toBe(0);
  });
  it('keeps the depth of the shelter: the same reduction at the same gap on the swung line', () => {
    const s = { shear: 0.4, length: 1 };
    expect(draftReduction(minGap, -0.4 * minGap, TUNING.draft, s)).toBeCloseTo(maxReduction, 12);
  });
  it('scales the length of the box and keeps its depth', () => {
    const short = { shear: 0, length: 0.75 };
    expect(draftReduction(maxGap * 0.75 + 0.01, 0, TUNING.draft, short)).toBe(0);
    expect(draftReduction(minGap, 0, TUNING.draft, short)).toBeCloseTo(maxReduction, 12);
    const long = { shear: 0, length: 1.25 };
    expect(draftReduction(maxGap + 1, 0, TUNING.draft, long)).toBeGreaterThan(0);
    expect(draftReduction(maxGap * 1.25, 0, TUNING.draft, long)).toBeCloseTo(0, 12);
  });
});

describe('strongestDraft with each leader casting its own shelter', () => {
  it('uses the shelter of the leader it is behind', () => {
    const self = { s: 0, d: 2 };
    const others = [{ s: 5, d: 0.5 }];
    expect(strongestDraft(self, others).leaderIndex).toBeNull();
    const swung = strongestDraft(self, others, TUNING.draft, [{ shear: 0.3, length: 1 }]);
    expect(swung.leaderIndex).toBe(0);
    expect(swung.reduction).toBeGreaterThan(0);
    expect(maxLateral).toBeGreaterThan(0);
  });
});

describe("shelterLane: where a rider can really sit in a leader's shelter on the legal road", () => {
  const lane = [0.7, 3.3] as const;
  it('is the centre of the shelter when that is on the road', () => {
    const s = { shear: 0.2, length: 1 };
    expect(shelterLane(1.3, 5, s, lane[0], lane[1])).toBeCloseTo(2.3, 12);
  });
  it('aims inside the part of the shelter that overlaps the road when the centre is off it', () => {
    // 12 m/s, 4 m/s of crosswind, 4 m back, the leader at 2.2: the centre is 3.53, past the 3.3 edge,
    // but the shelter is 0.75 m either side of it, so 3.2 is sheltered and legal.
    const s = shelterOf(12, 0, 4);
    const aim = shelterLane(2.2, 4, s, lane[0], lane[1]) as number;
    expect(aim).toBeLessThanOrEqual(lane[1]);
    expect(aim).toBeGreaterThan(2.78);
    expect(draftReduction(4, 2.2 - aim, TUNING.draft, s)).toBeGreaterThan(0);
  });
  it('is null when the shelter and the road barely meet', () => {
    const s = shelterOf(12, 0, 8);
    expect(shelterLane(3.3, 6, s, lane[0], lane[1])).toBeNull();
  });
  it('never aims outside the road, and what it picks is always sheltered', () => {
    for (let d = 0.7; d <= 3.3; d += 0.2) {
      for (const cross of [-8, -4, 0, 4, 8]) {
        const s = shelterOf(14, 1, cross);
        const aim = shelterLane(d, 4, s, lane[0], lane[1]);
        if (aim === null) continue;
        expect(aim).toBeGreaterThanOrEqual(lane[0]);
        expect(aim).toBeLessThanOrEqual(lane[1]);
        expect(draftReduction(4, d - aim, TUNING.draft, s)).toBeGreaterThan(0);
      }
    }
  });
});
