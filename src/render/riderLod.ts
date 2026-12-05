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
  /** How many of a big field come to be drawn in full: the nearest four in sight. */
  cap: 4,
  /**
   * How many places past the cap a rider drawn in full keeps it. So at most six are in full (what
   * the frame's draw calls allow), and a rider must lose three places to go far: one place of
   * keeping was not enough for the scramble off a start grid of twenty.
   */
  keep: 2,
  /** A rider out of the camera's sight scores this many metres further away than it is. */
  unseen: 1000,
  /**
   * A rider counts as in sight while a ball about its middle touches the picture, metres: one that
   * just holds rider and bike for a far rider, a bigger one for a rider drawn in full.
   */
  sightRadius: 1.8,
  sightKeep: 3.2,
} as const;

/** How many riders of a field of `count` come to be drawn in full (`keep` more may stay so). */
export function nearCap(count: number): number {
  return count <= RIDER_LOD.capFrom ? count : RIDER_LOD.cap;
}

/**
 * What a rider is ranked by: its distance from the camera, and for a rider the camera cannot see
 * (out of the picture: under the chase camera, behind it, off to the side) far more, so the few
 * places drawn in full all go to riders on screen. The player scores nothing: always first, always
 * drawn in full.
 */
export function lodScore(distance: number, inView: boolean, isPlayer = false): number {
  // The player is what the picture is of. (On the chase camera the riders behind the player are
  // nearer the camera than the player is.)
  if (isPlayer) return 0;
  return inView ? distance : distance + RIDER_LOD.unseen;
}

/**
 * Who is drawn in full this frame, given who was and each rider's score. A rider goes far when it
 * is beyond the far distance and half the band, or ranked `keep` places beyond the cap (or out of sight); it comes near
 * when it is inside the far distance by half the band and ranked inside the cap; in between (the
 * distance band, or the `keep` ranks past the cap) it keeps what it had. So no more than `cap + keep`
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
    if (d > RIDER_LOD.farAt + half || r >= cap + RIDER_LOD.keep) return false;
    if (d < RIDER_LOD.farAt - half && r < cap) return true;
    return was[i] ?? true;
  });
}

/**
 * The ball a rider is judged in sight by. A rider drawn in full keeps a bigger one, so a rider at
 * the very edge of the picture (the row beside the player, at the bottom of the chase camera's
 * view) does not go back and forth as it drifts in and out.
 */
export function sightRadius(wasNear: boolean): number {
  return wasNear ? RIDER_LOD.sightKeep : RIDER_LOD.sightRadius;
}
