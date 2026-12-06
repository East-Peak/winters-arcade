import type { Race, Rider } from '../../game/types';
import { createLeadTracker } from '../leadChanges';

/** The lead was taken (and held, see `LEAD_HOLD`) by `rider` at race time `t`, `s` metres along. */
export interface LeadTake {
  readonly t: number;
  readonly s: number;
  readonly rider: number;
}

export type MomentKind = 'attack' | 'kom' | 'prime' | 'bottle' | 'bust' | 'dq' | 'crash' | 'finish';

/** Something that happened to one rider: when, and where that rider was. */
export interface Moment {
  readonly t: number;
  readonly s: number;
  readonly kind: MomentKind;
  readonly rider: number;
}

/** The front of the race at one instant, and the player's place in it. Gaps are seconds at the leader's speed. */
export interface Sample {
  readonly t: number;
  readonly leader: number;
  readonly leaderS: number;
  /** The player's place on the road, 1 = in front. */
  readonly place: number;
  /** How far the player is behind the leader (0 when leading). */
  readonly gap: number;
  /** What the leader has on the next rider. */
  readonly clear: number;
}

/** Every rider's gap to the leader (seconds, roster order) as the leader had `toGo` metres left. */
export interface KmCheck {
  readonly toGo: number;
  readonly t: number;
  readonly behind: readonly number[];
}

/**
 * A race as the league keeps it: small enough to send between threads, and enough to score the
 * race for quality and to tell it as a story. Nothing here depends on who the player was.
 */
export interface RaceTrace {
  /** Race distance of the finish line, m. */
  readonly line: number;
  readonly ids: readonly string[];
  /** Roster index of the rider in front at the start. */
  readonly opening: number;
  readonly takes: readonly LeadTake[];
  /** Null if nobody got that far. */
  readonly km: KmCheck | null;
  readonly moments: readonly Moment[];
  readonly samples: readonly Sample[];
  /** Roster index of the first rider over the line, or null if nobody was. */
  readonly firstAcross: number | null;
}

export interface Tracer {
  /** Hand this to `playRace` as `onStep`. */
  readonly onStep: (before: Race, after: Race) => void;
  trace(): RaceTrace;
}

/** The last-kilometre check is made this far out, or at half distance on a shorter race. */
export const KM_TO_GO = 1000;
/** The front is sampled this often, seconds. */
export const SAMPLE_EVERY = 2;
/** Gaps are distance over the leader's speed, never taken below this (m/s). */
const MIN_GAP_SPEED = 5;

const front = (riders: readonly Rider[]): number => {
  let best = 0;
  riders.forEach((r, i) => {
    if (r.s > (riders[best] as Rider).s) best = i;
  });
  return best;
};

/** Watches a race step by step (it reads the race after each step, and changes nothing). */
export function createTracer(line: number): Tracer {
  const toGo = Math.min(KM_TO_GO, line / 2);
  const lead = createLeadTracker();
  const takes: LeadTake[] = [];
  const moments: Moment[] = [];
  const samples: Sample[] = [];
  let ids: readonly string[] = [];
  let opening = -1;
  let km: KmCheck | null = null;
  let firstAcross: number | null = null;
  let nextSample = SAMPLE_EVERY;

  const onStep = (_before: Race, race: Race): void => {
    const riders = race.riders;
    if (opening < 0) ids = riders.map((r) => r.profile.id);
    const at = (i: number): number => riders[i]?.s ?? 0;

    for (const e of race.events) {
      const add = (kind: MomentKind, rider: number): void => {
        moments.push({ t: race.time, s: at(rider), kind, rider });
      };
      if (e.type === 'attack' || e.type === 'kom' || e.type === 'prime') add(e.type, e.rider);
      else if (e.type === 'crash' || e.type === 'finish') add(e.type, e.rider);
      else if (e.type === 'grab') add('bottle', e.rider);
      else if (e.type === 'bust') add('bust', 0);
      else if (e.type === 'disqualified') add('dq', 0);
    }

    if (firstAcross !== null) return;
    const finished = riders
      .map((r, i) => ({ i, at: r.finishTime }))
      .filter((r): r is { i: number; at: number } => r.at !== null)
      .sort((a, b) => a.at - b.at);
    if (finished.length > 0) {
      firstAcross = (finished[0] as { i: number }).i;
      lead.close();
      return;
    }

    const leader = front(riders);
    const leaderS = at(leader);
    const pace = Math.max((riders[leader] as Rider).v, MIN_GAP_SPEED);
    if (opening < 0) opening = leader;
    const before = lead.changes;
    lead.update(
      race.time,
      riders.map((r) => r.s),
    );
    if (lead.changes > before) takes.push({ t: race.time, s: leaderS, rider: leader });

    if (km === null && leaderS >= line - toGo) {
      km = { toGo, t: race.time, behind: riders.map((r) => (leaderS - r.s) / pace) };
    }
    if (race.time >= nextSample - 1e-9) {
      nextSample += SAMPLE_EVERY;
      const player = at(0);
      const second = Math.max(...riders.map((r, i) => (i === leader ? -Infinity : r.s)));
      samples.push({
        t: Math.round(race.time * 10) / 10,
        leader,
        leaderS,
        place: 1 + riders.filter((r) => r.s > player).length,
        gap: (leaderS - player) / pace,
        clear: (leaderS - second) / pace,
      });
    }
  };

  return {
    onStep,
    trace: () => ({ line, ids, opening, takes, km, moments, samples, firstAcross }),
  };
}
