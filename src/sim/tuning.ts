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
    // Spec default 0.15. Stuart, 2026-11-25: "more like Mario Kart than Gran Turismo" —
    // energy is generous, attacks are boosts you use, not rations you hoard.
    attackMatchCost: 0.1,
    attackDuration: 4,
    // Spec default is 1.25. At that a match was worth about 5 m and did not read as an
    // attack; 1.4 opens a gap the bunch has to answer. Tuned in play, 2026-11-25.
    attackPower: 1.4,
    bottleLegs: 0.35,
    fatigueThreshold: 0.25,
    fatigueFloor: 0.8,
    baseDrain: 0.002,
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
    halfLength: 14,
    minLateral: 1.2,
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
