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
    attackMatchCost: 0.15,
    attackDuration: 4,
    // Spec default is 1.25. At that a match was worth about 5 m and did not read as an
    // attack; 1.4 opens a gap the bunch has to answer. Tuned in play, 2026-11-25.
    attackPower: 1.4,
    bottleLegs: 0.35,
    fatigueThreshold: 0.25,
    fatigueFloor: 0.75,
    baseDrain: 0.004,
    climbDrain: 0.1,
    draftSaving: 0.6,
    recoveryGrade: -0.03,
    recoveryRate: 0.02,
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
