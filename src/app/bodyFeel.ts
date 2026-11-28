/**
 * How the player's body feels on the screen edge: the pain-cave tunnel, the heartbeat's rate
 * and swell, the empty-Legs snap and the boost glow, as pure math. No DOM, no audio and no
 * clock in here: the presentation controller (bodyController.ts) feeds it display frames and
 * paints what comes back. Display only: nothing here changes a race rule or a number the
 * race reads.
 */

/**
 * Every number the owner may want to turn by feel, in one table. Strengths are 0..1 unless a
 * unit says otherwise.
 */
export const FEEL = {
  /** Legs at which the tunnel begins (faintly). Above it: nothing. */
  tunnelOnset: 0.4,
  /** Legs under which the narrowing gets strong (measured: 40% to empty takes about 5 s). */
  tunnelStrongBelow: 0.15,
  /** Tunnel strength at `tunnelStrongBelow`: the onset is faint. */
  tunnelFaint: 0.28,
  /** The steady tunnel's strongest, at empty. Kept under `snapCap` so the snap has room. */
  tunnelMax: 0.88,
  /**
   * While the player is pushing or boosting the tunnel shows at once, so every push is felt, and
   * gets much darker late (Stuart, 2026-11-28): its strength on full Legs, and at
   * `tunnelStrongBelow`. It lets go again when the push stops.
   */
  effortBase: 0.16,
  effortFaint: 0.4,
  /** The most the tunnel reaches, only for the moment of the snap. */
  snapCap: 1,
  /** The snap eases from `snapCap` back to the steady level over this long, seconds. */
  snapSeconds: 1,
  /** An exhaustion episode re-arms after Legs stay above this for `rearmSeconds`. */
  rearmLegs: 0.08,
  rearmSeconds: 1,
  /**
   * A fresh press of push with this little Legs or less gets the "you are out" answer. Not the
   * push floor itself: Legs lift off the floor within a tenth of a second of letting go, so in
   * play a press never found them there. Under this a push lasts well under a second.
   */
  emptyPressBelow: 0.08,
  /** A rise in Legs of at least this in one frame is a refill (a bottle is +0.35). */
  refillJump: 0.15,
  /** After a refill the view opens quickly for this long, seconds. */
  releaseSeconds: 1.5,
  /** Easing speeds of the shown tunnel, per second: closing, opening, opening after a refill. */
  tunnelCloseRate: 8,
  tunnelOpenRate: 1.2,
  tunnelReleaseRate: 6,

  /**
   * The heart thumps only while the player burns Legs under this much. Stuart, 2026-11-28: 0.25
   * left about three seconds of heart before empty; it starts early and quiet instead.
   */
  heartBelow: 0.75,
  /** The heart's loudness at `heartBelow`, as a share of its loudness at empty. */
  heartQuiet: 0.45,
  /** Beats a minute at `heartBelow`, and at empty. One swell per beat: 2.83 a second at the top. */
  bpmAtOnset: 100,
  bpmAtEmpty: 170,
  /** When the player stops pushing the heart settles to silence over this long, seconds. */
  settleSeconds: 3,
  /** The heart comes up to full over this long, seconds. */
  driveRiseSeconds: 0.2,
  /** Rate while settling falls to this share of the full rate. */
  settledTempo: 0.6,
  /** Under this drive the heart is silent and still. */
  silentBelow: 0.05,

  /** Boost glow strength by boosts alight (index 0 to 3). */
  glowByStack: [0, 0.45, 0.75, 1] as readonly number[],
  /** Phones get a lighter tunnel: this share of the desktop strength. */
  phoneScale: 0.85,
  /** After the line the whole layer fades out over this long, seconds of presentation time. */
  finishFadeSeconds: 0.8,

  /** The red swell's strongest opacity (the flash bound: see bodyFlash.test.ts). */
  swellMax: 0.06,
  /** The heartbeat's strength at full drive, 0..1 (the voice's own level is in toneBackend). */
  heartGain: 0.9,
  /** A beat is booked with the audio clock this long before it is due, seconds. */
  heartLookaheadSeconds: 0.06,
  /** A beat overdue by more than this (a stall) is dropped, never replayed, seconds. */
  heartStaleSeconds: 0.06,

  /** The sound for a fresh press of push at empty: an engine that will not turn over, or a duck's quack. */
  emptySound: 'engine' as 'engine' | 'quack',
  /** The cold pale gray-blue swell for that press lasts this long, seconds. */
  coldSeconds: 0.5,

  /** Glow easing speeds per second: coming on, fading. */
  glowOnRate: 10,
  glowOffRate: 3,
} as const;

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
const smooth = (t: number): number => t * t * (3 - 2 * t);

/** The tunnel the Legs give on their own, 0..tunnelMax: zero above the onset, faint, then strong near empty. */
export function steadyTunnel(legs: number): number {
  if (legs >= FEEL.tunnelOnset) return 0;
  if (legs >= FEEL.tunnelStrongBelow) {
    const t = (FEEL.tunnelOnset - legs) / (FEEL.tunnelOnset - FEEL.tunnelStrongBelow);
    return FEEL.tunnelFaint * smooth(t);
  }
  const t = clamp01((FEEL.tunnelStrongBelow - legs) / FEEL.tunnelStrongBelow);
  return FEEL.tunnelFaint + (FEEL.tunnelMax - FEEL.tunnelFaint) * t;
}

/** The tunnel while burning Legs: there on any push, faint up high, steep late, the same at empty. */
export function effortTunnel(legs: number): number {
  if (legs >= FEEL.tunnelStrongBelow) {
    const t = clamp01((1 - legs) / (1 - FEEL.tunnelStrongBelow));
    return FEEL.effortBase + (FEEL.effortFaint - FEEL.effortBase) * t * t;
  }
  const t = clamp01((FEEL.tunnelStrongBelow - legs) / FEEL.tunnelStrongBelow);
  return FEEL.effortFaint + (FEEL.tunnelMax - FEEL.effortFaint) * t;
}

/** How loud the heart is for these Legs, as a share of full: quiet up high, full at empty. */
export function heartLoudness(legs: number): number {
  const t = clamp01((FEEL.heartBelow - legs) / FEEL.heartBelow);
  return FEEL.heartQuiet + (1 - FEEL.heartQuiet) * t;
}

/** Beats a minute for these Legs at full drive: the heart says Legs, not terrain or the music's tempo. */
export function heartBpm(legs: number): number {
  const t = clamp01((FEEL.heartBelow - legs) / FEEL.heartBelow);
  return FEEL.bpmAtOnset + (FEEL.bpmAtEmpty - FEEL.bpmAtOnset) * t;
}

/** The share of the full rate a heart at this drive beats at (it slows as it settles). */
export function tempoScale(drive: number): number {
  return FEEL.settledTempo + (1 - FEEL.settledTempo) * clamp01(drive);
}

/**
 * One smooth red swell per beat (never two): zero before and after, one peak, raised cosine.
 * `elapsed` is seconds since the beat; `period` seconds between beats.
 */
export function swellEnvelope(elapsed: number, period: number): number {
  const x = elapsed / (0.9 * period);
  if (!(x > 0 && x < 1)) return 0;
  return Math.sin(Math.PI * x) ** 2;
}

/** The glow the boosts alight call for, 0..1. */
export function glowTarget(stack: number): number {
  const i = Math.min(FEEL.glowByStack.length - 1, Math.max(0, Math.floor(stack)));
  return FEEL.glowByStack[i] ?? 0;
}

export interface BodyInput {
  readonly legs: number;
  /** Legs at or under which the rider cannot push (`TUNING.effort.pushFloor`). */
  readonly floor: number;
  /** Burning Legs down right now: pushing on, or boosting. */
  readonly burning: boolean;
  /** Boosts alight, 0 to 3. */
  readonly stack: number;
  /** The burning stack was lit on a launch pad (latched at ignition by the controller). */
  readonly pad: boolean;
  /** The ref has the rider: the heart hushes at once. */
  readonly held: boolean;
  /**
   * Legs reached the floor on some simulation step since the last frame, even if they are back
   * over it now (the controller latches it): an episode that begins and ends between two paints
   * still snaps. The re-arm rule applies to it as to a frame that sees the floor itself.
   */
  readonly emptyEntered?: boolean;
}

export interface BodyState {
  /** The tunnel to paint, 0..snapCap: the eased steady level plus the snap. */
  readonly tunnel: number;
  /** The eased steady level on its own. */
  readonly level: number;
  /** The snap, 1 at the moment of empty, easing to 0. */
  readonly blown: number;
  /** The empty snap may fire again. */
  readonly armed: boolean;
  /** How long Legs have stayed above the re-arm line, seconds. */
  readonly calm: number;
  /** Seconds left of the quick opening after a refill. */
  readonly release: number;
  /** The heart's drive 0..1: 1 while burning Legs under the line, settling to 0. */
  readonly drive: number;
  /** The boost glow, 0..1. */
  readonly glow: number;
  /** The glow is the launch-pad orange (kept while it fades). */
  readonly padTone: boolean;
  readonly legs: number;
}

export function newBody(): BodyState {
  return {
    tunnel: 0,
    level: 0,
    blown: 0,
    armed: true,
    calm: 0,
    release: 0,
    drive: 0,
    glow: 0,
    padTone: false,
    legs: 1,
  };
}

/** Ease `x` toward `target` at `rate` per second (exponential: smooth, never overshoots). */
const ease = (x: number, target: number, rate: number, dt: number): number =>
  x + (target - x) * (1 - Math.exp(-rate * dt));

/** One display frame of `dt` seconds. `snapped` is true on the single frame an exhaustion episode begins. */
export function stepBody(
  s: BodyState,
  input: BodyInput,
  dt: number,
): { state: BodyState; snapped: boolean } {
  const { legs } = input;
  const refill = legs - s.legs >= FEEL.refillJump;

  // The empty episode: one snap, re-armed only after Legs stay clear of the floor for a while.
  let { armed, calm } = s;
  let blown = refill ? 0 : Math.max(0, s.blown - dt / FEEL.snapSeconds);
  let snapped = false;
  if (armed) {
    if (legs <= input.floor || input.emptyEntered === true) {
      armed = false;
      calm = 0;
      blown = 1;
      snapped = true;
    }
  } else if (legs > FEEL.rearmLegs) {
    calm += dt;
    if (calm >= FEEL.rearmSeconds) armed = true;
  } else {
    calm = 0;
  }

  const release = refill ? FEEL.releaseSeconds : Math.max(0, s.release - dt);
  const target =
    input.burning && !input.held
      ? Math.max(steadyTunnel(legs), effortTunnel(legs))
      : steadyTunnel(legs);
  const rate =
    target > s.level
      ? FEEL.tunnelCloseRate
      : release > 0
        ? FEEL.tunnelReleaseRate
        : FEEL.tunnelOpenRate;
  const level = ease(s.level, target, rate, dt);
  const tunnel = level + (FEEL.snapCap - level) * blown;

  let drive: number;
  if (input.held) drive = 0;
  else if (input.burning && legs <= FEEL.heartBelow)
    drive = Math.min(1, s.drive + dt / FEEL.driveRiseSeconds);
  else drive = Math.max(0, s.drive - dt / FEEL.settleSeconds);

  const lit = input.stack > 0;
  const glow = ease(s.glow, glowTarget(input.stack), lit ? FEEL.glowOnRate : FEEL.glowOffRate, dt);
  return {
    state: {
      tunnel,
      level,
      blown,
      armed,
      calm,
      release,
      drive,
      glow,
      padTone: lit ? input.pad : s.padTone,
      legs,
    },
    snapped,
  };
}
