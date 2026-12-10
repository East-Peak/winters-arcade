import { setbackAt } from './widthPlacement';
import { toWorld } from '../track/query';
import type { Track } from '../track/types';

/** Shared by the banner mesh and sidewalk occupancy; posts are world-axis-aligned. */
export const ARCH_POST = { lateral: 4.6, width: 0.3, height: 5.2 } as const;
export const archPosts = (track: Track, s: number) =>
  [-1, 1].map((side) => ({
    ...toWorld(track, s, setbackAt(track, s, side * ARCH_POST.lateral)),
    side,
  }));
