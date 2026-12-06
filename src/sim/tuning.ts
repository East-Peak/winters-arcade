/** Every sim number lives here. Tune feel without touching logic. */
export const TUNING = {
  draft: {
    minGap: 1.5,
    // Balance round 1: the wake used to be worth 0.27 s over a race to a rider who sat in it.
    // A deeper (0.8) and slightly longer (10 m) slipstream makes sitting on a wheel a real
    // saving, a dropped rider's way back on, and a slingshot at the line. maxGap went from 8 to 10 m, no further:
    // beyond it a rider steering clear of every wake (the lab's no-draft ablation) is still in one.
    maxGap: 10,
    maxLateral: 0.9,
    maxReduction: 0.85,
  },
  /**
   * What the wind does to the draft box (see shelter.ts). Calm air leaves the box exactly as it
   * always was.
   */
  wind: {
    /** Air speed along the road is never taken below this, m/s: it keeps the shear and length finite. */
    minAirSpeed: 3,
    /** The shelter's length is scaled by air speed over road speed, within these bounds. */
    lengthMin: 0.6,
    lengthMax: 1.4,
    /** How much narrower the shelter gets at full shear: half the width is 1 - 0.5. */
    narrowAtFullShear: 0.5,
    /** Strength words, m/s: below `breezeFrom` the air is CALM, from `windyFrom` it is WINDY. */
    breezeFrom: 0.5,
    windyFrom: 5.5,
    /** The Legs word names the wind (HEADWIND, TAILWIND, CROSSWIND) once it is at least this strong, m/s. */
    wordFrom: 1,
    /**
     * A rider aims this far (m) inside both edges of the part of a shelter that lies on the legal
     * road, so a small wobble keeps it sheltered; the part must be at least twice this wide.
     */
    laneMargin: 0.1,
    /**
     * 1: computer riders and the lab's bots aim at the swung shelter. 0 (the lab's ablation only):
     * they aim straight behind the wheel as they always did, so the proofs can show they would fail.
     */
    followShelter: 1,
  },
  effort: {
    startMatches: 3,
    /** The most boosts a rider can carry. */
    maxMatches: 5,
    /** How many boosts can burn at once. */
    maxStack: 3,
    // Stuart, 2026-11-25: boosts are their own thing — pushing on spends Legs, never
    // boosts, and a boost costs no Legs. (Spec default: one match plus 15% Legs.)
    attackMatchCost: 0,
    attackDuration: 4,
    // Spec default is 1.25. At that a match was worth about 5 m and did not read as an
    // attack; 1.4 opens a gap the bunch has to answer. Tuned in play, 2026-11-25. Balance
    // round 1: 1.6, so a boost is worth having now the field is strong enough to need one.
    attackPower: 1.6,
    /**
     * Extra power for each boost stacked on the first. At 0.3 a stack was worth less than
     * burning the same boosts one after another; 0.6 makes a well-timed three-stack the better
     * sprint (the owner asked for stackable boosts).
     */
    stackPower: 0.6,
    bottleLegs: 0.35,
    fatigueThreshold: 0.25,
    // 1 = empty Legs cost no cruising power: running dry just means you cannot push.
    // (Below 1, an empty rider would be slower than one who never pushed at all.)
    fatigueFloor: 1,
    /** Legs per second spent pushing on, in the wind… */
    pushDrain: 0.075,
    /** …cut by this fraction in a full draft. */
    pushDraftSaving: 0.4,
    /** Below this, there is nothing left to push with. */
    pushFloor: 0.03,
    /** Legs per second that come back just riding along. */
    cruiseRecovery: 0.008,
    climbDrain: 0.07,
    draftSaving: 0.6,
    recoveryGrade: -0.03,
    recoveryRate: 0.035,
    /** Legs per second given back by a full draft (scaled by how deep in it you are). */
    draftRecovery: 0.012,
    /** Draft recovery fades out by this gradient. */
    draftRecoveryMaxGrade: 0.07,
    /** Legs per second while easing off the pedals. */
    easeRecovery: 0.06,
  },
  feed: {
    /** Ride through this far either side of the hand-up and the soigneurs reach you. */
    halfLength: 25,
    /** …but only on their side: the right half of the lane. */
    minLateral: 1.8,
  },
  centerline: {
    overLineD: -0.3,
    offenseTime: 0.5,
    // 40 m, not 60: the patrol swings +62 m to -42 m, so at 40 the ref is in range about 59% of
    // the time (91% at 60) and a careless crosser gets a free close call on ~17-25% of crossings.
    motoRange: 40,
  },
  penalty: {
    // Balance round 1: a bust cost 8.5 s and never podiumed. Held 1.5 s (the ref has to arrive
    // and be seen to) plus a 1 s penalty leaves a setback of about 3 s: it hurts, a podium is
    // still on the cards. The ref's copy reads penaltySeconds from here.
    holdTime: 1.5,
    penaltySeconds: 1,
    disqualifyAtBusts: 3,
    heldSpeedFactor: 0.5,
  },
  progress: {
    minDenominator: 0.8,
    maxDenominator: 1.25,
    /** Curvature multiplier for the over-the-line cut (makes the shortcut tempting). */
    shortcutGain: 3,
    /** Rule: most time (s) a cut can save before the budget is spent. */
    maxCutSaving: 1.8,
    /** Seconds of legal riding that refill the cut budget. */
    cutRearmTime: 3,
  },
} as const;

/** Widened (non-literal) tuning slice types, so overrides can use any numbers. */
type Widen<T> = { -readonly [K in keyof T]: number };
export type DraftTuning = Widen<typeof TUNING.draft>;
export type WindTuning = Widen<typeof TUNING.wind>;
export type EffortTuning = Widen<typeof TUNING.effort>;
export type FeedTuning = Widen<typeof TUNING.feed>;
export type CenterlineTuning = Widen<typeof TUNING.centerline>;
export type PenaltyTuning = Widen<typeof TUNING.penalty>;
export type ProgressTuning = Widen<typeof TUNING.progress>;
