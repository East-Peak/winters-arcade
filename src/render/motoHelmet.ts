import { Lump, type Ring, type V3 } from './lump';
import { shade, rigFor } from './riderRound';

/** Full-face shell, -z forward. Shared by any seated rider; bottom is the collar plane.
 * Retains the moto's established chunky scale. Side profile checked against the Shoei NXR2.
 * Near/far use identical contact rings and silhouette extrema; only facets change.
 */
export function motoHelmet(style: number, far = false): Lump {
  const sc = rigFor(style).head;
  const sides = far ? 8 : 12;
  const white = 0xf2f2f4;
  const dark = 0x0a101b;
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
  // Interpolate the existing chin-to-eye facet: no change to the shell envelope.
  const lowerVisor = sections[1].map((v, i) => v + (sections[2][i]! - v) * (0.07 / 0.085));
  const visorSections: (readonly number[])[] = [lowerVisor, sections[2], sections[3]];
  const point = (s: readonly number[], a: number, proud = 0): V3 => {
    const sin = Math.sin(a);
    return [
      Math.cos(a) * (s[1]! + proud) * sc,
      s[0]! * sc,
      sin * ((sin < 0 ? s[2]! : s[3]!) + proud) * sc,
    ];
  };
  const ring = (s: readonly number[], color: number, recess = false): Ring => ({
    c: [0, s[0]! * sc, 0],
    u: [sc, 0, 0],
    v: [0, 0, sc],
    shape: (a) => {
      // Recess the white backing under the visor rather than enlarging the helmet.
      const inset = recess && (a === 0 || a >= Math.PI) ? 0.007 : 0;
      return [
        Math.cos(a) * (s[1]! - inset),
        Math.sin(a) * ((Math.sin(a) < 0 ? s[2]! : s[3]!) - inset),
      ];
    },
    color,
  });
  // Start at the rim so the first loft step has vertical progress: a coplanar
  // cap-first step cannot determine outward winding in Lump.loft.
  lump.loft(
    [
      ring(sections[0], 0x1c1d22),
      ring([0, 0.078, 0.078, 0.078], 0x1c1d22),
      ring([0, 0, 0, 0], 0x1c1d22),
    ],
    sides,
  );
  lump.loft(
    [sections[0], sections[1], ...visorSections, sections[4], sections[5]].map((s) =>
      ring(s, shade(white, 0.9 + s[0]! * 0.37), visorSections.includes(s)),
    ),
    sides,
  );
  // Keep the original outer extent; the recessed backing gives the smoked lens a clear lip.
  const cols = sides / 2;
  lump.patch(
    visorSections.map((s) =>
      Array.from({ length: cols + 1 }, (_, i) => point(s, Math.PI + (i * Math.PI) / cols, 0.001)),
    ),
    () => dark,
    [0, 0, -1],
  );
  // A narrow vent sits proud of the unchanged white chin bar, below the lens.
  lump.patch(
    [0.085, 0.1].map((y) => {
      const s = sections[1].map((v, i) => v + (sections[2][i]! - v) * ((y - 0.065) / 0.085));
      return [(4 * Math.PI) / 3, (3 * Math.PI) / 2, (5 * Math.PI) / 3].map((a) =>
        point(s, a, 0.005),
      );
    }),
    () => 0x151820,
    [0, 0, -1],
  );
  return lump;
}
