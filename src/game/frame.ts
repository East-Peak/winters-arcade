import type { FrameView } from '../render/view';
import { NO_SHELTER, TUNING } from '../sim';
import { sampleAt } from '../track/query';
import { type Track } from '../track/types';
import { exertionOfEffort } from '../render/exertion';
import { GAME } from './config';
import { cupShown, cupsKeptFrom } from './cups';
import { rungSurprise } from './racePrimes';
import { effortState } from './readout';
import { sheltersOf } from './shelters';
import type { Race } from './types';

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/**
 * What to draw between two simulation steps. The race advances in fixed 60 Hz steps but
 * screens refresh at 60, 90, 120 or 144 Hz: drawing only whole steps makes the camera
 * stutter on the faster ones, so positions are blended by how far the frame sits between
 * `prev` (alpha 0) and `curr` (alpha 1). A restart or a fast-forward is never blended.
 */
export function frameView(
  prev: Race,
  curr: Race,
  alpha: number,
  time: number,
  track: Track,
): FrameView {
  const gap = curr.time - prev.time;
  const blend =
    prev.riders.length === curr.riders.length && gap > 0 && gap <= GAME.dt * 1.5
      ? Math.min(1, Math.max(0, alpha))
      : 1;
  const player = curr.riders[0];
  const leader = player?.leader ?? null;
  const heat = player ? player.draft / TUNING.draft.maxReduction : 0;
  const nearLine = player !== undefined && player.d < 0.5;
  const shelters = sheltersOf(curr, track);
  // The cup rule keeps the cups from the player as things stand: they are drawn as ghosts.
  const kept = cupsKeptFrom(curr, track, 0);
  return {
    riders: curr.riders.map((r, i) => {
      const was = prev.riders[i] ?? r;
      const state = effortState(r, sampleAt(track, r.s).grade);
      return {
        s: mix(was.s, r.s, blend),
        d: mix(was.d, r.d, blend),
        lean: mix(was.lean, r.lean, blend),
        pedal: mix(was.pedal, r.pedal, blend),
        effort: state,
        // The push control is held or not, so the asked amount is 1 while pushing, attacking or on the rivet,
        // and the state's own level otherwise; the renderer eases the body toward it.
        exertion: r.pushing || r.windUp > 0 ? 1 : exertionOfEffort(state),
        windUp: r.windUp > 0,
        wakeHeat: i === leader ? heat : 0,
        shelter: shelters?.[i] ?? NO_SHELTER,
      };
    }),
    moto: {
      s: mix(prev.moto.s, curr.moto.s, blend),
      d: mix(prev.moto.d, curr.moto.d, blend),
      watching: curr.moto.watching,
      glare: curr.moto.glareLeft > 0 ? 1 : curr.moto.watching && nearLine ? 0.6 : 0,
    },
    cups: curr.pickups.map((p) => cupShown(p, curr.time, kept)),
    surprise: rungSurprise(curr),
    speed: player?.v ?? 0,
    time,
  };
}
