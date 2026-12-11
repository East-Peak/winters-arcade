// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { sectionSpans } from '../../courseDraft/mapping';
import { compileShape } from '../../test/courseShapes';
import { createRace } from '../../game/race';
import { sixRiders } from '../../game/testScene';
import { raceReadout } from '../../game/readout';
import { raceSituation } from '../../game/situation';
import { createReadouts } from './index';
import { createMinimap } from './minimap';

const location = (root: HTMLElement, cls: string) => {
  const dot = root.querySelector(cls)!;
  return [dot.getAttribute('cx'), dot.getAttribute('cy')];
};

describe('new shapes on the minimap and HUD', () => {
  it('draws an open point-to-point outline and keeps the player at the distant finish', () => {
    const { track, road, output } = compileShape('point-to-point');
    const readouts = createReadouts({
      track,
      loop: road.points,
      kits: [],
      outlineShape: JSON.parse(output['ring.json']!).shape,
    });
    const root = readouts.root;
    const outline = root.querySelector('.wr-map-loop')!.getAttribute('points')!.split(' ');
    expect(outline).toHaveLength(road.points.length);
    expect(outline[0]).not.toBe(outline.at(-1));
    const race = createRace(track, sixRiders(track));
    const atFinish = { ...race, riders: race.riders.map((r) => ({ ...r, s: track.length + 10 })) };
    readouts.update({
      time: 1,
      readout: raceReadout(atFinish, track),
      situation: raceSituation(atFinish, track),
    });
    expect(location(root, '.wr-map-you')).toEqual(location(root, '.wr-map-finish'));
    expect(location(root, '.wr-map-start')).not.toEqual(location(root, '.wr-map-finish'));
    expect(root.querySelector<HTMLElement>('.wr-lap')!.hidden).toBe(true);
  });
  it('shows one lap to go and puts the player at the same map location each lap', () => {
    const { track, road } = compileShape('criterium', 40);
    const readouts = createReadouts({ track, loop: road.points, kits: [] });
    const race = createRace(track, sixRiders(track));
    const update = (s: number) => {
      const at = { ...race, riders: race.riders.map((r) => ({ ...r, s })) };
      readouts.update({
        time: 1,
        readout: raceReadout(at, track),
        situation: raceSituation(at, track),
      });
      return location(readouts.root, '.wr-map-you');
    };
    const first = update(100);
    expect(readouts.root.querySelector('.wr-strip-head')!.children).toHaveLength(4);
    expect(readouts.root.querySelector('.wr-lap')!.textContent).toBe('40 LAPS TO GO');
    expect(update(39 * track.length + 100)).toEqual(first);
    expect(readouts.root.querySelector('.wr-lap')!.textContent).toBe('1 LAP TO GO');
  });
  it('puts both out-and-back legs on the same real road, with the turnaround at the far end', () => {
    const { track, road } = compileShape('out-and-back');
    const map = createMinimap(track, road.points);
    const race = createRace(track, sixRiders(track));
    const at = (s: number) => {
      map.update(raceReadout({ ...race, riders: race.riders.map((r) => ({ ...r, s })) }, track));
      return location(map.root, '.wr-map-you');
    };
    const [up, down] = sectionSpans(track.course.sectors) as [
      (typeof track.course.sectors)[number],
      (typeof track.course.sectors)[number],
    ];
    expect(at(up.gameEnd / 2)).toEqual(at(down.gameStart + (down.gameEnd - down.gameStart) / 2));
    expect(at(up.gameEnd)).not.toEqual(at(0));
  });
  it('allows a map without a feed zone', () => {
    const { track, road } = compileShape('point-to-point');
    const bare = {
      ...track,
      course: { ...track.course, pieces: track.course.pieces.filter((p) => p.kind !== 'feed') },
    };
    const map = createMinimap(bare, road.points, 'point-to-point');
    expect(map.root.querySelector('.wr-map-feed')).toBeNull();
  });
});

it('retains distinct start and finish marks on an open route with nearby endpoints', () => {
  const { track } = compileShape('point-to-point');
  const outline = [
    { m: 0, lat: 0, lon: 0 },
    { m: 50000, lat: 0, lon: 0.45 },
    { m: 100000, lat: 0.001, lon: 0 },
  ];
  const map = createMinimap(track, outline, 'point-to-point');
  expect(map.root.querySelector('.wr-map-start')).not.toBeNull();
});

it('does not wrap an open-route mark at the endpoint back to the start', () => {
  const { track, road } = compileShape('point-to-point');
  const map = createMinimap(track, road.points, 'point-to-point');
  const race = createRace(track, sixRiders(track));
  map.update(raceReadout(race, track), [{ kind: 'prime', id: 'endpoint', at: track.length }]);
  expect(location(map.root, '.wr-map-prime')).toEqual(location(map.root, '.wr-map-finish'));
});

it('keeps an outbound-only out-and-back outline open', () => {
  const { track, road } = compileShape('out-and-back');
  const outbound = road.points.filter((p) => p.m <= 5000);
  const map = createMinimap(track, outbound, 'out-and-back');
  const points = map.root.querySelector('.wr-map-loop')!.getAttribute('points')!.split(' ');
  expect(points).toHaveLength(outbound.length);
  expect(points[0]).not.toBe(points.at(-1));
});

it('shows a one-lap criterium countdown in the existing slot through the finish', () => {
  const { track, road } = compileShape('criterium');
  const readouts = createReadouts({ track, loop: road.points, kits: [] });
  const race = createRace(track, sixRiders(track));
  for (const s of [0, track.length]) {
    const at = { ...race, riders: race.riders.map((r) => ({ ...r, s })) };
    readouts.update({
      time: 1,
      readout: raceReadout(at, track),
      situation: raceSituation(at, track),
    });
    const lap = readouts.root.querySelector<HTMLElement>('.wr-lap')!;
    expect(lap.hidden).toBe(false);
    expect(lap.textContent).toBe(s === 0 ? '1 LAP TO GO' : '0 LAPS TO GO');
    expect(readouts.root.querySelector('.wr-strip-head')!.children).toHaveLength(4);
  }
});
