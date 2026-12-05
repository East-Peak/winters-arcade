/**
 * How the lab's skilled riders spend their Legs, in one place so a league run can vary it
 * (`--set LAB.…`). Shipped values are the riders as they always rode; the frozen balance targets
 * and the goldens are measured with these and nothing here changes them.
 */
export const LAB = {
  /**
   * The Legs a ramps rider (competent, expert, the honest style) keeps: it stops pushing a ramp at
   * this and starts again 0.15 above it, never below 0.35. Under a rule where empty Legs cost
   * power, a rider who knows the rule keeps more.
   */
  reserve: 0.08,
  /** The same for the attacker style, which pushes whenever it has more Legs than this. */
  attackerReserve: 0.1,
};

/** A ramps rider that has stopped pushing starts again above this. */
export function pushRestart(): number {
  return Math.max(0.35, LAB.reserve + 0.15);
}
