import { wrapAngle } from '../track/geometry';
import { sampleAt, toWorld } from '../track/query';
import type { Track } from '../track/types';
import type { CompiledGeometry } from './geometry';

export interface GeometryIssue {
  readonly kind:
    | 'heading-rate'
    | 'tangent-kink'
    | 'short-step'
    | 'reversal'
    | 'offset-reversal'
    | 'tight-radius'
    | 'join-kink'
    | 'join-gap';
  /** Lap meters; zero names the last-to-first join. */
  readonly s: number;
  /** Degrees/m for heading-rate; degrees for kinks; meters for steps, radii and gaps. */
  readonly value: number;
  readonly d?: number;
}
const degrees = (angle: number) => (Math.abs(wrapAngle(angle)) * 180) / Math.PI;

/**
 * Audit the actual interpolated road at 1 m intervals, including the loop seam.
 * Inspect analytic pieces too: a sub-grid arc or backward join must not hide between samples.
 * The stored road is a polyline, so tangent kinks can reveal insufficient sampling even when
 * its analytic pieces are tangent-continuous. No allowlist: any issue fails the CLI gate.
 */
export function geometryQuality(track: Track, geometry?: CompiledGeometry) {
  const issues: GeometryIssue[] = [];
  const add = (kind: GeometryIssue['kind'], s: number, value: number) =>
    issues.push({ kind, s, value });
  const tangent = (from: number, to: number) => {
    const a = sampleAt(track, from);
    const b = sampleAt(track, to);
    return Math.atan2(b.x - a.x, a.z - b.z);
  };
  let previous = track.course.loop ? tangent(track.length - 1, track.length) : undefined;
  let maxCurvature = 0;
  let maxHeadingRate = 0;
  let minStep = Infinity;
  for (let s = 0; s < track.length; s++) {
    const end = Math.min(s + 1, track.length);
    const a = toWorld(track, s, 0);
    const b = toWorld(track, end, 0);
    const distance = Math.hypot(b.x - a.x, b.z - a.z);
    const direction = tangent(s, end);
    const rate = degrees(b.heading - a.heading) / (end - s);
    maxHeadingRate = Math.max(maxHeadingRate, rate);
    if (rate > 25) add('heading-rate', s, rate);
    if (end - s === 1) {
      minStep = Math.min(minStep, distance);
      if (distance < 0.2) add('short-step', s, distance);
    }
    if (previous !== undefined) {
      const turn = degrees(direction - previous);
      if (turn > 25) add('tangent-kink', s, turn);
      if (turn > 90) add('reversal', s, turn);
    }
    previous = direction;
    const curvature = Math.abs(sampleAt(track, s).curvature);
    maxCurvature = Math.max(maxCurvature, curvature);
    if (!geometry && (curvature * track.roadWidth) / 2 >= 1) add('tight-radius', s, 1 / curvature);
  }
  if (track.course.loop) {
    const a = toWorld(track, track.length - 0.5, 0);
    const b = toWorld(track, track.length + 0.5, 0);
    const rate = degrees(b.heading - a.heading);
    maxHeadingRate = Math.max(maxHeadingRate, rate);
    if (rate > 25) add('heading-rate', 0, rate);
    // sampleAt(length) wraps to zero; inspect the stored endpoint to expose a bad seam.
    const start = track.samples[0]!;
    const end = track.samples.at(-1)!;
    const gap = Math.hypot(end.x - start.x, end.z - start.z);
    if (gap > 1e-5) add('join-gap', 0, gap);
  }
  // Placement is affine in d, so checking both edges bounds every lane between them.
  // Include a half-meter interval straddling the seam, not just intervals ending there.
  const checkOffsets = (s: number, end: number) => {
    const a = toWorld(track, s, 0);
    const b = toWorld(track, end, 0);
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const distance = Math.hypot(dx, dz);
    if (distance < 1e-8) return; // Already reported as a short centerline step.
    for (const d of [-track.roadWidth / 2, track.roadWidth / 2]) {
      const p = toWorld(track, s, d);
      const q = toWorld(track, end, d);
      const forward = ((q.x - p.x) * dx + (q.z - p.z) * dz) / distance;
      if (forward < -1e-6) issues.push({ kind: 'offset-reversal', s, d, value: forward });
    }
  };
  for (let s = 0; s < track.length; s += 0.5) checkOffsets(s, Math.min(s + 0.5, track.length));
  if (track.course.loop) checkOffsets(track.length - 0.25, track.length + 0.25);
  if (geometry) {
    let s = 0;
    for (const [i, p] of geometry.pieces.entries()) {
      const k = p.curvature;
      maxCurvature = Math.max(maxCurvature, Math.abs(k));
      if ((Math.abs(k) * track.roadWidth) / 2 >= 1) add('tight-radius', s, 1 / Math.abs(k));
      const q = geometry.pieces[i + 1] ?? (geometry.closed ? geometry.pieces[0] : undefined);
      s += p.length;
      if (!q) continue;
      const h = p.heading + k * p.length;
      const turn = degrees(q.heading - h);
      if (turn > 0.01) add('join-kink', s, turn);
      const x = p.x + (k ? (Math.cos(p.heading) - Math.cos(h)) / k : Math.sin(h) * p.length);
      const z = p.z - (k ? (Math.sin(h) - Math.sin(p.heading)) / k : Math.cos(h) * p.length);
      const gap = Math.hypot(q.x - x, q.z - z);
      if (gap > 1e-5) add('join-gap', s, gap);
    }
  }
  return { issues, maxCurvature, maxHeadingRate, minStep };
}
