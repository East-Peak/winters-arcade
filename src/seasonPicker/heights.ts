export interface OutlineScale {
  readonly pixelsPerMeter: number;
  readonly floorPx: number;
}

function nonnegative(value: number): void {
  if (!Number.isFinite(value) || value < 0)
    throw new RangeError('Expected a finite nonnegative height');
}

/** The index's global maximum sets the scale for every outline. */
export function outlineScale(
  index: { readonly maxHeightM: number },
  targetPx: number,
  floorPx: number,
): OutlineScale {
  [index.maxHeightM, targetPx, floorPx].forEach(nonnegative);
  if (targetPx === 0 || floorPx > targetPx) throw new RangeError('Invalid target or floor');
  return { pixelsPerMeter: index.maxHeightM === 0 ? 0 : targetPx / index.maxHeightM, floorPx };
}

/** Apply the same scale to each elevation, with a minimum visible ribbon height. */
export function outlineHeight(heightM: number, scale: OutlineScale): number {
  [heightM, scale.pixelsPerMeter, scale.floorPx].forEach(nonnegative);
  return Math.max(scale.floorPx, heightM * scale.pixelsPerMeter);
}
