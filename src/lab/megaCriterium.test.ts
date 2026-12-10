import type { Race } from '../game/types';
import { AI } from '../game/ai';
import { pieces } from '../track/course';
import { loadTrack } from '../track';
import { createRaceReactions } from '../app/raceEffects';
import { expect, it } from 'vitest';
import { megaRace } from '../lab/megaPack';
import { createRace, stepRace } from '../game/race';
import { GAME } from '../game/config';
import { holdLaneSteer } from '../game/dynamics';
import { sampleAt } from '../track/query';
import { rideLane } from '../game/brain/ride';
import { viewOf } from '../game/brain/view';

it('opens the entire grid only for the experimental criterium', () => {
  for (const size of [30, 40] as const) {
    const { race, track } = megaRace(size);
    expect(new Set(race.riders.map((r) => r.d)).size).toBe(8);
    expect(Math.min(...race.riders.map((r) => r.d))).toBeLessThan(-2.5);
    expect(Math.max(...race.riders.map((r) => r.d))).toBeGreaterThan(2.5);
    const road = { ...track, course: { ...track.course, kind: 'road' as const } };
    expect(
      createRace(
        road,
        race.riders.map((r) => r.profile),
      ).riders.every((r) => r.d > 0),
    ).toBe(true);
  }
});
it('never warns, busts, or patrols the experimental closed road', () => {
  const { track, race: initial } = megaRace(40);
  let race: Race = {
    ...initial,
    riders: initial.riders.map((r, i) => ({ ...r, s: 400 + i * 5, d: -2 })),
  };
  for (let i = 0; i < 600; i++) {
    const player = race.riders[0]!;
    race = stepRace(
      race,
      { steer: holdLaneSteer(player.v, sampleAt(track, player.s).curvature), action: false },
      track,
    );
    expect(race.events.some((e) => ['closeCall', 'bust', 'disqualified'].includes(e.type))).toBe(
      false,
    );
    expect(race.riders[0]!.centerline).toEqual(initial.riders[0]!.centerline);
    expect(race.moto.watching).toBe(false);
    expect(race.moto.s).toBeGreaterThan(Math.max(...race.riders.map((r) => r.s)));
  }
});
it('targets eight lanes on straights, narrows for corners, then opens again', () => {
  const { race, track } = megaRace(40);
  const straight = track.samples.find((s) => Math.abs(s.curvature) < 1e-10 && s.s > 100)!;
  const corner = track.samples.reduce((a, b) =>
    Math.abs(a.curvature) > Math.abs(b.curvature) ? a : b,
  );
  const lanes = (s: number) => {
    const placed = { ...race, riders: race.riders.map((r) => ({ ...r, s })) };
    return placed.riders.map((_, i) => rideLane(viewOf(i, placed, track)!));
  };
  const width = (values: number[]) => Math.max(...values) - Math.min(...values);
  expect(width(lanes(straight.s))).toBeGreaterThan(5);
  expect(width(lanes(corner.s))).toBeLessThan(2);
  expect(lanes(straight.s)).toEqual(lanes(straight.s));
  expect(GAME.bump.width).toBeLessThan(0.8);
});

it('suppresses the coach crossing warning on every criterium but preserves road warnings', () => {
  for (const size of [12, 40] as const) {
    const { race, track } = megaRace(size);
    const crossed = { ...race, time: 10, riders: race.riders.map((r) => ({ ...r, d: -2 })) };
    for (const kind of ['criterium', 'road'] as const) {
      const courseTrack = { ...track, course: { ...track.course, kind } };
      const popups = createRaceReactions(courseTrack).coach(crossed).popups;
      expect(popups.some((p) => p.text === "Don't cross the center line")).toBe(kind === 'road');
    }
  }
});

it('keeps drafting and contact symmetric on either half of the road', () => {
  const { track, race } = megaRace(40);
  const start = 290;
  const end = 300;
  // Both riders stay inside this straight, including the interpolation endpoints.
  const straight = track.samples.slice(
    Math.floor(start / track.step),
    Math.ceil(end / track.step) + 1,
  );
  expect(straight.length).toBeGreaterThan(2);
  for (const sample of straight) expect(sample.curvature).toBe(0);
  const outcomes = [-1, 1].map((side) => {
    const placed = {
      ...race,
      riders: race.riders.map((r, i) => ({
        ...r,
        s: i === 0 ? start : i === 1 ? start + 3 : 500 + i * 10,
        d: side * 2,
        v: i === 0 ? 25 : 15,
      })),
    };
    const next = stepRace(placed, { steer: 0, action: false }, track);
    for (const rider of next.riders.slice(0, 2)) {
      expect(rider.s).toBeGreaterThanOrEqual(start);
      expect(rider.s).toBeLessThanOrEqual(end);
    }
    expect(next.riders[0]!.draft).toBeGreaterThan(0);
    expect(next.riders[1]!.s - next.riders[0]!.s).toBeGreaterThanOrEqual(GAME.bump.length);
    return next.riders[0]!;
  });
  expect(outcomes[0]!.draft).toBe(outcomes[1]!.draft);
  expect(outcomes[0]!.s).toBe(outcomes[1]!.s);
});
it('replays the full-width corner behavior deterministically', () => {
  const { track, race } = megaRace(40);
  const run = () => {
    let now = race;
    for (let i = 0; i < 1200; i++) now = stepRace(now, { steer: 0, action: false }, track);
    return JSON.stringify(now);
  };
  expect(run()).toBe(run());
});

it('still seeks a bottle from either side of the closed course', () => {
  const { race, track } = megaRace(40);
  const feed = pieces(loadTrack('slice').course, 'feed')[0]!;
  const withFeed = { ...track, course: { ...track.course, pieces: [feed] } };
  const placed = {
    ...race,
    riders: race.riders.map((r) => ({
      ...r,
      s: feed.handUp - 5,
      d: -2,
      profile: { ...r.profile, takesBottle: true },
    })),
  };
  expect(rideLane(viewOf(1, placed, withFeed)!)).toBe(AI.bottleLane);
});

it('can pass a slower wheel on either side in the experiment', () => {
  const { race, track } = megaRace(40);
  for (const side of [-1, 1]) {
    const placed = {
      ...race,
      riders: race.riders.map((r, i) => ({
        ...r,
        s: i === 0 ? 102 : 100,
        d: side * 2,
        profile: { ...r.profile, slot: side > 0 ? 6 : 1 },
        v: i === 0 ? 8 : 20,
      })),
    };
    const lane = rideLane(viewOf(1, placed, track)!);
    expect(Math.abs(lane - side * 2)).toBeGreaterThanOrEqual(AI.passRoom - 1e-9);
  }
});
