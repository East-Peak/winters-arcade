interface Point {
  readonly x: number;
  readonly z: number;
}
type Segment = readonly [Point, Point];
const CELL = 10;
const RESOLUTION = 0.1;
const distance = (p: Point, [a, b]: Segment) => {
  const dx = b.x - a.x,
    dz = b.z - a.z;
  const t = Math.max(
    0,
    Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz) || 0),
  );
  return Math.hypot(p.x - a.x - t * dx, p.z - a.z - t * dz);
};
function directed(from: readonly Point[], to: readonly Point[]): number {
  const grid = new Map<string, Segment[]>();
  for (let i = 1; i < to.length; i++) {
    const a = to[i - 1]!,
      b = to[i]!;
    for (
      let x = Math.floor(Math.min(a.x, b.x) / CELL);
      x <= Math.floor(Math.max(a.x, b.x) / CELL);
      x++
    )
      for (
        let z = Math.floor(Math.min(a.z, b.z) / CELL);
        z <= Math.floor(Math.max(a.z, b.z) / CELL);
        z++
      ) {
        const key = `${x},${z}`;
        const segments = grid.get(key) ?? [];
        segments.push([a, b]);
        grid.set(key, segments);
      }
  }
  let maximum = 0;
  for (let i = 1; i < from.length; i++) {
    const a = from[i - 1]!,
      b = from[i]!;
    const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / RESOLUTION));
    for (let j = 0; j <= steps; j++) {
      const p = { x: a.x + ((b.x - a.x) * j) / steps, z: a.z + ((b.z - a.z) * j) / steps };
      const x = Math.floor(p.x / CELL),
        z = Math.floor(p.z / CELL);
      let nearest = Infinity;
      for (let ring = 0; ; ring++) {
        for (let dx = -ring; dx <= ring; dx++)
          for (let dz = -ring; dz <= ring; dz++) {
            if (Math.max(Math.abs(dx), Math.abs(dz)) !== ring) continue;
            for (const segment of grid.get(`${x + dx},${z + dz}`) ?? [])
              nearest = Math.min(nearest, distance(p, segment));
          }
        // Every unvisited cell is at least this far from a point in the central cell.
        if (nearest <= ring * CELL) break;
      }
      maximum = Math.max(maximum, nearest);
    }
  }
  return maximum;
}
/** Bidirectional nearest-centerline distance, not distance between equal race-meter anchors.
 * Sampling each source segment every <=0.1m gives a rigorous +0.05m bound (distance is 1-Lipschitz).
 */
export function centerlineDeviation(before: readonly Point[], after: readonly Point[]) {
  if (before.length < 2 || after.length < 2) throw new RangeError('centerline needs two points');
  const measured = Math.max(directed(before, after), directed(after, before));
  return { measured, upperBound: measured + RESOLUTION / 2 };
}
