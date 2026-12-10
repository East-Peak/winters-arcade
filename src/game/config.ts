/**
 * Feel numbers for the race layer (everything the pure rule modules in src/sim don't own).
 * Speeds are arcade speeds in game metres per second — the course is compressed, so
 * riders move faster than real ones to keep the run at 75–90 seconds.
 */
export type RefRule = 'classic' | 'gamble';

// Separate from the pinned shipped tuning: opting in never changes its fingerprint.
export const REF_RULE = { mode: 'classic' as RefRule, center: 19, amplitude: 52, period: 800 };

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
  bump: {
    length: 2.3,
    width: 0.5,
    yield: 2.5,
    yieldAmongAi: 1,
    barge: 1.2,
    /**
     * The most speed (m/s) contact may take from a rider in one step. The rule is "never 20 in an
     * instant"; this is that bound with a margin. It only bites behind a rider who stops dead (the
     * bales): every other contact costs far less.
     */
    maxLoss: 19,
  },
  /** Pushing on: this much extra power while held, for as long as the Legs last. */
  push: { bonus: 0.35 },
  /** A blocker holding the front never goes under this share of the pace the field would ride. */
  block: { floor: 0.85 },
  /**
   * Boosts lying on the road (espresso shots; the course says where): the first rider within
   * `reach` takes it — the player or anyone in the bunch — and it comes back after `respawn` seconds.
   * Boosts never recharge by themselves; these and the KOM are how you get them back.
   */
  pickups: {
    reach: { along: 3, across: 0.85 },
    /** A cup someone took is back on the road this many seconds later. */
    respawn: 2,
    /**
     * Who may take a cup. Shipped: mode 2 with `leaderClear` 0.3 and `respawn` 2, the cups open in groups.
     * The owner's ruling for this release: when riders are together the cups stay open to the
     * rider on the front, so riders are pushed to lead; only a rider who is off the front and
     * away loses them, so staying away is not fed. `leaderClear` is 0.3 s: at 1 s the rule fed a solo
     * attacker on the short course (the attacker style won 71-83 % of races); at 0.3 s it wins 20-26 %
     * (the rule before it: 22 %), the honest rider 43-48 %. On the full lap it moves little: in the league (300
     * races, seed 1, 12 riders, `chase.from` 0.5) the honest rider's win share is 1.60 at 1 s and 1.68 at 0.3 s,
     * and the time off the back is 16 % at both.
     * 2: only a leader clear of the next rider by `leaderClear` seconds or more leaves the cups
     *    on the road for the riders behind; a leader with the field on its wheel takes one.
     * The rest are options the balance league rides and nothing ships with:
     * 0: the leader leaves the cups, all race long;
     * 1: any rider (the game before the rule);
     * 3: a leader takes one only when holding fewer than `leaderBelow` boosts;
     * 4: no rider takes one with a boost alight;
     * 5: a leader takes one only while holding `leaderBelow` boosts or more;
     * 6: the leader leaves them only until it is over the last KOM of the race (the run-in is open);
     * 7: the leader leaves them until the last KOM; past it the leader leaves them unless it is
     *    clear of the next rider by `leaderClear` seconds or more (the rule of 2026-12-05, set
     *    aside for 2).
     */
    leaderTakes: 2,
    leaderClear: 0.3,
    leaderBelow: 2,
  },
  /**
   * Hay bales line the outside of sweeps (the course says which rows, and on which side).
   * They are solid: run into the row (`wall`, m from the centre line) and
   * you thump to `speed` m/s and bounce `bounce` m back toward the road. The bales are
   * drawn at `lateral`, one every `spacing` m, so the row reads as a wall.
   */
  bales: {
    lateral: 4.95,
    spacing: 3,
    wall: 4.2,
    bounce: 0.7,
    speed: 7,
  },
  /** Easing off: braking in m/s² on top of coasting, down to a rolling floor. */
  ease: { brake: 3, minSpeed: 5 },
  moto: {
    /** The moto's own lane: left of the yellow line, where a ref can see the whole bunch. */
    lane: -1.9,
    /**
     * Normal patrol: the ref rides with the race like a real moto, `cruiseOffset` metres ahead of
     * the player on average, swinging ± `swing` over `period` metres. Positive is up the road,
     * negative is behind the player (seen with the look-back view). At zero suspicion that is
     * +62 m to -42 m: in range (40 m) about 59% of the cycle, in front for about half of it.
     */
    cruiseOffset: 10,
    swing: 52,
    period: 640,
    /** Patrol phase: the race starts with the ref a little way up the road. */
    phase: 0.5,
    /**
     * Each close call tightens the patrol (suspicion is shown by the moto, never by a meter): the
     * band closes on the player, from the cruise band toward `tightOffset` ± `tightSwing`, which
     * it reaches at `maxSuspicion`. It still passes through the player's position, so the ref is
     * never more than `tightOffset + tightSwing` away.
     */
    tightOffset: 0,
    tightSwing: 20,
    /**
     * The radio: other riders and the follow car tell the ref who is riding the line. Time spent
     * over it while the ref is out of range raises suspicion by this much per second (a close call
     * is one unit)…
     */
    radioRate: 0.3,
    /** …clean riding lets it go at this much per second, so a pursuit fades in about 20 s… */
    radioDecay: 0.3,
    /** A close call is a far crossing (over the line more than 0.5 s, ref out of range). This many inside the window is a bust wherever the ref is: the second one. */
    closeCallLimit: 2,
    closeCallWindow: 60,
    /** …and it never grows past this: the patrol at its tightest is inside bust range. */
    maxSuspicion: 6,
    /** How fast the moto changes its gap to the player, m/s. */
    closeSpeed: 16,
    /**
     * …and how fast it drops back to a rider it has just busted. 80 m/s (was 48): from the
     * furthest range a bust can happen (40 m) the ref is alongside in half a second, well inside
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
   * Launch pads (painted road, a course piece). A boost lit on one burns `boostScale` times as long
   * (boosts share one timer: see `attack` in sim/effort); nothing else changes on a pad. `attackLead`
   * is how far ahead of a pad's middle a computer rider's scripted attack is placed, so its
   * ignition (after the wind-up, about a second at race speed) lands on the pad.
   */
  pad: { boostScale: 1.5, attackLead: 20 },
  /**
   * Primes (a line across the road, a course piece). The first rider over it is paid `boosts`
   * boosts (never above the carry limit; the lab sets this to prove the prize cannot snowball), and
   * the leading rider's crossing of `announce` metres before the line rings the bell. A computer
   * rider sprints for one only if it holds at least `minBoosts` and is within `field` metres of the
   * front at the bell (a rider the profile calls timid never does), and it presses `sprintLead`
   * metres before the line: the wind-up (about a second) lands the boost just ahead of it.
   */
  prime: { boosts: 1, announce: 300, field: 30, minBoosts: 2, sprintLead: 60 },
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
   * Release tuning, at 12 riders and the full lap (300 races, two seeds): `from` 0.8 -> 0.45 took the
   * honest rider's win share from 0.68 to 1.52 / 1.60 (target 1.6), time off the back from 40 % to
   * 14 / 15 % (target 16 %), left the race open into the last km in 88 %, and a line-crosser is
   * still disqualified in 100 %.
   * `taper` is how much of the course's own taper applies: 1 follows the course (the help fades
   * where the course says), 0 is full help everywhere (the lab's "taper off").
   */
  chase: { from: 0.45, full: 1.4, bonus: 1.1, taper: 1 },
  /**
   * Hesitation (B4, ruling 18): while a move is live and nobody is chasing or bridging, the front rider
   * of the field eases (the player's own control, never a speed ceiling) whenever it is faster than
   * this share of the pace the field would ride in clear air (its free speed, with no draft). A bunch
   * rides above that pace in each other's wake, so the share is above 1: 1.05 lets the front rider go
   * only 5% over clear-air pace, which is a little slower than a bunch cruises, and that is what lets
   * one tired rider up the road stay up the road. Swept in docs/b4-hesitation-sweep.md. Only a course
   * with tactics; never inside the last 600 m.
   */
  hesitate: { share: 1.05 },
  /**
   * Riders with character (abilities.ts): each computer rider's `abilities` (climb, flat, sprint,
   * endurance, each near 1) scale its strength by the road, and its Legs by its endurance. `on` 0
   * ships: every race is as it was with no abilities at all. `spread` stretches or shrinks every
   * ability about 1 (0 is the same as off, 2 doubles each one's distance from 1); `shift` is then
   * added to every ability (negative: a specialist is defined by its weaknesses). Numbers, so the
   * league's `--set` can drive them.
   */
  abilities: { on: 0, spread: 1, shift: 0 },
  /** A busted rider is never held slower than this, m/s. */
  minHoldSpeed: 5,
  /** Wind, on the player's screens. */
  wind: {
    /** The first stretch where the crosswind is at least this strong (m/s) earns the one warning banner. */
    crosswindWarn: 2.5,
  },
  /** Seconds of continuous drafting before the "sitting in" popup fires. */
  draftPopupAfter: 2.5,
  /** The player is told the feed zone is coming this far (m) before the hand-up. */
  feedAheadDistance: 100,
} as const;
