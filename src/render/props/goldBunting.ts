import type { Track } from '../../track/types';
import { toWorld } from '../../track/query';
import { setbackAt } from '../widthPlacement';
import { ARCH_POST } from '../archPosts';
import type { MeshBuilder, Vec3 } from '../meshBuilder';
/** Plain festival bunting, deliberately no event name or signboard. */
export function goldBunting(b: MeshBuilder, halfWidth: number, at: (p: Vec3) => Vec3 = (p) => p) {
  const y = (x: number) => 5.2 - 0.4 * (1 - (x / halfWidth) ** 2);
  const n = Math.ceil((halfWidth * 2) / 0.7);
  for (let i = 0; i < n; i++) {
    const x = -halfWidth + (i * 2 * halfWidth) / n;
    const next = -halfWidth + ((i + 1) * 2 * halfWidth) / n;
    b.quad(
      at([x, y(x), -0.02]),
      at([next, y(next), -0.02]),
      at([next, y(next), 0.02]),
      at([x, y(x), 0.02]),
      0x59432d,
    );
    const a = [x + 0.05, y(x) - 0.03, 0] as const;
    const c = [next - 0.05, y(next) - 0.03, 0] as const;
    const tip = [(x + next) / 2, (y(x) + y(next)) / 2 - 0.65, 0] as const;
    const color = i % 2 ? 0x292c2b : 0xffc83d;
    b.tri(at(a), at(tip), at(c), color);
    b.tri(at(c), at(tip), at(a), color);
  }
}

export function goldFinishBunting(b: MeshBuilder, track: Track, s: number) {
  const half = Math.abs(setbackAt(track, s, ARCH_POST.lateral));
  goldBunting(b, half, ([x, y, z]) => {
    const p = toWorld(track, s - z, x);
    return [p.x, p.y + y, p.z];
  });
}
