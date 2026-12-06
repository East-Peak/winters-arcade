import type { RiderProfile } from '../game/roster';

/**
 * The lab's own switches, in one place so a league run can vary them (`--set LAB.…`). None of this
 * is the game: it is how the lab's scripted riders ride, and one what-if about a course. The frozen
 * balance targets are measured with the shipped values; the goldens ride their own recorded players
 * and read none of this. One value is not the lab as it always was: `expertTiming`, since the cup rule.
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
  /**
   * When the attacker style lights its boosts: the first at `attackFirst` seconds, then one every
   * `attackGap` seconds while it holds more than `attackSave` (those it keeps for the sprint).
   */
  attackFirst: 10,
  attackGap: 8,
  attackSave: 0,
  /**
   * Where the attacker style rides. Above 0: until this many metres from the line it sits on the
   * wheels (never comes round one) and lights a boost only when it holds the carry limit, so no
   * cup is wasted; then it goes, on the timetable above.
   */
  attackSitUntil: 0,
  /** The rider the attacker style is built on: 0 the competent, 1 the expert. */
  attackSkill: 0,
  /** 1: it pushes whenever its Legs are above `attackerReserve`. 0: it pushes as its rider would. */
  attackPush: 1,
  /**
   * The expert persona taught the late attack an attacker search found: it holds every boost until
   * 1,100 m from the line, then lights one every 4 s. 1, as shipped: on the slice only (it is a
   * slice timing, and poor on the full lap). 2: on every course. 0: nowhere, the expert as it was
   * before the cup rule.
   */
  expertTiming: 1,
  /**
   * A what-if: the slice ridden with the full lap's tactics (`tactics` 1: the riders care about a
   * move, chase, bridge, block and hesitate, in their alliances). `care` and `willing` scale each
   * rider's own numbers (how big a gap before it cares, how likely it is to work, never above 1);
   * `allies` 0 rides it without alliances. Off as shipped, and then none of it is read.
   */
  slice: { tactics: 0, care: 1, willing: 1, allies: 1 },
};

/** Does the expert ride this course with the late attack? */
export function lateAttack(course: string): boolean {
  return LAB.expertTiming === 2 || (LAB.expertTiming === 1 && course === 'slice');
}

/** A ramps rider that has stopped pushing starts again above this. */
export function pushRestart(): number {
  return Math.max(0.35, LAB.reserve + 0.15);
}

/** Is this course ridden with tactics switched on by the lab? Only the slice, only when asked. */
export function labTactics(course: string): boolean {
  return course === 'slice' && LAB.slice.tactics === 1;
}

/** The slice's field under the what-if: each rider's tactics scaled, alliances kept or dropped. */
export function sliceField(roster: RiderProfile[]): RiderProfile[] {
  const { care, willing, allies } = LAB.slice;
  return roster.map(({ ally, tactics, ...rest }) => ({
    ...rest,
    ...(allies === 1 && ally !== undefined && { ally }),
    ...(tactics && {
      tactics: {
        ...tactics,
        care: tactics.care * care,
        willing: Math.min(1, tactics.willing * willing),
      },
    }),
  }));
}
