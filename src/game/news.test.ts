import { SLICE_MARKS } from '../test/sliceMarks';
import { describe, expect, it } from 'vitest';
import { loadTrack, courseDefinition } from '../track';
import { createRace } from './race';
import type { Race, RaceEvent, Rider } from './types';
import {
  KOM_NEWS_RANGE,
  NEWS_RANGE,
  createSweepJudge,
  isNewsFromRider,
  isNewsKom,
  SWEEP,
} from './news';

const track = loadTrack('slice');
const SUMMIT = SLICE_MARKS.summit;

function withRiders(player: Partial<Rider>, other: Partial<Rider>): Race {
  const race = createRace(track);
  return {
    ...race,
    riders: race.riders.map((r, i) =>
      i === 0 ? { ...r, ...player } : i === 1 ? { ...r, ...other } : r,
    ),
  };
}

describe('news about another rider', () => {
  it('is told when they are on screen: a little behind to well up the road', () => {
    const race = withRiders({ s: 500 }, { s: 500 + NEWS_RANGE.ahead });
    expect(isNewsFromRider(race, 1)).toBe(true);
    expect(isNewsFromRider(withRiders({ s: 500 }, { s: 500 - NEWS_RANGE.behind }), 1)).toBe(true);
  });

  it('is not told for a rider far up the road, or far behind', () => {
    expect(isNewsFromRider(withRiders({ s: 500 }, { s: 500 + NEWS_RANGE.ahead + 1 }), 1)).toBe(
      false,
    );
    expect(isNewsFromRider(withRiders({ s: 500 }, { s: 500 - NEWS_RANGE.behind - 1 }), 1)).toBe(
      false,
    );
  });

  it('is never about the player themselves (their own events speak for themselves)', () => {
    expect(isNewsFromRider(withRiders({ s: 500 }, { s: 520 }), 0)).toBe(false);
  });

  it('is false for a rider who does not exist', () => {
    expect(isNewsFromRider(createRace(track), 99)).toBe(false);
  });

  it('keeps the window within what the camera shows: a long way ahead, only a little behind', () => {
    expect(NEWS_RANGE.ahead).toBeGreaterThan(NEWS_RANGE.behind);
    expect(NEWS_RANGE.behind).toBeGreaterThanOrEqual(10);
  });
});

describe('the KOM going to someone else', () => {
  const kom = (rider: number): RaceEvent => ({
    type: 'kom',
    rider,
    boost: true,
    occurrence: 'summit#0',
  });

  it('is race news only when the player is close to the summit', () => {
    const near = withRiders({ s: SUMMIT - KOM_NEWS_RANGE + 1 }, { s: SUMMIT + 1 });
    const far = withRiders({ s: SUMMIT - KOM_NEWS_RANGE - 20 }, { s: SUMMIT + 1 });
    expect(isNewsKom(near, kom(1), courseDefinition('slice'))).toBe(true);
    expect(isNewsKom(far, kom(1), courseDefinition('slice'))).toBe(false);
  });

  it('counts the player coming over just after the summit as close, too', () => {
    expect(
      isNewsKom(
        withRiders({ s: SUMMIT + 100 }, { s: SUMMIT + 1 }),
        kom(1),
        courseDefinition('slice'),
      ),
    ).toBe(true);
  });
});

describe('the clean line', () => {
  const ride = (judge: ReturnType<typeof createSweepJudge>, from: number, to: number, step = 5) => {
    let result: boolean | null = null;
    for (let s = from; s <= to; s += step) {
      const r = judge.step(SUMMIT + s, { overLine: false, offRoad: false });
      if (r !== null) result = r;
    }
    return result;
  };

  it('is earned by riding the whole sweep on the tarmac, the legal side of the line', () => {
    expect(ride(createSweepJudge(SUMMIT), SWEEP.from - 20, SWEEP.to + 10)).toBe(true);
  });

  it('judges once, as the sweep ends', () => {
    const judge = createSweepJudge(SUMMIT);
    ride(judge, SWEEP.from - 20, SWEEP.to + 10);
    expect(judge.step(SUMMIT + SWEEP.to + 20, { overLine: false, offRoad: false })).toBeNull();
  });

  it('is lost by crossing the line in the sweep', () => {
    const judge = createSweepJudge(SUMMIT);
    judge.step(SUMMIT + SWEEP.from + 10, { overLine: true, offRoad: false });
    expect(ride(judge, SWEEP.from + 11, SWEEP.to + 10)).toBe(false);
  });

  it('is lost by leaving the road: you cannot praise a line nobody rode', () => {
    const judge = createSweepJudge(SUMMIT);
    judge.step(SUMMIT + SWEEP.from + 10, { overLine: false, offRoad: true });
    expect(ride(judge, SWEEP.from + 11, SWEEP.to + 10)).toBe(false);
  });

  it('is never praised for a section that was not ridden (jumped over, or ridden only in part)', () => {
    const jumped = createSweepJudge(SUMMIT);
    jumped.step(SUMMIT + SWEEP.from - 50, { overLine: false, offRoad: false });
    expect(jumped.step(SUMMIT + SWEEP.to + 50, { overLine: false, offRoad: false })).toBe(false);
  });

  it('is never praised to a rider who starts past the section (or in its last metres)', () => {
    const past = createSweepJudge(SUMMIT);
    expect(past.step(SUMMIT + SWEEP.to + 50, { overLine: false, offRoad: false })).toBe(false);
    const late = createSweepJudge(SUMMIT);
    late.step(SUMMIT + SWEEP.to - 5, { overLine: false, offRoad: false });
    expect(late.step(SUMMIT + SWEEP.to + 5, { overLine: false, offRoad: false })).toBe(false);
  });

  it('is not spoiled by a close call or bust elsewhere (the feed-zone lesson)', () => {
    const judge = createSweepJudge(SUMMIT);
    judge.spoil(SUMMIT - 900);
    judge.spoil(SUMMIT + SWEEP.to + 30);
    expect(ride(judge, SWEEP.from - 20, SWEEP.to + 10)).toBe(true);
  });

  it('is spoiled by a close call or bust in the sweep itself', () => {
    const judge = createSweepJudge(SUMMIT);
    judge.spoil(SUMMIT + SWEEP.from + 40);
    expect(ride(judge, SWEEP.from - 20, SWEEP.to + 10)).toBe(false);
  });

  it('does not wait for the very edge: a step over the end counts as having ridden it', () => {
    expect(ride(createSweepJudge(SUMMIT), SWEEP.from - 20, SWEEP.to + 10, 9.7)).toBe(true);
  });
});
