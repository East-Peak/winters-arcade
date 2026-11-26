/**
 * Feel numbers for the race layer (everything the pure rule modules in src/sim don't own).
 * Speeds are arcade speeds in game metres per second — the course is compressed, so
 * riders move faster than real ones to keep the run at 75–90 seconds.
 */
export const GAME = {
  /** Fixed simulation step. The loop accumulates real time and steps in these. */
  dt: 1 / 60,
  dynamics: {
    /** Specific power, W/kg-ish: sets cruising speed everywhere. */
    power: 24,
    /** Aerodynamic drag coefficient on v². */
    drag: 0.00195,
    gravity: 9.81,
    rolling: 0.05,
    /** Below this speed, power is applied as if at this speed (no infinite launch force). */
    powerFloorSpeed: 6,
    maxSpeed: 42,
  },
  steering: {
    /** Lateral speed at full steer, m/s. */
    speed: 5.4,
    /** Half the width of the tarmac, m. Beyond it is the dirt shoulder. */
    roadEdge: 3.5,
    /**
     * How far out the shoulder can be ridden, m. There are no walls: run wide and you
     * are on the dirt, which costs speed (`shoulderDrag`, m/s², down to
     * `shoulderMinSpeed`) and the draft until you steer back.
     */
    shoulder: 4.6,
    shoulderDrag: 6,
    shoulderMinSpeed: 11,
    /**
     * Corners carry you outward: lateral drift per unit of centripetal acceleration.
     * It is there on every bend — a nudge on the climb, a real shove on the descent —
     * so holding a line takes a lean on the stick, and on the fast right-hander it
     * carries you toward the yellow line: the centerline trap. Nothing pulls you back.
     */
    cornerDrift: 0.11,
    /** Drift fades in between these speeds, m/s. */
    driftFromSpeed: 8,
    driftFullSpeed: 24,
  },
  /** Riders can't pass through each other: closer than this, the one behind is held up. */
  /**
   * …and a rider shut out alongside another gives way until the door opens: firmly for
   * the player (`yield`, m/s²) when the player is really steering into them (faster than
   * `barge` m/s sideways), gently between AI riders so the bunch keeps its speed.
   */
  bump: { length: 2.3, width: 0.5, yield: 2.5, yieldAmongAi: 1, barge: 1.2 },
  /**
   * The slice starts ten miles into the race: nobody arrives at the feed zone fresh.
   * That is what makes the bottle worth steering for.
   */
  start: { speed: 17, leaderS: 26, rowGap: 3.4, legs: 0.75 },
  /** Pushing on: this much extra power while held, for as long as the Legs last. */
  push: { bonus: 0.35 },
  /**
   * Boosts lying on the road (espresso shots): the first rider within `reach` takes it —
   * the player or anyone in the bunch — and it comes back after `respawn` seconds.
   * Boosts never recharge by themselves; these and the KOM are how you get them back.
   */
  pickups: {
    reach: { along: 3, across: 0.85 },
    /** A cup someone took is back on the road this many seconds later. */
    respawn: 4,
    at: [
      { s: 430, d: 2.6 },
      { s: 760, d: 0.9 },
      { s: 985, d: 2.2 },
      { s: 1560, d: 1.0 },
      { s: 1770, d: 2.7 },
    ],
  },
  /**
   * Hay bales line the outside of the two big descent sweeps (`rows`: stretch of road and
   * which side). They are solid: run into the row (`wall`, m from the centre line) and
   * you thump to `speed` m/s and bounce `bounce` m back toward the road. The bales are
   * drawn at `lateral`, one every `spacing` m, so the row reads as a wall.
   */
  bales: {
    rows: [
      { from: 1220, to: 1450, side: 1 },
      { from: 1660, to: 1900, side: -1 },
    ],
    lateral: 4.95,
    spacing: 3,
    wall: 4.2,
    bounce: 0.7,
    speed: 7,
  },
  /**
   * The red kite stands this far before the line: about fifteen seconds out on this
   * compressed course, which is what "1 km to go" feels like. The music hurries from here.
   */
  lastKilometre: { before: 400 },
  /** Easing off: braking in m/s² on top of coasting, down to a rolling floor. */
  ease: { brake: 3, minSpeed: 5 },
  moto: {
    /** The moto's own lane: left of the yellow line, where a ref can see the whole bunch. */
    lane: -1.9,
    /** Normal patrol: this far ahead of the player, swinging ± `swing` over `period` metres. */
    cruiseAhead: 74,
    swing: 36,
    period: 640,
    /** Patrol phase, chosen so the moto is in range through the descent's left sweep. */
    phase: -1.4,
    /** Each close call brings the patrol this much closer… */
    suspicionStep: 14,
    /** …down to this. */
    minAhead: 24,
    /** How fast the moto changes its gap to the player, m/s. */
    closeSpeed: 16,
    /**
     * …and how fast it drops back to a rider it has just busted. 80 m/s (was 48): from the
     * furthest range a bust can happen (60 m) the ref is alongside in under a second, well inside
     * the 1.5 s hold, so the bubble and the ref's scene always have time to play.
     */
    bustCloseSpeed: 80,
    /** While busting: just ahead of the rider's shoulder, one bike-width to the left. */
    alongsideAhead: 1.4,
    alongsideGap: 1.6,
    lateralSpeed: 4,
    /** How long the ref keeps glaring after a close call, seconds. */
    glareTime: 1.6,
  },
  /**
   * Every AI attack is telegraphed: the rider winds up for this long first, so the player
   * can always see it coming and answer it.
   */
  windUpSeconds: 1,
  /**
   * How much of the player's attack bonus an AI rider's attack carries (1 = the same). It was
   * 0.6 while the bunch was weak; balance round 1 made it the same as the player's.
   */
  aiAttackShare: 1,
  /**
   * Catch-up help for any rider who has lost the wheel ahead: no bonus within `from`
   * seconds of it, rising to `bonus` extra power at `full` seconds and beyond.
   * Balance rounds 1–2: it was 0.45 at 3 s, too little to get back on at all (the descent is
   * nearly all drag). A dropped rider now gets up to double power (+110%) from 1.4 s back: help that
   * brings you back into range of the wheel, where the draft and your own effort take over.
   * (Pushing while dropped adds little on the climb: the help does the closing there.)
   */
  chase: { from: 0.8, full: 1.4, bonus: 1.1 },
  /** A busted rider is never held slower than this, m/s. */
  minHoldSpeed: 5,
  /** Seconds of continuous drafting before the "sitting in" popup fires. */
  draftPopupAfter: 2.5,
  /** The player is told the feed zone is coming this far (m) before the hand-up. */
  feedAheadDistance: 100,
} as const;
