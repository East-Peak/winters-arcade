import type { WidthRoute } from './roadWidth';

export interface AerialWidthEvidence {
  schema: 1;
  route: WidthRoute;
  status: 'review-required';
  resolved: {
    startM: number;
    endM: number;
    widthM: number | null;
    offsetM: number | null;
    confidence: number;
    source: 'aerial' | 'aerial-read' | 'reference-lap' | 'owner';
    method?: 'measured' | 'inferred' | 'unknown';
    withhold?: boolean;
    crop?: string;
  }[];
  alignmentFindings?: { startM: number; endM: number; notes: string }[];
  [key: string]: unknown;
}

/** Decode evidence without promoting it. Preserve gaps, withholding, unknown offsets and raw
 * provenance; the separate approved adoption stage reconciles endpoints and bounds tapers. */
export function readAerialWidthEvidence(input: unknown, route: WidthRoute): AerialWidthEvidence {
  const data = input as AerialWidthEvidence;
  if (
    !data ||
    data.schema !== 1 ||
    data.status !== 'review-required' ||
    !Array.isArray(data.resolved)
  )
    throw new Error('aerial width: review schema');
  for (const key of ['id', 'sha256', 'frameSha256', 'direction', 'startAnchor', 'lengthM'] as const)
    if (data.route?.[key] !== route[key]) throw new Error(`aerial width: route ${key}`);
  if (
    data.alignmentFindings !== undefined &&
    (!Array.isArray(data.alignmentFindings) ||
      data.alignmentFindings.some(
        (r) =>
          !Number.isFinite(r.startM) ||
          !Number.isFinite(r.endM) ||
          r.startM < 0 ||
          r.endM <= r.startM ||
          r.endM > route.lengthM,
      ))
  )
    throw new Error('aerial width: invalid alignment finding');
  let end = 0;
  for (const r of data.resolved) {
    if (
      !Number.isFinite(r.startM) ||
      !Number.isFinite(r.endM) ||
      r.startM < end ||
      r.endM <= r.startM ||
      r.endM > route.lengthM ||
      (r.widthM !== null && (!Number.isFinite(r.widthM) || r.widthM <= 0)) ||
      (r.offsetM !== null && !Number.isFinite(r.offsetM)) ||
      !Number.isFinite(r.confidence) ||
      r.confidence < 0 ||
      r.confidence > 1 ||
      !['aerial', 'aerial-read', 'reference-lap', 'owner'].includes(r.source)
    )
      throw new Error('aerial width: invalid interval');
    end = r.endM;
  }
  return structuredClone(data);
}
