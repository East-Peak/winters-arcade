import { describe, expect, it } from 'vitest';
import { COURSE_LOGOS } from './courseAtlas.generated';
import { rosterFor } from '../track/courses/sponsors';
import {
  BOARD_TYPES,
  besideIn,
  boardLook,
  faceOf,
  logoDrawn,
  namesOn,
  nameCap,
  PX_PER_M,
  READABLE,
  showsBeside,
  tileAspect,
  tilesIn,
} from './sponsorLook';

const club = rosterFor('winters')!;
const plain = { presenter: club.presenter, sponsors: club.sponsors, partners: club.partners };

describe('which boards show a logo and which letter the name', () => {
  it('judges at 25 m with the chase camera on a 1444 x 840 window: about 36 px to the metre', () => {
    expect(PX_PER_M).toBeCloseTo(36.03, 1);
    expect(READABLE.px).toBe(14);
  });

  it('shows a logo wherever it is drawn at 14 px or more and covers 40% or more of its board', () => {
    for (const type of BOARD_TYPES)
      for (const name of namesOn(type, club)) {
        const drawn = logoDrawn(type, club, name);
        const look = boardLook(type, club, name);
        if (!drawn) expect(look, `${type} ${name}`).toBe('name');
        else
          expect(look, `${type} ${name}`).toBe(
            drawn.px >= 14 && drawn.coverage >= 0.4 ? 'logo' : 'name',
          );
      }
  });

  it('shows every logo the roster has on every kind of board the lap has, and letters only RacelineIQ', () => {
    for (const type of BOARD_TYPES)
      for (const name of namesOn(type, club))
        expect(boardLook(type, club, name), `${type} ${name}`).toBe(
          name === 'RacelineIQ' ? 'name' : 'logo',
        );
  });

  it('falls back to the lettered name when the bar is raised past what a board can draw', () => {
    const high = { px: 60, width: 0.4 };
    for (const type of BOARD_TYPES)
      for (const name of namesOn(type, club))
        expect(boardLook(type, club, name, high), `${type} ${name}`).toBe('name');
    // Or when the logo's shape leaves it too small a share of the board's width.
    const wide = { px: 14, width: 0.95 };
    expect(boardLook('barrier', club, 'One Wealth Advisors', wide)).toBe('name');
  });

  it('has neither for a roster with no club look', () => {
    for (const type of BOARD_TYPES) expect(boardLook(type, plain, 'AchievePTC')).toBeNull();
  });

  it('sizes each kind of board: the barrier panel, the half panel, the roadside and feed tiles, the arch tile', () => {
    expect(faceOf('barrier', 1).width / faceOf('barrier', 1).height).toBeCloseTo(8, 6);
    expect(faceOf('partnerBarrier', 1).width / faceOf('partnerBarrier', 1).height).toBeCloseTo(
      4,
      6,
    );
    expect(faceOf('roadside', 1)).toEqual({ width: 4.4, height: 1.1 });
    expect(faceOf('feed', 1)).toEqual({ width: 4.4, height: 1.1 });
    // 70% of the big word's board (1.5 m), as wide as the logo's shape needs.
    for (const name of club.sponsors) {
      const aspect = tileAspect(club, name);
      expect(faceOf('arch', aspect).height).toBeCloseTo(0.7 * 1.5, 6);
      expect(faceOf('arch', aspect).width).toBeGreaterThan(faceOf('arch', aspect).height * 1.5);
      expect(tilesIn(faceOf('arch', aspect), aspect).count).toBe(1);
    }
  });

  it('puts letters of a lettered name at a measured height, larger on two lines when the strip is thin', () => {
    const feed = faceOf('feed', 4);
    expect(nameCap(feed, 'Letrigo')).toBeGreaterThan(nameCap(feed, 'Hummingbird Fuels'));
  });

  it('draws a near-square logo once with the name lettered beside it, not repeated along a panel', () => {
    const shapeOf = (key: string): number => COURSE_LOGOS[key]![0];
    // Narrower than about 2 to 1: Achieve, Reserve, Cassette Fit. Wider ones are repeated as before.
    expect(shapeOf('achieve-training-coaching')).toBeLessThan(2);
    expect(shapeOf('one-wealth-advisors')).toBeGreaterThan(2);
    expect(showsBeside('barrier', shapeOf('achieve-training-coaching'))).toBe(true);
    expect(showsBeside('roadside', shapeOf('reserve'))).toBe(true);
    expect(showsBeside('partnerBarrier', shapeOf('cassette-fit-studio'))).toBe(true);
    expect(showsBeside('feed', shapeOf('reserve'))).toBe(true);
    expect(showsBeside('barrier', shapeOf('one-wealth-advisors'))).toBe(false);
    // An arch's tile and the van's are single already.
    expect(showsBeside('arch', shapeOf('achieve-training-coaching'))).toBe(false);
    expect(showsBeside('van', shapeOf('reserve'))).toBe(false);
  });

  it('puts the logo tile at the left, whole at the board height, and the name in the room to its right', () => {
    for (const type of ['barrier', 'roadside', 'feed'] as const) {
      const face = faceOf(type, 4);
      const { tile, name, frame } = besideIn(face, 1.6);
      expect(tile.height).toBeCloseTo(face.height - 2 * frame, 9);
      expect(tile.width / tile.height).toBeCloseTo(1.6, 9);
      expect(tile.x).toBeCloseTo(frame, 9);
      expect(name.x).toBeGreaterThan(tile.x + tile.width);
      expect(name.x + name.width).toBeCloseTo(face.width - frame, 9);
      expect(name.height).toBeCloseTo(tile.height, 9);
    }
  });

  it('counts the logo and its name as the whole board, and draws the logo at the full board height', () => {
    const repeated = logoDrawn('barrier', club, 'One Wealth Advisors')!;
    const beside = logoDrawn('barrier', club, 'AchievePTC')!;
    expect(beside.coverage).toBe(1);
    expect(beside.px).toBeGreaterThanOrEqual(READABLE.px);
    expect(beside.px).toBeGreaterThan(repeated.px);
  });
});

describe("a roster that is only a club's name", () => {
  const only = rosterFor('berkeley')!;

  it('carries no names on any kind of board, so nothing is lettered for a sponsor', () => {
    for (const type of BOARD_TYPES) expect(namesOn(type, only), type).toEqual([]);
  });

  it('has no logo and no look for the club name', () => {
    for (const type of BOARD_TYPES) {
      expect(logoDrawn(type, only, only.presenter)).toBeNull();
      expect(boardLook(type, only, only.presenter)).toBeNull();
    }
    expect(tileAspect(only, only.presenter)).toBeGreaterThan(0);
  });
});
