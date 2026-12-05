/**
 * Which riders are drawn in full (the near model: some 5,400 triangles in two dozen draw calls) and
 * which as the far model (`riderFar.ts`: a few hundred triangles, every far rider in one draw call).
 * Pure: the scene gives each rider a score from the camera and gets back who is near.
 */
export const RIDER_LOD = {
  /** Past this far from the camera a rider is drawn as the far model, metres. */
  farAt: 45,
  /** The band about it in which a rider keeps what it has, so it never flip-flops. */
  band: 10,
  /** A field bigger than this draws only its nearest few in full: the frame's draw calls are budgeted. */
  capFrom: 6,
  /** How many of a big field are drawn in full (and one more may keep it, in the band). */
  cap: 5,
  /** A rider behind the camera scores this many metres further for each metre behind it. */
  behind: 3,
} as const;

/** How many riders of a field of `count` may be drawn in full at once (one more may linger in the band). */
export function nearCap(count: number): number {
  return count <= RIDER_LOD.capFrom ? count : RIDER_LOD.cap;
}

/**
 * What a rider is ranked by: its distance from the camera, and for a rider behind the camera
 * (`ahead`, metres along the camera's view, is negative) more, since it cannot be seen until it
 * comes past. The player scores nothing: always first, always drawn in full.
 */
export function lodScore(distance: number, ahead: number, isPlayer = false): number {
  // The player is what the picture is of. (On the chase camera the riders behind the player are
  // nearer the camera than the player is.)
  if (isPlayer) return 0;
  return distance + RIDER_LOD.behind * Math.max(0, -ahead);
}

/**
 * Who is drawn in full this frame, given who was and each rider's score. A rider goes far when it
 * is beyond the far distance and half the band, or ranked beyond the cap and one; it comes near
 * when it is inside the far distance by half the band and ranked inside the cap; in between (the
 * distance band, or the one rank past the cap) it keeps what it had. So no more than `cap + 1`
 * are ever near, and a rider at an edge does not flicker.
 */
export function nextNear(
  was: readonly boolean[],
  score: readonly number[],
  cap: number,
): boolean[] {
  const half = RIDER_LOD.band / 2;
  // Ranked nearest first; level riders by their place in the list as seen from the nearer end,
  // so the answer does not depend on the order the riders are listed in.
  const order = score.map((_, i) => i).sort((a, b) => score[a]! - score[b]! || a - b);
  const rank: number[] = [];
  order.forEach((i, r) => (rank[i] = r));
  return score.map((d, i) => {
    const r = rank[i]!;
    if (d > RIDER_LOD.farAt + half || r > cap) return false;
    if (d < RIDER_LOD.farAt - half && r < cap) return true;
    return was[i] ?? true;
  });
}
