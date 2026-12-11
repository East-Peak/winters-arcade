import { TUNING } from '../sim';
import { finishLine } from '../track/course';
import type { BotInstance } from './bots';

/** Strong passive controls: expert steering, with all effort stripped until (optionally)
 * a single finish sprint. The sprint stacks saved matches and holds Push to the line. */
export function passiveStrategy(inner: BotInstance, sprint: boolean): BotInstance {
  let launched = false;
  return {
    delaySteps: inner.delaySteps,
    act(view) {
      const { steer } = inner.act(view);
      const me = view.now.riders[0]!;
      const left = finishLine(view.track.course).at - me.s;
      launched ||= sprint && left <= me.v * TUNING.effort.attackDuration * 1.05 + 5;
      return { steer, push: launched, action: launched };
    },
  };
}
