import { describe, expect, it, vi } from 'vitest';
import { createRace } from '../game/race';
import type { Race, Rider } from '../game/types';
import { firstOccurrence, loadSliceTrack } from '../track';
import { createHudPainter } from './hudPaint';

const track = loadSliceTrack();
const base = createRace(track);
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
    expect(readouts.update.mock.calls[0]?.[1]).toBe(1234);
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
