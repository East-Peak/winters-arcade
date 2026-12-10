/** Offline evidence only. Positive offset is road center to the route's right.
 * Confidence is a heuristic support score, not a calibrated probability. */
export interface Raster {
  width: number;
  height: number;
  data: Uint8Array;
  pixelM: number;
}
export interface Position {
  s: number;
  x: number;
  y: number;
  nx: number;
  ny: number;
}
export interface Observation {
  widthM: number | null;
  offsetM: number | null;
  confidence: number;
  source: 'aerial' | 'reference-lap' | 'owner';
}
export interface Sample extends Observation {
  s: number;
  leftM: number | null;
  rightM: number | null;
  reason: string;
  vegetationShare: number;
  shadowShare: number;
}
export const median = (a: number[]) => {
  const b = [...a].sort((a, b) => a - b),
    n = b.length;
  return n ? (b[Math.floor((n - 1) / 2)]! + b[Math.floor(n / 2)]!) / 2 : null;
};
const round = (n: number) => Math.round(n * 100) / 100;
function pixel(r: Raster, p: Position, d: number, along: number) {
  const x = Math.round(p.x + (p.nx * d - p.ny * along) / r.pixelM);
  const y = Math.round(p.y + (p.ny * d + p.nx * along) / r.pixelM);
  if (x < 0 || y < 0 || x >= r.width || y >= r.height) return null;
  const i = (y * r.width + x) * 4;
  const red = r.data[i]!,
    g = r.data[i + 1]!,
    b = r.data[i + 2]!,
    nir = r.data[i + 3]!;
  if (red + g + b + nir === 0) return null;
  return {
    light: (red + g + b) / 3,
    ndvi: (nir - red) / Math.max(1, nir + red),
    color: Math.max(red, g, b) - Math.min(red, g, b),
  };
}
export function measure(r: Raster, p: Position): Sample {
  if (!(r.pixelM > 0) || r.data.length !== r.width * r.height * 4)
    throw new Error('invalid raster');
  let vegetation = 0,
    shadow = 0,
    count = 0;
  for (let d = -20; d <= 20; d += r.pixelM) {
    const v = pixel(r, p, d, 0);
    if (!v) continue;
    count++;
    if (v.ndvi > 0.22) vegetation++;
    if (v.light < 38) shadow++;
  }
  const base: Sample = {
    s: p.s,
    widthM: null,
    offsetM: null,
    confidence: 0,
    source: 'aerial',
    leftM: null,
    rightM: null,
    reason: 'no-persistent-edges',
    vegetationShare: round(vegetation / Math.max(1, count)),
    shadowShare: round(shadow / Math.max(1, count)),
  };
  const center = pixel(r, p, 0, 0);
  if (!center) return { ...base, reason: 'no-data' };
  if (center.light < 38) return { ...base, reason: 'shadow' };
  if (center.ndvi > 0.22) {
    const sides = [-3, 3].map((d) => pixel(r, p, d, 0));
    return {
      ...base,
      reason: sides.every((v) => v && v.ndvi < 0.18 && v.light >= 38)
        ? 'island-or-occlusion'
        : 'canopy',
    };
  }
  // Five adjacent profiles support a curb; no longitudinal smoothing of the output.
  const edge = (sign: number) => {
    const found: number[] = [];
    for (const along of [-3, -1.5, 0, 1.5, 3]) {
      const seed = pixel(r, p, 0, along);
      if (!seed || seed.ndvi > 0.22 || seed.light < 38) continue;
      for (let d = 2; d <= 22; d += r.pixelM) {
        const inner = pixel(r, p, sign * (d - r.pixelM), along);
        const outer = [0, 0.6, 1.2].map((v) => pixel(r, p, sign * (d + v), along));
        if (!inner || outer.some((v) => !v || v.light < 38)) break;
        const vals = outer.map((v) => v!);
        const vegetationEdge = vals.filter((v) => v.ndvi > 0.22).length >= 2;
        const contrast =
          vals.filter((v) => Math.abs(v.light - seed.light) > 28 || v.color > seed.color + 35)
            .length >= 2;
        const jump =
          Math.abs(vals[0]!.light - inner.light) > 12 || vals[0]!.ndvi - inner.ndvi > 0.12;
        // A sustained material/texture boundary, not one bright lane stripe.
        const texture =
          Math.max(...vals.map((v) => v.light)) - Math.min(...vals.map((v) => v.light));
        if (jump && (vegetationEdge || (contrast && texture < 65))) {
          found.push(sign * (d - r.pixelM / 2));
          break;
        }
      }
    }
    const m = median(found);
    return m !== null &&
      found.filter((v) => Math.abs(v - m) <= Math.max(0.9, r.pixelM * 1.5)).length >= 4
      ? m
      : null;
  };
  const left = edge(-1),
    right = edge(1);
  if (left === null || right === null) return base;
  const width = right - left;
  if (width < 3 || width > 30) return { ...base, reason: 'ambiguous-width' };
  // Occluded interior is not bridged even when the outer boundaries are visible.
  for (let d = left + r.pixelM; d < right - r.pixelM; d += r.pixelM) {
    const v = pixel(r, p, d, 0);
    if (!v || v.light < 38 || v.ndvi > 0.22)
      return { ...base, reason: !v ? 'no-data' : v.light < 38 ? 'shadow' : 'island-or-occlusion' };
  }
  return {
    ...base,
    widthM: round(width),
    offsetM: round((right + left) / 2),
    leftM: round(left),
    rightM: round(right),
    confidence: 0.55,
    reason: 'supported-edges',
  };
}
export interface Interval extends Observation {
  startM: number;
  endM: number;
  minWidthM: number | null;
}
/** Merge only similar neighbors; extrema survive and unknown intervals are never bridged. */
export function intervals(samples: Sample[], length: number): Interval[] {
  const out: Interval[] = [];
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i]!,
      endM = samples[i + 1]?.s ?? length;
    if (endM <= s.s) continue;
    const prev = out.at(-1);
    if (
      prev &&
      ((prev.widthM === null && s.widthM === null) ||
        (prev.widthM !== null &&
          s.widthM !== null &&
          Math.abs(prev.widthM - s.widthM) < 0.6 &&
          Math.abs(prev.offsetM! - s.offsetM!) < 0.6))
    ) {
      prev.endM = endM;
      if (s.widthM !== null) prev.minWidthM = Math.min(prev.minWidthM!, s.widthM);
    } else
      out.push({
        startM: s.s,
        endM,
        widthM: s.widthM,
        minWidthM: s.widthM,
        offsetM: s.offsetM,
        confidence: s.confidence,
        source: 'aerial',
      });
  }
  return out;
}
export function resolveObservation(
  aerial: Observation,
  reference?: Observation,
  owner?: Observation,
): Observation {
  return owner ?? (aerial.widthM !== null ? aerial : (reference ?? aerial));
}
