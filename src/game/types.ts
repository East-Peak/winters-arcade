import type { Cooperation } from './cooperation';
import type { CenterlineState, CutState, Effort, Penalty, Wind } from '../sim';
import type { Musette, Wild } from '../track/wild';
import type { Allocation } from './allocation';
import type { MoveState } from './move';
import type { RiderProfile } from './roster';

/** What an intent remembers from one step to the next: plain numbers, kept in the race. */
export type Memory = Readonly<Record<string, number>>;

/** What an AI rider is up to: the name of its intent (a key of the brain's INTENTS) and what that intent remembers. */
export interface Brain {
  readonly intent: string;
  readonly memory: Memory;
}

export interface Rider {
  readonly profile: RiderProfile;
  readonly isPlayer: boolean;
  /** Distance along the road, metres. */
  readonly s: number;
  /** Lateral offset, metres; positive is right of the yellow line. */
  readonly d: number;
  /** Speed, m/s. */
  readonly v: number;
  readonly effort: Effort;
  readonly penalty: Penalty;
  readonly centerline: CenterlineState;
  readonly cut: CutState;
  /** The feed-zone showings (occurrence ids) whose bottle this rider has been handed. */
  readonly bottlesTaken: readonly string[];
  /** Race clock when this rider crossed the finish, or null while still riding. */
  readonly finishTime: number | null;
  /** Current drag reduction from the wheel ahead, 0…0.3. */
  readonly draft: number;
  /** Index of the rider whose wake this rider is in, if any. */
  readonly leader: number | null;
  /** Seconds of unbroken drafting. */
  readonly draftTime: number;
  /** Speed cap while held by the moto, or null. */
  readonly holdCap: number | null;
  /** How many of this rider's scripted attacks have been spent (AI only). */
  readonly attacksUsed: number;
  /** Seconds left of an AI rider's wind-up before their attack lands; 0 when not winding up. */
  readonly windUp: number;
  /** Off the tarmac, on the dirt shoulder: slower, and no draft. */
  readonly offRoad: boolean;
  /** Pushing on right now (for the HUD and the rider's body language). */
  readonly pushing: boolean;
  /** Easing off right now (held ease, and not held by the ref). */
  readonly easing: boolean;
  readonly effortFlow?: import('../sim/sitInEffort').EffortFlow;
  /** The rider's intent and its memory (AI riders; the player's stays at its start). */
  readonly brain: Brain;
  /** For drawing: crank angle and roll. */
  readonly pedal: number;
  readonly lean: number;
}

export interface Moto {
  /** Gamble only: actual signed offset speed in the last simulation step. */
  readonly offsetVelocity?: number;
  /** Gap ahead of the player, metres (negative = behind). */
  readonly offset: number;
  readonly s: number;
  readonly d: number;
  /** Close calls so far: the patrol tightens with each. */
  readonly suspicion: number;
  /** Race times of the close calls still inside `GAME.moto.closeCallWindow`. */
  readonly closeCalls: readonly number[];
  /** Within range to bust. */
  readonly watching: boolean;
  /** Seconds of glare left after a close call. */
  readonly glareLeft: number;
}

export type RaceEvent =
  | { readonly type: 'finalLapBell' }
  /**
   * A bottle was handed up; `boost` is false when the rider was already at the carry limit. `bag`
   * is what the race's musette held, said only on a course with wild cards.
   */
  | {
      readonly type: 'grab';
      readonly rider: number;
      readonly boost: boolean;
      readonly occurrence: string;
      readonly bag?: Musette;
    }
  | { readonly type: 'feedAhead'; readonly occurrence: string }
  | { readonly type: 'missedBottle'; readonly occurrence: string }
  | { readonly type: 'attack'; readonly rider: number }
  | { readonly type: 'windUp'; readonly rider: number }
  | { readonly type: 'closeCall' }
  | { readonly type: 'lastKilometre'; readonly occurrence: string }
  | { readonly type: 'crash'; readonly rider: number }
  | { readonly type: 'bust'; readonly busts: number; readonly cause?: 'repeat' }
  | { readonly type: 'disqualified' }
  | { readonly type: 'released' }
  /** First over the summit; `boost` is false when the winner was already at the carry limit. */
  | {
      readonly type: 'kom';
      readonly rider: number;
      readonly boost: boolean;
      readonly occurrence: string;
    }
  /** `index` is the cup (its place in the course's list); `occurrence` is that cup on this lap. */
  | {
      readonly type: 'pickup';
      readonly index: number;
      readonly rider: number;
      readonly occurrence: string;
    }
  /** The leading rider is `GAME.prime.announce` metres from a prime's line: the bell. */
  | { readonly type: 'primeAhead'; readonly occurrence: string }
  /** First across a prime's line; `boost` is false when the winner was already at the carry limit. */
  | {
      readonly type: 'prime';
      readonly rider: number;
      readonly boost: boolean;
      readonly occurrence: string;
    }
  | { readonly type: 'sittingIn' }
  /** The road turns into a strong crosswind: said once a race, to the player. */
  | { readonly type: 'crosswind' }
  | { readonly type: 'finish'; readonly rider: number; readonly occurrence: string };

/** Who won a prime: the showing (its occurrence id) and the rider's roster index. */
export interface PrimeWin {
  readonly occurrence: string;
  readonly rider: number;
}

/** A boost waiting on the road: ride over it to pick it up. */
export interface Pickup {
  /** Which cup of the course this is; an event names it with the lap, `${id}#${lap}`. */
  readonly id: string;
  /**
   * Where the cup stands along ONE LAP (a lap position). A rider's `s` is race distance, so on
   * the second lap compare through `nextShowingAhead` / `nearestLap`, never with `-` or `<`.
   */
  readonly s: number;
  readonly d: number;
  /** Gone for now: someone rode through it. It comes back at `readyAt`. */
  readonly taken: boolean;
  /** Race clock at which a taken pick-up is back on the road. */
  readonly readyAt: number;
}

export type ContextAction = 'attack' | 'none';

export interface Race {
  readonly effortMode?: import('./sitIn').EffortMode;
  readonly formation?: import('./gambleBlock').Formation;
  readonly boxedIn?: boolean;
  readonly blockedFor?: number;
  readonly refRule?: import('./config').RefRule;
  readonly cooperation?: Cooperation;
  readonly finalLapBellRung?: boolean;
  /** The wind this race is ridden in: one wind for the whole race. */
  readonly wind: Wind;
  /** The wild cards drawn for this race (the same for every rider); none on a course with none. */
  readonly wild: Wild;
  readonly time: number;
  readonly riders: readonly Rider[];
  readonly moto: Moto;
  readonly phase: 'racing' | 'finished' | 'disqualified';
  /** What the player's one button does right now. */
  readonly action: ContextAction;
  /** The KOM showings (occurrence ids) already won. */
  readonly komsTaken: readonly string[];
  /** The primes already won, in the order they were won. Empty on a course with none. */
  readonly primesWon: readonly PrimeWin[];
  readonly pickups: readonly Pickup[];
  /** The move up the road, advanced once each whole second on a course with tactics; otherwise always `NO_MOVE`. */
  readonly move: MoveState;
  /** Who is asked to work, made once each whole second with the move; on a course without tactics always `NO_ALLOCATION`. */
  readonly allocation: Allocation;
  /** What happened during the last step. */
  readonly events: readonly RaceEvent[];
}

export interface Control {
  /** −1 (left) … +1 (right). */
  readonly steer: number;
  /** The contextual button was pressed this step. */
  readonly action: boolean;
  /** Held: ease off — no pedalling, a touch of brake, Legs come back fast. */
  readonly ease?: boolean;
  /**
   * The press is the rider's own opportunistic move (a prime sprint), not a scripted attack: it
   * is never counted against the script (AI riders).
   */
  readonly opportunistic?: boolean;
  /** Held: push on — more speed, paid for in Legs. Never spends a boost. */
  readonly push?: boolean;
  /**
   * A speed ceiling, m/s (AI riders): don't be going faster than this. The speed comes down to
   * it no faster than AI.brakeDecel allows, so asking for a slow ceiling is braking, not a wall.
   */
  readonly cap?: number;
}
