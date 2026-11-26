import type { Track } from '../../track/types';
import type { Control, Race } from '../types';
import { ride } from './ride';
import { viewOf } from './view';

/**
 * One AI rider's control for this step. A rider with no seat in the race gets a still hand.
 */
export function aiControl(index: number, race: Race, track: Track): Control {
  const view = viewOf(index, race, track);
  return view ? ride(view) : { steer: 0, action: false };
}
