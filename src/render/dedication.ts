import { pieces } from '../track/course';
import { toWorld } from '../track/query';
import type { Track } from '../track/types';
import type { Placement } from './roadside';
import { roadClear } from './urbanPlan';

/** One quiet marker beside the finish; never invent memorial text or obstruct another road leg. */
export function planDedication(track: Track): Placement | undefined {
  if (!track.course.labels.card.dedication) return undefined;
  const finish = pieces(track.course, 'finish')[0];
  if (!finish) return undefined;
  for (const side of [1, -1]) {
    const p = toWorld(track, finish.at, side * 10);
    const marker: Placement = {
      prop: 'dedicationPlinth',
      s: finish.at,
      lateral: side * 10,
      x: p.x,
      y: p.y,
      z: p.z,
      yaw: -p.heading,
    };
    if (roadClear(track, { ...marker, hx: 2, hz: 0.6 }, 1)) return marker;
  }
  return undefined;
}
