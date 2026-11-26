/**
 * The AI policy's numbers, in one place so the balance lab can vary them (`--set AI.…`).
 * Metres, seconds and steer-per-metre as noted.
 */
export const AI = {
  /** AI riders keep to the legal lane: they never give the ref a reason. */
  laneMin: 0.7,
  /** Round 3: 3.3 (was 2.9), still on the tarmac (the edge is 3.5): room to pass a wheel on the feed side. */
  laneMax: 3.3,
  /** Looks for a wheel to follow this far up the road. */
  wheelRange: 10,
  /** Starts moving across for a bottle this far before the hand-up (round 3: 130, was 100). */
  bottleApproach: 130,
  /**
   * Round 3: 3.0 (was 2.8), well inside the soigneurs' side (the window opens at 1.8 m). Not
   * further out: at 3.2 the bunch leaves the middle lane so clear that the lab's masher and
   * cup-hunter win four times as often (info rows), a step between 2.9 and 3.0 of the same kind.
   */
  bottleLane: 3.0,
  /** Decides whether to come past a wheel when this close behind it… */
  passRange: 3.6,
  /** …from further back when the wheel is the player's… */
  playerPassRange: 9,
  /**
   * …and rides this far to one side of it to do so. Round 3: 0.65 m (round 2: 0.8, round 1:
   * 1.1). Over 150 varied rosters at 0.8 one bottle-taker in twenty ended inside the hand-up's
   * 1.8 m edge (at 0.9 one in eight, at 1.0 one in three): passing a wheel that is already on
   * the feed side leaves too little lane. Round 2's fit was a cliff edge that only the default
   * roster could not see (src/lab/feed.test.ts now rides varied ones). With 0.65, a lane up to
   * 3.3 m, the bottle lane at 3.0 m and 130 m of approach, the neighbours (passRoom 0.6 to 0.7,
   * laneMax 3.1 to 3.5, bottle lane 2.9 to 3.2, approach 110 m and more) stay near or above
   * 98 % (a casual player, a rolling roadblock, is the hardest case at about 98 %). What no
   * number fixes: a wheel between 1.8 and 2.45 m is passed on the inside, off the feed side.
   * A narrower pass is a closer one, but the lab finds no more riders truly stuck.
   */
  passRoom: 0.65,
  /** Wheel-followers take a turn coming through for this long in every rotation. */
  rotation: { period: 12, turn: 3.5, stagger: 2.3 },
  steerGain: 1.4,
  /** AI riders go for a pick-up this far ahead (m) if it is no further than this to one side (m). */
  cupRange: 30,
  cupReach: 1.1,
  /**
   * Braking for a slower wheel in the rider's line: the hardest an AI rider brakes (m/s²; a road
   * bike on dry tarmac stops at 6 to 8) and how far up the road it looks (m). 40 m is what it takes
   * to come down from 20 m/s to a 4 m/s wheel at that rate (16²/16 = 16 m, and room to spare).
   */
  brakeDecel: 8,
  brakeRange: 40,
  /**
   * The road's own limit, for every rider, the player included: a rider who is about to run into a
   * slower wheel in its line is slowed at no more than this (m/s²) from as far back as it takes,
   * instead of losing the speed in one step at the bump length. Harder than any rider brakes:
   * it is collision smoothing (3 g), not braking physics: no rider stops that hard on the brakes. Only a wheel that slows inside that
   * distance is still met at speed, and then the bump rule holds the rider at its back.
   */
  contactDecel: 30,
} as const;
