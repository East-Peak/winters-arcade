import { nth, panel, PropBuilder, ribbon, slab } from './propKit';
import type { PropSpec } from './propHarness';
import { PROP } from './propPalette';

/** Fence runs extend along +z from the origin; the road-facing side is +x. */

/** Meters between posts on a wire fence. */
const WIRE_BAY = 3;
const RAIL_BAY = 2.4;
/** One bay of W-beam guardrail: 12 ft 6 in. */
export const GUARDRAIL_BAY = 3.81;

/** Post positions along z: every `bay` meters, plus the end of a short last bay. */
function postStations(length: number, bay: number): number[] {
  const out: number[] = [];
  for (let z = 0; z < length - 1e-6; z += bay) out.push(z);
  out.push(length);
  return out;
}

/** A wire-on-wood-post fence: posts every 3 m, three strands of wire. */
export function fenceWire(b: PropBuilder, length: number): void {
  const stations = postStations(length, WIRE_BAY);
  for (const z of stations)
    slab(b, [-0.05, 0, z - 0.05], [0.05, 1.2, z + 0.05], PROP.postWeathered, true);
  for (let i = 0; i + 1 < stations.length; i++) {
    for (const y of [0.45, 0.8, 1.15]) {
      ribbon(b, [0.052, y, nth(stations, i)], [0.052, y, nth(stations, i + 1)], 0.05, PROP.wire);
    }
  }
}

/** A wooden post-and-rail fence: posts every 2.4 m, two flat rails. */
export function fenceRail(b: PropBuilder, length: number): void {
  const stations = postStations(length, RAIL_BAY);
  for (const z of stations)
    slab(b, [-0.06, 0, z - 0.06], [0.06, 1.3, z + 0.06], PROP.postWood, true);
  for (let i = 0; i + 1 < stations.length; i++) {
    for (const y of [0.6, 1.05]) {
      ribbon(
        b,
        [0.062, y, nth(stations, i)],
        [0.062, y, nth(stations, i + 1)],
        0.14,
        PROP.postWeathered,
      );
    }
  }
}

/** A galvanized pipe farm gate between two posts `width` meters apart (center to center), in the x-y plane. */
export function pipeGate(b: PropBuilder, width = 3.6): void {
  const half = width / 2;
  for (const x of [-half, half]) {
    slab(b, [x - 0.075, 0, -0.075], [x + 0.075, 1.6, 0.075], PROP.postWeathered, true);
  }
  const inner = half - 0.075;
  for (const y of [0.25, 0.75, 1.3]) {
    ribbon(b, [-inner, y, 0.08], [inner, y, 0.08], 0.07, PROP.galvanized);
  }
  for (const x of [-inner + 0.05, inner - 0.05]) {
    ribbon(b, [x, 0.25, 0.08], [x, 1.3, 0.08], 0.07, PROP.galvanized);
  }
  ribbon(b, [-inner + 0.05, 0.25, 0.08], [inner - 0.05, 1.3, 0.08], 0.06, PROP.galvanized);
}

/** W-beam guardrail on steel posts every 3.81 m, with a reflector on the road side of each post. */
export function guardrail(b: PropBuilder, bays: number): void {
  const length = bays * GUARDRAIL_BAY;
  for (let i = 0; i <= bays; i++) {
    const z = i * GUARDRAIL_BAY;
    slab(b, [-0.075, 0, z - 0.075], [0.075, 0.85, z + 0.075], PROP.steelDark, true);
  }
  const section = [
    [0.11, 0.55],
    [0.17, 0.59],
    [0.17, 0.64],
    [0.1, 0.7],
    [0.17, 0.76],
    [0.17, 0.81],
    [0.11, 0.85],
  ];
  for (let i = 1; i < section.length; i++) {
    const [x0, y0] = section[i - 1]!,
      [x1, y1] = section[i]!;
    b.quad([x0!, y0!, 0], [x1!, y1!, 0], [x1!, y1!, length], [x0!, y0!, length], PROP.galvanized);
    b.quad([x0!, y0!, length], [x1!, y1!, length], [x1!, y1!, 0], [x0!, y0!, 0], PROP.galvanized);
  }
  for (const z of [0, length])
    slab(b, [0.08, 0.54, z - 0.035], [0.18, 0.86, z + 0.035], PROP.galvanized, true);
  for (let i = 0; i <= bays; i++) {
    const z = i * GUARDRAIL_BAY;
    b.quad(
      [0.152, 0.65, z + 0.05],
      [0.152, 0.65, z - 0.05],
      [0.152, 0.75, z - 0.05],
      [0.152, 0.75, z + 0.05],
      PROP.reflector,
    );
  }
}

/** Steel crowd barrier: 2.5 m panels on flat feet, a top rail along the run. */
export function crowdBarrier(b: PropBuilder, panels: number): void {
  const bay = 2.5;
  for (let i = 0; i <= panels; i++) {
    const z = i * bay;
    slab(b, [-0.25, 0, z - 0.04], [0.25, 0.06, z + 0.04], PROP.steelDark, true);
  }
  for (let i = 0; i < panels; i++) {
    const z0 = i * bay;
    slab(b, [-0.015, 0.2, z0 + 0.05], [0.015, 1.0, z0 + bay - 0.05], PROP.signWhite, true);
    slab(b, [-0.03, 1.0, z0], [0.03, 1.1, z0 + bay], PROP.steelDark, true);
    panel(b, 'right', z0 + 0.05, z0 + bay - 0.05, 0.5, 0.75, 0.016, PROP.signRed);
    panel(b, 'left', z0 + 0.05, z0 + bay - 0.05, 0.5, 0.75, -0.016, PROP.signRed);
  }
}

/**
 * A road-closed barrier across a road's end: two striped boards on trestle legs, `width` metres wide (the
 * road's own), red and white, no lettering, `k` times the height of a real one (the riders' scale). Its front
 * faces +z; the boards run along x.
 */
export function roadClosedBarrier(b: PropBuilder, width = 6.4, k = 1): void {
  const legAt = width / 2 - 0.3;
  for (const x of [-legAt, legAt]) {
    for (const z of [-0.2 * k, 0.2 * k])
      b.box([x, 0.55 * k, z], [0.1 * k, 1.1 * k, 0.1 * k], PROP.steelDark);
  }
  const pitch = 0.8 * k;
  const stripes = Math.max(2, Math.round(width / pitch));
  const step = width / stripes;
  for (const [y0, y1] of [
    [0.5 * k, 0.75 * k],
    [0.85 * k, 1.1 * k],
  ] as const) {
    b.box([0, (y0 + y1) / 2, 0], [width, y1 - y0, 0.06 * k], PROP.signWhite);
    // Red stripes across the face, half of every pitch.
    for (let n = 0; n < stripes; n++) {
      const x0 = -width / 2 + n * step;
      for (const z of [0.031 * k, -0.031 * k]) {
        const flip = z < 0;
        const [a, c] = [
          [x0, y0, z],
          [x0 + step / 2, y1, z],
        ] as const;
        if (flip)
          b.quad([a[0], c[1], z], [c[0], c[1], z], [c[0], a[1], z], [a[0], a[1], z], PROP.signRed);
        else
          b.quad([a[0], a[1], z], [c[0], a[1], z], [c[0], c[1], z], [a[0], c[1], z], PROP.signRed);
      }
    }
  }
}

const family = 'fence';
export const fenceProps: PropSpec[] = [
  { id: 'fenceWire', family, budget: 100, size: [0.1, 1.2, 9.1], build: (b) => fenceWire(b, 9) },
  { id: 'fenceRail', family, budget: 80, size: [0.12, 1.3, 7.32], build: (b) => fenceRail(b, 7.2) },
  { id: 'pipeGate', family, budget: 50, size: [3.75, 1.6, 0.16], build: (b) => pipeGate(b, 3.6) },
  {
    id: 'guardrail',
    family,
    budget: 92,
    size: [0.255, 0.86, 11.58],
    build: (b) => guardrail(b, 3),
  },
  {
    id: 'roadClosedBarrier',
    family,
    budget: 260,
    size: [6.4, 1.1, 0.5],
    build: (b) => roadClosedBarrier(b),
  },
  {
    id: 'crowdBarrier',
    family,
    budget: 80,
    size: [0.5, 1.1, 5.08],
    build: (b) => crowdBarrier(b, 2),
  },
];
