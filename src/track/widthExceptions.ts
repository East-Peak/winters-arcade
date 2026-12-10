import { wrapAngle } from './geometry';
import { roadWidthAt, requestedRoadWidthAt, type WidthException } from './roadWidth';
import type { Track } from './types';

/** Clearance from the sampled turn center, in physical meters; not a route repair. */
export const MIN_INNER_RADIUS = 0.25;

/** Compile once against the same piecewise center/normal interpolation used by toWorld.
 * Chord projection, rather than stored analytic curvature, catches sampled micro-folds too.
 * Each affected sample interval gets the smallest constant inward correction that protects
 * that entire interval; smoothstep shoulders provide advance warning across the lap seam.
 */
export function grantRoadWidth(track: Track): Track {
  if (!track.widthProfile) return track;
  const exceptions: WidthException[] = [];
  for (let i = 0; i < track.samples.length - 1; i++) {
    const a = track.samples[i]!,
      b = track.samples[i + 1]!;
    const turn = wrapAngle(b.heading - a.heading);
    if (Math.abs(turn) < 1e-8) continue;
    const side = Math.sign(turn) as -1 | 1;
    const dx = b.x - a.x,
      dz = b.z - a.z;
    const forward = (h: number) => dx * Math.sin(h) - dz * Math.cos(h);
    const radius = Math.min(forward(a.heading), forward(a.heading + turn)) / Math.abs(turn);
    const cap = radius - MIN_INNER_RADIUS;
    let reduction = 0,
      requested = 0,
      at = a.s;
    for (let s = a.s; s <= b.s + 1e-8; s += (b.s - a.s) / 4) {
      const w = requestedRoadWidthAt(track, s);
      const needed = (side > 0 ? w.right : -w.left) - cap;
      if (needed > reduction) {
        reduction = needed;
        requested = w.width;
        at = s;
      }
    }
    if (reduction <= 1e-8) continue;
    const routeLook = requested - reduction < 6;
    if (routeLook) reduction = Math.max(0, requested - 7);
    exceptions.push(
      Object.freeze({
        from: a.s,
        to: b.s,
        at,
        side,
        requestedWidth: requested,
        grantedWidth: requested - reduction,
        reduction,
        taper: Math.max(10, 15 * reduction),
        routeLook,
        reason: routeLook ? 'below-6m-retain-7m' : 'inner-edge-radius',
      }),
    );
  }
  let granted: Track = {
    ...track,
    widthProfile: { ...track.widthProfile, exceptions },
  };
  // Opposing taper tails may overlap across the seam. Audit their combined corridor,
  // marking the active local exceptions if the combined correction needs below six.
  const flagged = new Set<WidthException>();
  if (exceptions.length)
    for (let s = 0; s < track.length; s += 0.25) {
      if (roadWidthAt(granted, s).width >= 6) continue;
      for (const e of exceptions)
        if (
          [-track.length, 0, track.length].some(
            (shift) => s + shift > e.from - e.taper && s + shift < e.to + e.taper,
          )
        )
          flagged.add(e);
    }
  const final = exceptions.map((e) =>
    flagged.has(e)
      ? {
          ...e,
          routeLook: true,
          reason: 'below-6m-retain-7m',
        }
      : e,
  );
  granted = { ...track, widthProfile: { ...track.widthProfile, exceptions: final } };
  return {
    ...granted,
    widthProfile: Object.freeze({
      ...granted.widthProfile!,
      exceptions: Object.freeze(
        final.map((e) => Object.freeze({ ...e, grantedWidth: roadWidthAt(granted, e.at).width })),
      ),
    }),
  };
}
