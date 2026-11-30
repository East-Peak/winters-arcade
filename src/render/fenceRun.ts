import type { PropBuilder } from './props/propKit';

/** Posts stand this far apart, metres. */
export const POST_GAP = 4.5;
const POST_HEIGHT = 1.2;
const WIRES = [0.45, 0.8, 1.15] as const;

/**
 * A wire fence `length` m long, running along +z from the origin: a post every 4.5 m and three
 * strands, each strand one long quad (seen from both sides). About 3.5 triangles a metre where the
 * library's 9 m panel costs 11.
 */
export function addFenceRun(b: PropBuilder, length: number): void {
  const posts = Math.max(1, Math.round(length / POST_GAP));
  const gap = length / posts;
  for (let i = 0; i <= posts; i++) {
    b.cone([0, 0, i * gap], 0.07, 0.05, POST_HEIGHT, 4, 0xa08f74);
  }
  for (const y of WIRES) {
    const lo = y - 0.02;
    const hi = y + 0.02;
    b.quad([0.06, lo, 0], [0.06, hi, 0], [0.06, hi, length], [0.06, lo, length], 0x3a3a3a);
    b.quad([0.06, lo, length], [0.06, hi, length], [0.06, hi, 0], [0.06, lo, 0], 0x3a3a3a);
  }
}
