import type { Track } from '../track/types';

/** Opt-in play-test; available in any build without skipping the title screen. */
export function parseLeaderFree(params: URLSearchParams): boolean {
  return params.get('leader') === 'free';
}

const tracks = new WeakMap<Track, Track>();
/** Race-local rules shared by pickup settlement, display, and existing tactics. */
export function leaderFreeTrack(track: Track, enabled = false): Track {
  if (!enabled) return track;
  let free = tracks.get(track);
  if (!free) {
    const course = { ...track.course, leaderTakes: 1, tactics: true };
    free = { ...track, course };
    tracks.set(track, free);
  }
  return free;
}
