import { pieces } from '../track/course';
import { sampleAt } from '../track/query';
import type { Track } from '../track/types';
import type { Placement } from './roadside';
import { urbanCorners } from './defaultLook';
import { nevadaBlock } from './nevadaCityLayout';

/** Capture-only queries follow the exact roadside plan, including the retained side. */
export function nevadaCityShot(
  query: string,
  track: Track,
  placements: readonly Placement[],
): string {
  const q = new URLSearchParams(query);
  const scene = q.get('atScene');
  if (!scene) return query;
  if (
    q.get('course') !== 'nevada-city' ||
    ['at', 'atLap', 'atFinish', 'atCorner'].some((k) => q.has(k))
  )
    throw new Error('Choose one Nevada City scene anchor');
  const find = (prop: string, variant?: number) => {
    const p = placements.find(
      (p) => p.prop === prop && (variant === undefined || p.variant === variant),
    );
    if (!p) throw new Error(`Missing Nevada City shot subject: ${prop}`);
    return p;
  };
  const detail = (p: Placement) => {
    q.set('cam', p.lateral < 0 ? 'street-left' : 'street-right');
    return p.s;
  };
  let at: number;
  switch (scene) {
    case 'chase-downtown':
      at = find('hillTownFirehouse').s - 40;
      break;
    case 'chase-climb':
      at = nevadaBlock(track.course, 'start-climb', 0.8);
      break;
    case 'chase-residential':
      at = nevadaBlock(track.course, 'stair-step', 0.35);
      break;
    case 'chase-descent':
      at = nevadaBlock(track.course, 'steep-drop', 0.45);
      break;
    case 'finish-approach':
      at = pieces(track.course, 'finish')[0]!.at - 18;
      break;
    case 'first-corner': {
      const corner = urbanCorners(track.course.id)[0];
      if (!corner) throw new Error('Missing first Nevada City corner');
      at = corner.gameM;
      break;
    }
    case 'firehouse':
      at = detail(find('hillTownFirehouse'));
      break;
    case 'panning':
      at = detail(find('goldPanning'));
      break;
    case 'prospector-group':
      at = detail(find('hillTownBarrier', 2));
      break;
    case 'mine-portal':
      at = detail(find('goldMine'));
      break;
    case 'panning-approach':
      at = find('goldPanning').s - 25;
      break;
    case 'summit-prospectors': {
      const group = placements.filter((p) => p.prop === 'goldProspector');
      if (!group.length) throw new Error('Missing summit prospectors');
      const summit = group.reduce((best, p) =>
        sampleAt(track, p.s).y > sampleAt(track, best.s).y ? p : best,
      );
      at = summit.s - 20;
      break;
    }
    default:
      throw new Error(`Unknown Nevada City scene: ${scene}`);
  }
  q.delete('atScene');
  q.set('at', String(((at % track.length) + track.length) % track.length));
  return q.toString();
}
