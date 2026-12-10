/** Review-only evidence; never imported by runtime racing or rendering. */
export interface WidthRow {
  startM: number;
  endM: number;
  widthM: number | null;
  offsetM: number | null;
  confidence: number;
  source: 'aerial' | 'aerial-read' | 'reference-lap' | 'owner';
  method?: 'measured' | 'inferred' | 'unknown';
  withhold?: boolean;
  crop?: string;
}
export function mergeRead(
  automatic: WidthRow[],
  visual: WidthRow[],
  reference: WidthRow[],
  owner: WidthRow[],
  length: number,
): WidthRow[] {
  if (!Number.isFinite(length) || length <= 0) throw new Error('invalid lap length');
  const layers = [automatic, visual, reference, owner];
  layers.forEach((rows, i) => {
    let end = 0;
    for (const r of rows) {
      if (
        ![r.startM, r.endM, r.confidence].every(Number.isFinite) ||
        r.startM < end ||
        r.endM <= r.startM ||
        r.endM > length ||
        r.confidence < 0 ||
        r.confidence > 1 ||
        (r.widthM !== null && (!Number.isFinite(r.widthM) || r.widthM <= 0)) ||
        (r.offsetM !== null && !Number.isFinite(r.offsetM)) ||
        r.source !== ['aerial', 'aerial-read', 'reference-lap', 'owner'][i]
      )
        throw new Error('invalid width evidence interval');
      end = r.endM;
    }
  });
  const cuts = [...new Set([0, length, ...layers.flat().flatMap((r) => [r.startM, r.endM])])].sort(
    (a, b) => a - b,
  );
  return cuts.slice(0, -1).map((startM, i) => {
    const [a, v, r, o] = layers.map((rows) =>
      rows.find((x) => x.startM <= startM && x.endM > startM),
    );
    const picked =
      o ?? (v?.withhold || v?.widthM != null ? v : a?.widthM != null ? a : (r ?? v ?? a));
    return {
      ...(picked ?? {
        widthM: null,
        offsetM: null,
        confidence: 0,
        source: 'aerial-read' as const,
        method: 'unknown' as const,
      }),
      startM,
      endM: cuts[i + 1]!,
    };
  });
}
export function readSummary(rows: WidthRow[], length: number) {
  const coverage = { measured: 0, inferred: 0, unknown: 0 };
  for (const r of rows) {
    const kind =
      r.widthM === null || r.source === 'reference-lap'
        ? 'unknown'
        : r.method === 'inferred'
          ? 'inferred'
          : 'measured';
    coverage[kind] += (100 * (r.endM - r.startM)) / length;
  }
  const known = rows
    .filter((r) => r.widthM !== null && r.source !== 'reference-lap')
    .sort((a, b) => a.widthM! - b.widthM! || a.startM - b.startM);
  const total = known.reduce((sum, r) => sum + r.endM - r.startM, 0);
  let cumulative = 0;
  const median = known.find((r) => {
    cumulative += r.endM - r.startM;
    return cumulative >= total / 2;
  });
  return {
    coverage,
    medianWidthM: median?.widthM ?? null,
    minWidthM: known[0]?.widthM ?? null,
    maxWidthM: known.at(-1)?.widthM ?? null,
    narrowest: known[0] ?? null,
    widest: known.find((r) => r.widthM === known.at(-1)?.widthM) ?? null,
  };
}
/** Select narrow runs from resolved evidence, so owner corrections also govern reports. */
export function readPinches(rows: WidthRow[], median: number | null): WidthRow[] {
  return rows.filter(
    (r, i) =>
      r.widthM !== null &&
      r.source !== 'reference-lap' &&
      median !== null &&
      r.widthM <= median - 2 &&
      (i === 0 ||
        rows[i - 1]!.widthM === null ||
        rows[i - 1]!.source === 'reference-lap' ||
        rows[i - 1]!.widthM! > median - 2),
  );
}
