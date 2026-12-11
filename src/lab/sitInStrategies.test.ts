import { expect, it } from 'vitest';
import { passiveStrategy } from './sitInStrategies';
import { createRace } from '../game/race';
import { finishLine, loadTrack } from '../track';

const track = loadTrack('slice');
const race = createRace(track);
const inner = { delaySteps: 9, act: () => ({ steer: 0.4, push: true, action: true, ease: true }) };
const view = (remaining: number) => {
  const now = {
    ...race,
    riders: race.riders.map((r) => ({ ...r, s: finishLine(track.course).at - remaining, v: 20 })),
  };
  return { now, seen: now, track };
};
it('steering-only strips every effort control, retaining reaction delay and steering', () => {
  const bot = passiveStrategy(inner, false);
  expect(bot.delaySteps).toBe(9);
  expect(bot.act(view(5))).toEqual({ steer: 0.4, push: false, action: false });
});
it('one sprint saves all effort until one final four-second sprint, stacking its saved matches', () => {
  const bot = passiveStrategy(inner, true);
  expect(bot.act(view(200))).toEqual({ steer: 0.4, push: false, action: false });
  expect(bot.act(view(80))).toEqual({ steer: 0.4, push: true, action: true });
  expect(bot.act(view(70))).toEqual({ steer: 0.4, push: true, action: true });
});
