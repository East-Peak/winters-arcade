import type { CourseRing } from '../courseRing/courseRing';
import { outlineScale } from './heights';

export interface View {
  readonly width: number;
  readonly height: number;
  readonly angle: number;
  readonly zTopM: number;
  /** Already eased entrance fraction, from zero to one. */
  readonly enter: number;
  readonly direction: -1 | 1;
}
export interface ScreenPoint {
  readonly x: number;
  readonly y: number;
}
export interface ProjectedPoint {
  readonly ground: ScreenPoint;
  readonly top: ScreenPoint;
  readonly depth: number;
}
export interface Segment {
  readonly from: number;
  readonly to: number;
  readonly grade: number;
  readonly shade: number;
  readonly road: readonly ScreenPoint[];
}
export interface Projected {
  readonly width: number;
  readonly height: number;
  readonly center: ScreenPoint;
  readonly scale: number;
  readonly hasRing: boolean;
  readonly closed: boolean;
  readonly points: readonly ProjectedPoint[];
  /** Back to front, including the road run to paint immediately after each wall. */
  readonly segments: readonly Segment[];
  readonly ellipse: ScreenPoint & { readonly radiusX: number; readonly radiusY: number };
}

export function gradeColor(grade: number, steep = 0.07): string {
  const t = Math.max(0, Math.min(1, grade / steep));
  return `rgb(${[247 - 21 * t, 200 - 156 * t, 30 + 14 * t].map(Math.round).join(',')})`;
}

/** Mock geometry in CSS pixels; the caller owns canvas sizing and device pixel ratio. */
export function project(ring: CourseRing | null, view: View): Projected {
  const { width, height, angle, enter, direction } = view;
  const scale = 0.5 + 0.5 * enter;
  const s = (Math.min(width * 0.44, height * 0.62) / 100) * scale;
  const zs = outlineScale({ maxHeightM: view.zTopM }, height * 0.38, 0).pixelsPerMeter * scale;
  const center = { x: width / 2 + (1 - enter) * direction * width * 0.6, y: height * 0.66 };
  const closed = ring?.shape === undefined || ring.shape === 'loop';
  const points = (ring?.points ?? []).map(([x, y, z]) => {
    const depth = x * Math.sin(angle) + y * Math.cos(angle);
    const ground = {
      x: center.x + (x * Math.cos(angle) - y * Math.sin(angle)) * s,
      y: center.y + depth * s * 0.52,
    };
    return { ground, top: { x: ground.x, y: ground.y - 6 * scale - z * zs }, depth };
  });
  const n = points.length;
  const at = (i: number) => (closed ? ((i % n) + n) % n : Math.max(0, Math.min(n - 1, i)));
  const segments = Array.from({ length: Math.max(0, closed ? n : n - 1) }, (_, i): Segment => {
    const a = points[i]!,
      b = points[at(i + 1)]!;
    const dx = b.ground.x - a.ground.x,
      dy = b.ground.y - a.ground.y;
    return {
      from: i,
      to: at(i + 1),
      // Preserve the mock's six-sample denominator even where open endpoints clamp.
      grade:
        ring && ring.lapM > 0
          ? (ring.points[at(i + 3)]![2] - ring.points[at(i - 3)]![2]) / ((6 * ring.lapM) / n)
          : 0,
      shade: 0.55 + (0.45 * Math.abs(dx)) / (Math.hypot(dx, dy) + 1e-6),
      road: [-1, 0, 1, 2].map((q) => points[at(i + q)]!.top),
    };
  }).sort(
    (a, b) =>
      points[a.from]!.depth + points[a.to]!.depth - points[b.from]!.depth - points[b.to]!.depth,
  );
  const radiusX = (ring ? 108 : 90) * s;
  return {
    width,
    height,
    center,
    scale,
    hasRing: ring !== null,
    closed,
    points,
    segments,
    ellipse: { ...center, radiusX, radiusY: radiusX * 0.52 },
  };
}
