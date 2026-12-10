import type { Observation } from './measure';
type Row = Observation & { startM: number; endM: number };
/** Split at every evidence boundary, including corrections shorter than the 5 m grid. */
export function resolveLayers(
  aerial: Row[],
  reference: Row[],
  owner: Row[],
  length: number,
): Row[] {
  const layers = [aerial, reference, owner];
  for (let i = 0; i < layers.length; i++) {
    let end = 0;
    for (const r of layers[i]!) {
      if (
        ![r.startM, r.endM, r.confidence].every(Number.isFinite) ||
        r.startM < end ||
        r.endM <= r.startM ||
        r.endM > length ||
        r.confidence < 0 ||
        r.confidence > 1 ||
        (r.widthM !== null && (!Number.isFinite(r.widthM) || r.widthM <= 0)) ||
        (r.offsetM !== null && !Number.isFinite(r.offsetM)) ||
        r.source !== ['aerial', 'reference-lap', 'owner'][i]
      )
        throw new Error('invalid width evidence interval');
      end = r.endM;
    }
  }
  const cuts = [...new Set([0, length, ...layers.flat().flatMap((r) => [r.startM, r.endM])])].sort(
    (a, b) => a - b,
  );
  return cuts.slice(0, -1).map((startM, i) => {
    const cells = layers.map((rows) => rows.find((r) => r.startM <= startM && r.endM > startM));
    const picked = cells[2] ?? (cells[0]?.widthM != null ? cells[0] : (cells[1] ?? cells[0]));
    return {
      startM,
      endM: cuts[i + 1]!,
      widthM: picked?.widthM ?? null,
      offsetM: picked?.offsetM ?? null,
      confidence: picked?.confidence ?? 0,
      source: picked?.source ?? 'aerial',
    };
  });
}
export function findFeatures(samples: { s: number; widthM: number | null; reason: string }[]) {
  return samples.flatMap((s, i) => {
    if (s.reason === 'island-or-occlusion')
      return [{ atM: s.s, kind: 'island-or-occlusion', widthM: null as number | null }];
    if (s.widthM === null) return [];
    const neighbors = samples
      .filter((q) => Math.abs(q.s - s.s) >= 10 && Math.abs(q.s - s.s) <= 40 && q.widthM !== null)
      .map((q) => q.widthM!)
      .sort((a, b) => a - b);
    if (neighbors.length < 3) return [];
    const local = neighbors[Math.floor(neighbors.length / 2)]!;
    if (
      s.widthM < local - 2 &&
      s.widthM <= (samples[i - 1]?.widthM ?? Infinity) &&
      s.widthM <= (samples[i + 1]?.widthM ?? Infinity)
    )
      return [{ atM: s.s, kind: 'pinch-candidate', widthM: s.widthM }];
    return s.widthM > local + 3 ? [{ atM: s.s, kind: 'flare-candidate', widthM: s.widthM }] : [];
  });
}
/** An isolated spectral edge is a review candidate, not curb evidence. Raw samples
 * and their pinch features remain intact. Require one adjacent 5 m profile with
 * both edges within 1.2 m; do not interpolate missing or occluded widths. */
export function qualify<T extends import('./measure').Sample>(samples: T[], length: number): T[] {
  return samples.map((s, i) => {
    if (s.widthM === null) return { ...s };
    const support = [
      samples[(i + samples.length - 1) % samples.length],
      samples[(i + 1) % samples.length],
    ].some(
      (n) =>
        n &&
        n.widthM !== null &&
        Math.min(Math.abs(n.s - s.s), length - Math.abs(n.s - s.s)) <= 5.01 &&
        Math.abs(n.leftM! - s.leftM!) <= 1.2 + 1e-9 &&
        Math.abs(n.rightM! - s.rightM!) <= 1.2 + 1e-9,
    );
    return support
      ? { ...s, confidence: 0.7, reason: 'adjacent-edge-support' }
      : {
          ...s,
          widthM: null,
          offsetM: null,
          leftM: null,
          rightM: null,
          confidence: 0,
          reason: 'isolated-edge-candidate',
        };
  });
}
