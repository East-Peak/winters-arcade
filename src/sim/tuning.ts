/** Every sim number lives here. Tune feel without touching logic. */
export const TUNING = {
  draft: {
    minGap: 1.5,
    maxGap: 8,
    maxLateral: 0.8,
    maxReduction: 0.3,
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
    // attack; 1.4 opens a gap the bunch has to answer. Tuned in play, 2026-11-25.
    attackPower: 1.4,
    /** Extra power for each boost stacked on the first. */
    stackPower: 0.3,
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
    motoRange: 60,
  },
  penalty: {
    holdTime: 2,
    penaltySeconds: 5,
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
export type EffortTuning = Widen<typeof TUNING.effort>;
export type FeedTuning = Widen<typeof TUNING.feed>;
export type CenterlineTuning = Widen<typeof TUNING.centerline>;
export type PenaltyTuning = Widen<typeof TUNING.penalty>;
export type ProgressTuning = Widen<typeof TUNING.progress>;
