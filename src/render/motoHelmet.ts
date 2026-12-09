import { Lump, type Ring, type V3 } from './lump';
import { shade } from './riderRound';

/** Full-face shell, -z forward. Shared by any seated rider; bottom is the collar plane.
 * Retains the moto's established chunky scale. Side profile checked against the Shoei NXR2.
 * Near/far use identical contact rings and silhouette extrema; only facets change.
 */
export function motoHelmet(style: number, far = false): Lump {
  const sc = 1.1 * (1 + 0.2 * style);
  const sides = far ? 8 : 12;
  const white = 0xf2f2f4;
  const dark = 0x0c0c10;
  const lump = new Lump();
  // y, half-width, front depth, rear depth. The projecting low chin and tucked-in
  // visor break the ball silhouette; the back narrows toward its lower rim.
  const sections = [
    [0.025, 0.078, 0.145, 0.085],
    [0.065, 0.105, 0.18, 0.11],
    [0.15, 0.1175, 0.155, 0.125],
    [0.22, 0.112, 0.145, 0.12],
    [0.255, 0.075, 0.09, 0.085],
    [0.27, 0, 0, 0],
  ] as const;
  const point = (s: readonly number[], a: number, proud = 0): V3 => {
    const sin = Math.sin(a);
    return [
      Math.cos(a) * (s[1]! + proud) * sc,
      s[0]! * sc,
      sin * ((sin < 0 ? s[2]! : s[3]!) + proud) * sc,
    ];
  };
  const ring = (s: readonly number[], color: number): Ring => ({
    c: [0, s[0]! * sc, 0],
    u: [sc, 0, 0],
    v: [0, 0, sc],
    shape: (a) => [Math.cos(a) * s[1]!, Math.sin(a) * (Math.sin(a) < 0 ? s[2]! : s[3]!)],
    color,
  });
  // Flat neck roll meets the jacket collar exactly, and joins the shell at its rim.
  lump.loft(
    [
      ring([0, 0, 0, 0], 0x1c1d22),
      ring([0, 0.078, 0.078, 0.078], 0x1c1d22),
      ring(sections[0], 0x1c1d22),
    ],
    sides,
  );
  lump.loft(
    sections.map((s) => ring(s, shade(white, 0.9 + s[0] * 0.37))),
    sides,
  );
  // The panel follows exactly the shell's facet edges, offset 1 mm to avoid z fighting.
  const cols = sides / 2;
  lump.patch(
    [sections[2], sections[3]].map((s) =>
      Array.from({ length: cols + 1 }, (_, i) => point(s, Math.PI + (i * Math.PI) / cols, 0.001)),
    ),
    () => dark,
    [0, 0, -1],
  );
  return lump;
}
