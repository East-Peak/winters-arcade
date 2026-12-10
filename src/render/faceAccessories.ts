import { Color } from 'three';
import { Lump, type V3 } from './lump';
import { LENS_TINTS, type FacialHair, type GlassesStyle } from './riderAppearance';

/** All accessories use head-local meters. Their outer temples meet the helmet strap line. */
export function eyewear(
  style: GlassesStyle,
  frame: number,
  lens: number,
  coarse = false,
  lensRows = 8,
): Lump {
  const m = new Lump();
  const tint = LENS_TINTS[lens]!;
  const point = (x: number, y: number): V3 => [x, y, -0.105 + 0.054 * (Math.abs(x) / 0.08) ** 2];
  if (coarse) {
    // Fixed, nondegenerate topology for the shared far buffer; bare eyes tuck inside the skull.
    const y = style === 'none' ? -0.01 : 0.045;
    return m.patch(
      [y, y - 0.03].map((v) =>
        [-0.074, 0, 0.074].map((x) => {
          const p = point(x, v);
          if (style === 'none') p[2] += 0.04;
          return p;
        }),
      ),
      () => tint.top,
      [0, 0, -1],
    );
  }
  if (style === 'none') return m;
  const strip = (
    xs: number[],
    top: (x: number) => number,
    bottom: (x: number) => number,
    color: number,
  ) =>
    m.patch(
      [xs.map((x) => point(x, top(x))), xs.map((x) => point(x, bottom(x)))],
      () => color,
      [0, 0, -1],
    );
  const paired = style === 'sport' || style === 'retro';
  for (const side of paired ? [-1, 1] : [1]) {
    const xs = paired
      ? [0.009, 0.025, 0.055, 0.077].map((x) => side * x).sort((a, b) => a - b)
      : [-0.08, -0.055, -0.025, 0, 0.025, 0.055, 0.08];
    const top = (x: number) =>
      style === 'retro' ? 0.048 : 0.051 - 0.008 * (Math.abs(x) / 0.08) ** 2;
    const bottom = (x: number) =>
      style === 'shield'
        ? -0.003 + 0.017 * Math.exp(-((x / 0.018) ** 2))
        : style === 'rimless'
          ? 0.005 + 0.01 * Math.exp(-((x / 0.018) ** 2))
          : style === 'retro'
            ? 0.005
            : 0.015;
    const rows = Array.from({ length: lensRows + 1 }, (_, r) =>
      xs.map((x) => point(x, top(x) + ((bottom(x) - top(x)) * r) / lensRows)),
    );
    if (lensRows === 1) m.patch(rows, () => tint.top, [0, 0, -1]);
    else
      m.surface(
        rows,
        (r) => new Color(tint.top).lerp(new Color(tint.bottom), r / lensRows).getHex(),
        [0, 0, -1],
      );
    if (style !== 'rimless') strip(xs, (x) => top(x) + 0.005, top, frame);
    if (style === 'retro' || style === 'shield') strip(xs, bottom, (x) => bottom(x) - 0.004, frame);
    if (style === 'retro')
      for (const x of [xs[0]!, xs[xs.length - 1]!])
        strip([x - 0.002, x + 0.002], top, bottom, frame);
  }
  // A short bridge above the nose, visible even on the rimless shield.
  strip(
    [-0.013, 0, 0.013],
    () => 0.033,
    () => 0.038,
    frame,
  );
  for (const side of [-1, 1])
    m.patch(
      [
        [
          [side * 0.077, 0.044, -0.055],
          [side * 0.082, 0.034, 0.018],
        ],
        [
          [side * 0.077, 0.038, -0.055],
          [side * 0.082, 0.028, 0.018],
        ],
      ],
      () => frame,
      [side, 0, 0],
    );
  return m;
}

/** Chevron and curled tips project off the upper lip, below every lens and inside both straps. */
export function mustache(kind: FacialHair, color: number, coarse = false): Lump {
  const m = new Lump();
  const visible = kind === 'chevron' || kind === 'handlebar';
  if (!visible && !coarse) return m;
  // Keep hair hue, but deepen blond/gray upper-lip hair so it reads at race scale.
  const pigment = new Color(color);
  const peak = Math.max(pigment.r, pigment.g, pigment.b);
  if (peak > 0.13) pigment.multiplyScalar(0.128 / peak);
  const ink = pigment.getHex();
  const xs = coarse ? [-0.043, 0, 0.043] : [-0.046, -0.034, -0.016, 0, 0.016, 0.034, 0.046];
  const point = (x: number, lower: boolean): V3 => {
    const u = Math.abs(x) / 0.046;
    const curl = kind === 'handlebar' && u > 0.72 ? (u - 0.72) * 0.055 : 0;
    const top = -0.031 - 0.016 * u + curl;
    return [x, top - (lower ? 0.018 : 0), (visible ? -0.11 : -0.055) + 0.023 * u * u];
  };
  return m.patch(
    [xs.map((x) => point(x, false)), xs.map((x) => point(x, true))],
    () => ink,
    [0, 0, -1],
  );
}
