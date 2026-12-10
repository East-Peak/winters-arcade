import { describe, expect, it, vi } from 'vitest';
import { createRace } from '../game/race';
import { scene, sixRiders } from '../game/testScene';
import type { Race, Rider } from '../game/types';
import { firstOccurrence, loadTrack } from '../track';
import { createHudPainter } from './hudPaint';

const track = loadTrack('slice');
const base = createRace(track, sixRiders(track));
const at = (s: number): Race => ({
  ...base,
  riders: base.riders.map((r, i) => (i === 0 ? ({ ...r, s } as Rider) : r)),
});

function rig() {
  const hud = { update: vi.fn() };
  const touch = { setAction: vi.fn() };
  const readouts = { update: vi.fn(), showClimbCard: vi.fn() };
  const audio = { setTerrain: vi.fn(), setSection: vi.fn() };
  const painter = createHudPainter({ track, hud, touch, readouts, audio, now: () => 1234 });
  const view = {
    race: { ...at(10), action: 'attack' as const },
    screen: 'racing' as const,
    easing: false,
    canArgue: false,
  };
  return { painter, hud, touch, readouts, audio, view };
}

describe('painting the HUD', () => {
  it('draws nothing behind the title screen', () => {
    const { painter, hud, view } = rig();
    painter.paint({ ...view, screen: 'title' });
    expect(hud.update).not.toHaveBeenCalled();
  });

  it('puts the race on the HUD, the thumb button, the radar and the sound', () => {
    const { painter, hud, touch, readouts, audio, view } = rig();
    painter.paint(view);
    expect(hud.update).toHaveBeenCalledOnce();
    expect(hud.update.mock.calls[0]?.[0]).toMatchObject({ riders: 6, boostSlots: 5 });
    expect(touch.setAction).toHaveBeenCalledWith('BOOST');
    expect(hud.update.mock.calls[0]?.[1]).toBe(1234);
    // The you panel and the radar read the same situation.
    expect(hud.update.mock.calls[0]?.[0].situation).toBe(
      readouts.update.mock.calls[0]?.[0].situation,
    );
    expect(audio.setTerrain).toHaveBeenCalledOnce();
    expect(audio.setSection).toHaveBeenCalledOnce();
  });

  it('the one button argues while the ref has the player, and says nothing once the race is over', () => {
    const { painter, touch, view } = rig();
    painter.paint({ ...view, canArgue: true });
    expect(touch.setAction).toHaveBeenLastCalledWith('ARGUE');
    painter.paint({ ...view, screen: 'finishing' });
    expect(touch.setAction).toHaveBeenLastCalledWith(null);
  });

  it('shows the climb card once, past the feed zone, and again after a reset', () => {
    const { painter, readouts, view } = rig();
    const feedEnd = firstOccurrence(track.course, 'feed').end;
    painter.paint({ ...view, race: at(feedEnd - 5) });
    expect(readouts.showClimbCard).not.toHaveBeenCalled();
    painter.paint({ ...view, race: at(feedEnd + 5) });
    painter.paint({ ...view, race: at(feedEnd + 9) });
    expect(readouts.showClimbCard).toHaveBeenCalledOnce();
    painter.reset();
    painter.paint({ ...view, race: at(feedEnd + 12) });
    expect(readouts.showClimbCard).toHaveBeenCalledTimes(2);
  });

  it('says the legs are easing when the player is easing', () => {
    const { painter, hud, view } = rig();
    painter.paint({ ...view, easing: true });
    expect(hud.update.mock.calls[0]?.[0]).toMatchObject({ legsState: 'easing' });
  });
});

describe('the line about a live move (B4)', () => {
  const winters = loadTrack('winters');
  const wintersRace = (): Race => {
    const r = scene(
      [0, 1, 2, 3, 4, 5].map((i) => ({ s: 1000 - i * 5, d: 1.8, v: 20 })),
      [],
      winters,
    );
    return {
      ...r,
      move: {
        tick: 5,
        move: { riders: ['diesel'], since: 2, gap: 4, trend: 0, streak: {} },
        ended: null,
      },
      allocation: {
        tick: 5,
        roles: ['ride', 'ride', 'chase', 'chase', 'ride', 'ride'],
        since: [0, 0, 0, 0, 0, 0],
        rest: [0, 0, 0, 0, 0, 0],
        passed: [0, 0, 0, 0, 0, 0],
        sitUp: -1,
        bunchS: -1,
        members: [false, true, false, false, false, false],
      },
    };
  };

  it('hands the readouts the words for it: CHASE ON with how many', () => {
    const hud = { update: vi.fn() };
    const touch = { setAction: vi.fn() };
    const readouts = { update: vi.fn(), showClimbCard: vi.fn() };
    const audio = { setTerrain: vi.fn(), setSection: vi.fn() };
    const painter = createHudPainter({ track: winters, hud, touch, readouts, audio, now: () => 1 });
    painter.paint({ race: wintersRace(), screen: 'racing', easing: false, canArgue: false });
    expect(readouts.update.mock.calls[0]?.[0].tactic).toEqual({
      kind: 'chase',
      text: 'CHASE ON \u00b7 2',
    });
  });

  it('hands them nothing when there is no move, or on the slice', () => {
    const hud = { update: vi.fn() };
    const touch = { setAction: vi.fn() };
    const readouts = { update: vi.fn(), showClimbCard: vi.fn() };
    const audio = { setTerrain: vi.fn(), setSection: vi.fn() };
    const painter = createHudPainter({ track, hud, touch, readouts, audio, now: () => 1 });
    painter.paint({ race: at(10), screen: 'racing', easing: false, canArgue: false });
    expect(readouts.update.mock.calls[0]?.[0].tactic).toBeNull();
  });
});

it('forwards actual effort flow only for a racing sit-in experiment', () => {
  const { painter, hud, view } = rig();
  const flow = { rate: 0.02, reason: 'draft' as const };
  const race: Race = {
    ...view.race,
    effortMode: 'sit-in',
    riders: view.race.riders.map((r) => ({ ...r, effortFlow: flow })),
  };
  painter.paint({ ...view, race });
  expect(hud.update.mock.lastCall![0].effortFlow).toEqual(flow);
  painter.paint({ ...view, race, screen: 'finishing' });
  expect(hud.update.mock.lastCall![0].effortFlow).toBeUndefined();
});
