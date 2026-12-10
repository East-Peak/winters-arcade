import type { IntentTable } from '../game/brain';
import { leaderFreeTrack } from '../game/leaderFree';
import { GAME } from '../game/config';
import {
  createRace,
  raceCapSeconds,
  results,
  settleRace,
  stepRace,
  type Result,
} from '../game/race';
import { raceSituation } from '../game/situation';
import { BACK_WITH_GROUP, droppedGroupGap, dropPlayer, recoveredToRear } from './drop';
import { createLeadTracker } from './leadChanges';
import type { Race, Rider } from '../game/types';
import { TUNING, type Wind } from '../sim';
import { DEFAULT_COURSE_ID, loadTrack } from '../track/courses';
import { occurrences, type CourseId } from '../track/course';
import { type Track } from '../track/types';
import { drawWild, type Wild } from '../track/wild';
import type { AblationFlags, BotView, BotInstance } from './bots';
import { createIncident, withIncident, type IncidentHow, type IncidentKind } from './incidents';
import { moveControl, moveReady, placeMover, type MovePhase, type MoveSpec } from './moveRider';
import { makeBot, type PersonaId } from './personas';
import { labTactics, lateAttack, sliceField } from './policy';
import { isStyle, lateExpert, makeStyleBot, type StyleId } from './styles';
import { fieldOf, lapsOf } from './league/field';
import { withWillingness, type Willingness } from './tacticsCount';
import { deriveSeed } from './rng';
import { variedRoster } from './variation';

/** A landmark, a landmark and an offset (negative = before it), or a plain distance from the start. */
export type DropPlace =
  'summit' | 'kite' | number | { readonly from: 'summit' | 'kite'; readonly by: number };

export interface PlayOptions {
  readonly effortMode?: import('../game/sitIn').EffortMode | undefined;
  readonly refRule?: import('../game/config').RefRule;
  readonly bot?: BotInstance;
  /** The race seed: roster, bot sloppiness and everything else derive from it. */
  readonly seed: number;
  /** Which course the race is ridden on; the default course when absent. */
  readonly course?: CourseId;
  readonly persona: PersonaId | StyleId;
  /** Riders in the race, the player included; the shipped field when absent (see `league/field`). */
  readonly field?: number;
  /** Laps ridden; the course's own count when absent. Only a closed loop can be ridden again. */
  readonly laps?: number;
  /** The wind the race is ridden in; calm when absent (every race the lab ever rode before the wind). */
  readonly wind?: Wind;
  /**
   * The wild cards of the race (the surprise prime's place, the musette's bag). Absent: drawn from
   * the seed through the same draw the title uses, so a race is repeatable; none on a course
   * without wild data.
   */
  readonly wild?: Wild;
  readonly flags?: AblationFlags;
  /** The lab rider starts with this many boosts instead of the course's own (the AI riders keep theirs). */
  readonly start?: { readonly matches: number };
  /** Set the player back this many seconds behind the tail of their group when they reach `at`. */
  readonly drop?: { readonly seconds: number; readonly at: DropPlace };
  /**
   * Put the lab rider on the front of the bunch at the first prime's bell (the leader 300 m out): a
   * few metres ahead of the leader, at its speed, keeping lane, Legs and boosts. The same place
   * whatever the rider does next, so two arms of one seed start the prime alike (the snowball proof).
   * Nothing happens on a course with no prime.
   */
  readonly front?: { readonly atPrimeBell: true; readonly ahead?: number };
  /**
   * Make the lone move (B4): the first step the field's leader reaches `move.at`, the lab rider is
   * put ahead of it with the stated boosts, lights one and pushes (see `moveRider`).
   */
  readonly move?: MoveSpec;
  /**
   * How willing the computer riders are to work (B4): their hand-set numbers (`set`, the default),
   * nobody (`zero`) or everybody (`all`). Only a course with tactics reads them.
   */
  readonly willingness?: Willingness;
  /**
   * Ride the course with tactics off (default on): no move, no jobs, no alliances, no tactics record:
   * the race as it was before B4, on the same roster and track. For the proofs that are about the
   * catch-up help and nothing else.
   */
  readonly tactics?: boolean;
  /** The URL play-test: free leader pickups plus existing chase tactics. */
  readonly leaderFree?: boolean;
  readonly cooperation?: boolean;
  /** The intents the computer riders ride with (the lab's own table, to take one part of a behavior away); the shipped table when absent. */
  readonly intents?: IntentTable;
  readonly incident?: IncidentKind;
  /** Called once, with the race as the lone move is made (after the lab rider is placed). */
  readonly onMove?: (race: Race) => void;
  /** Called after every step with the race before it and the race after (a check on the ride). */
  readonly onStep?: (before: Race, after: Race) => void;
  /** Race seconds before the race is called off; the course's own cap when absent (tests lower it). */
  readonly capSeconds?: number;
  /**
   * Lab-only rule overrides, in force for the whole field for this one race and put back
   * afterwards: `noDraft` sets the draft's lateral window to 0 (nobody is ever in a wake; setting
   * maxReduction to 0 instead would divide by zero in the effort model).
   */
  readonly rules?: { readonly noDraft?: boolean };
}

export interface PlaceRow {
  readonly id: string;
  readonly place: number;
  readonly totalTime: number | null;
  readonly status: Result['status'];
}

export interface DropRecord {
  /** Race clock when it happened, where the player was, and where they were put. */
  readonly time: number;
  readonly from: number;
  readonly playerS: number;
  /** The gap actually set, seconds at the reference rider's speed (check value). */
  readonly gapSeconds: number;
  /** Riders in the group the player was riding with when it triggered (player included). */
  readonly groupSize: number;
  /** What the gap is measured against: that group (`own`), or, if they were alone, the nearest group. */
  readonly refKind: 'own' | 'ahead' | 'behind';
  readonly refSize: number;
  /** Seconds behind the median finish of the reference group (0 if ahead of it); null for a DQ. */
  readonly bunchGap: number | null;
  /** The old reading (printed only): within 1.5 s of that median. */
  readonly backWithin: boolean;
  /**
   * Recovered to the rear of the original group: finished legally no later than the reference
   * group's lower-80th-percentile finish plus 1.5 s (see `recoveredToRear`). The enforced reading.
   */
  readonly recovered: boolean;
  /** Fewer than two valid reference finishers: nothing to recover to, counted as not recovered. */
  readonly refThin: boolean;
}

export interface RaceRecord {
  /** The course it was ridden on. */
  readonly course: CourseId;
  readonly seed: number;
  readonly persona: PersonaId | StyleId;
  /** Riders in roster order (index 0 is the player). */
  readonly ids: readonly string[];
  readonly status: Result['status'];
  readonly place: number;
  /** Player's finish time including penalty seconds, null for a DQ. */
  readonly totalTime: number | null;
  readonly penaltySeconds: number;
  readonly places: readonly PlaceRow[];
  readonly winnerId: string;
  /** Third place's time minus first place's, among finishers. */
  readonly margin13: number | null;
  /** Player's total time minus the winner's, null when the player was disqualified. */
  readonly gapToWinner: number | null;
  readonly leadChanges: number;
  readonly secBunch: number;
  readonly secSolo: number;
  readonly secOff: number;
  /** Per rider (roster order): boosts burnt and cups taken. */
  readonly boosts: readonly number[];
  readonly cups: readonly number[];
  readonly busts: number;
  readonly bales: number;
  readonly shoulderSec: number;
  readonly draftSec: number;
  readonly pushSec: number;
  /** Seconds the player rode over the yellow line (left of `TUNING.centerline.overLineD`). */
  readonly lineSec: number;
  /** Seconds the player rode with no draft: out in the wind. */
  readonly windSec: number;
  /** Seconds held up behind a rider: within the bump length ahead and 0.5 m across. */
  readonly heldSec: number;
  /** The most boosts the player had burning at once. */
  readonly stackMax: number;
  /** Seconds before the line that the player's last boost ran out (0 if one was burning at the line). */
  readonly lastBoostOff: number;
  /** Seconds with a boost alight. */
  readonly boostSec: number;
  /** The player's Legs at the summit and at the line (0…1). */
  readonly legsSummit: number;
  readonly legsLine: number;
  /** The player's place on the road (1 = in front) when they reach the summit and the red kite. */
  readonly placeSummit: number;
  readonly placeKite: number;
  /** Where on the road (leader's distance, m) each lead change happened. */
  readonly leadChangeS: readonly number[];
  /** The race was called off at the time cap with the player still racing. */
  readonly timedOut: boolean;
  /** Riders whose finish was projected, not ridden to the line (a disqualified player is not one). */
  readonly projected: readonly string[];
  readonly bottle: boolean;
  /** Roster index of whoever took the KOM boost, or null. */
  readonly komBy: number | null;
  /** Roster index of whoever won each prime, in the order won (empty on a course without primes). */
  readonly primeWinners: readonly number[];
  /** The showing each of those was (`prime-flats#0`, `prime-surprise#0`), in the same order. */
  readonly primeIds: readonly string[];
  /** The wild cards the race was ridden with (what the seed drew, or what the options named). */
  readonly wild: Wild;
  /** Boosts the primes actually paid the lab rider (what the game paid, under the carry limit). */
  readonly primePaid: number;
  /** The rider was put on the front at the first prime's bell (`front` was asked for and happened). */
  readonly fronted: boolean;
  /** The lab rider made its move (`move` was asked for and the field got that far). */
  readonly moved: boolean;
  readonly drop?: DropRecord;
  readonly incident?: { readonly how: IncidentHow; readonly fired: boolean };
}

/** The bunch radar is sampled this often (steps), to keep a race cheap. */
const SITUATION_EVERY = 6;
/**
 * The lab rider put on the front is this far ahead of the leader, m. Measured (calm, 20 seeds, sprinting
 * rider): 5 m wins the prime 2 times of 20 (the field closes the 300 m), 8 m 1, 12 m 14, 16 m 16, 20 m 19.
 */
const FRONT_AHEAD = 12;

const tracks = new Map<CourseId, Track>();
const switched = new Map<string, Track>();

/** The course's track with its tactics switched off or on (cached: a course is looked up by identity). */
function tacticsTrack(id: CourseId | undefined, on: boolean): Track {
  const key = `${id ?? DEFAULT_COURSE_ID}:${on}`;
  let track = switched.get(key);
  if (!track) {
    const base = courseTrack(id);
    track = { ...base, course: { ...base.course, tactics: on } };
    switched.set(key, track);
  }
  return track;
}
/** The (cached) track for a course: the lab rides the same one all day. */
export function courseTrack(id: CourseId = DEFAULT_COURSE_ID): Track {
  let track = tracks.get(id);
  if (!track) {
    track = loadTrack(id);
    tracks.set(id, track);
  }
  return track;
}

/** Where a drop place is on this course: the (first) KOM, the kite, or a plain distance; null when the landmark is absent. */
export function dropDistance(at: DropPlace, track: Track): number | null {
  if (typeof at === 'number') return at;
  const { from, by } = typeof at === 'string' ? { from: at, by: 0 } : at;
  const piece = occurrences(track.course, from === 'summit' ? 'kom' : 'kite')[0];
  return piece ? piece.at + by : null;
}

/**
 * What the prime paid the player in this step, in boosts: the change in what the rider holds, less
 * everything else this step gave or took (a bottle, a cup, the KOM, a boost lit).
 */
function paidByPrime(before: Race, after: Race): number {
  const me = (r: Race): number => (r.riders[0] as Rider).effort.matches;
  let paid = me(after) - me(before);
  for (const e of after.events) {
    if (!('rider' in e) || e.rider !== 0) continue;
    if (e.type === 'attack') paid += 1;
    else if ((e.type === 'grab' || e.type === 'kom') && e.boost) paid -= 1;
    else if (e.type === 'pickup') paid -= 1;
  }
  return paid;
}

/** One race: a persona (and optionally a drop, an incident, an ablation) against a seeded field. */
export function playRace(options: PlayOptions): RaceRecord {
  if (!options.rules?.noDraft) return ride(options);
  const draft = TUNING.draft as { maxLateral: number };
  const saved = draft.maxLateral;
  draft.maxLateral = 0;
  try {
    return ride(options);
  } finally {
    draft.maxLateral = saved;
  }
}

function ride(options: PlayOptions): RaceRecord {
  // The lab's what-if (the slice with tactics) is off as shipped; an explicit `tactics: false` wins.
  const whatIf = options.tactics !== false && labTactics(options.course ?? DEFAULT_COURSE_ID);
  const track = leaderFreeTrack(
    lapsOf(
      options.tactics === false
        ? tacticsTrack(options.course, false)
        : whatIf
          ? tacticsTrack(options.course, true)
          : courseTrack(options.course),
      options.laps,
    ),
    options.cooperation || options.leaderFree,
  );
  const { seed, persona } = options;
  const varied = variedRoster(seed, track.course);
  const roster = withWillingness(
    fieldOf(whatIf ? sliceField(varied) : varied, options.field),
    options.willingness ?? 'set',
  );
  const ids = roster.map((r) => r.id);
  const wild = options.wild ?? drawWild(track.course.wild, seed);
  let race = createRace(track, roster, options.wind, wild, {
    refRule: options.refRule,
    effortMode: options.effortMode,
    cooperation: options.cooperation === true,
    seed,
  });
  if (options.start) {
    const { matches } = options.start;
    race = {
      ...race,
      riders: race.riders.map((r, i) => (i === 0 ? { ...r, effort: { ...r.effort, matches } } : r)),
    };
  }
  const botSeed = deriveSeed(seed, 'bot', persona);
  const bot =
    options.bot ??
    (isStyle(persona)
      ? makeStyleBot(persona, botSeed, options.flags ?? {})
      : persona === 'expert' && lateAttack(track.course.id)
        ? lateExpert(botSeed, options.flags ?? {})
        : makeBot(persona, botSeed, options.flags ?? {}));
  const incident = options.incident ? createIncident(options.incident, track) : null;
  const dropAt = options.drop ? dropDistance(options.drop.at, track) : null;

  const history: Race[] = [race];
  const n = roster.length;
  const boosts = new Array<number>(n).fill(0);
  const cups = new Array<number>(n).fill(0);
  let bales = 0;
  let shoulderSteps = 0;
  let draftSteps = 0;
  let pushSteps = 0;
  let lineSteps = 0;
  let windSteps = 0;
  let boostSteps = 0;
  let legsSummit = 0;
  let placeSummit = 0;
  let placeKite = 0;
  const kiteS = dropDistance('kite', track);
  const summitS = dropDistance('summit', track);
  const rank = (r: Race): number => {
    const p = r.riders[0] as Rider;
    return 1 + r.riders.filter((o) => o.s > p.s).length;
  };
  let komBy: number | null = null;
  const primeWinners: number[] = [];
  const primeIds: string[] = [];
  let primePaid = 0;
  const lead = createLeadTracker();
  let heldSteps = 0;
  let stackMax = 0;
  let lastBurn = 0;
  let secBunch = 0;
  let secSolo = 0;
  let secOff = 0;
  let drop: {
    time: number;
    from: number;
    playerS: number;
    gapSeconds: number;
    groupSize: number;
    reference: { kind: DropRecord['refKind']; riders: number[] };
  } | null = null;

  const bellAt = options.front
    ? (track.course.pieces.find((p) => p.kind === 'prime') as { at: number } | undefined)
    : undefined;
  let fronted = false;
  let moved = false;
  const movePhase: MovePhase = { fired: false, spent: false };

  const maxSteps = (options.capSeconds ?? raceCapSeconds(track.course)) / GAME.dt;
  for (let step = 0; step < maxSteps && race.phase === 'racing'; step++) {
    const player = race.riders[0] as Rider;
    if (options.drop && dropAt !== null && drop === null && player.s >= dropAt) {
      const moved = dropPlayer(race, track, options.drop.seconds);
      race = moved.race;
      history.length = 0;
      history.push(race);
      drop = {
        time: race.time,
        from: player.s,
        playerS: (race.riders[0] as Rider).s,
        gapSeconds: moved.gapSeconds,
        groupSize: moved.groupSize,
        reference: moved.reference,
      };
    }
    if (bellAt && !fronted) {
      const lead = Math.max(...race.riders.slice(1).map((r) => r.s));
      if (lead >= bellAt.at - GAME.prime.announce) {
        const front = race.riders.reduce((best, r) => (r.s > best.s ? r : best));
        race = {
          ...race,
          riders: race.riders.map((r, i) =>
            i === 0 ? { ...r, s: lead + (options.front?.ahead ?? FRONT_AHEAD), v: front.v } : r,
          ),
        };
        history.length = 0;
        history.push(race);
        fronted = true;
      }
    }
    if (options.move && !moved) {
      const ready = moveReady(race, options.move);
      if (ready) {
        race = placeMover(race, options.move);
        history.length = 0;
        history.push(race);
        moved = true;
        options.onMove?.(race);
      }
    }
    if (incident) race = incident.patch(race);
    const seen = history[Math.max(0, history.length - 1 - bot.delaySteps)] as Race;
    const view: BotView = { now: race, seen, track };
    const act = bot.act(view);
    const base = moved ? moveControl(act, race.riders[0] as Rider, movePhase) : act;
    const control = incident ? withIncident(incident, view, base) : base;
    const before = race;
    race = stepRace(race, control, track, options.intents);
    options.onStep?.(before, race);
    history.push(race);
    if (history.length > bot.delaySteps + 2) history.shift();

    for (const e of race.events) {
      if (e.type === 'attack') boosts[e.rider] = (boosts[e.rider] ?? 0) + 1;
      else if (e.type === 'pickup') cups[e.rider] = (cups[e.rider] ?? 0) + 1;
      else if (e.type === 'crash' && e.rider === 0) bales++;
      else if (e.type === 'kom') komBy = e.rider;
      else if (e.type === 'prime') {
        primeWinners.push(e.rider);
        primeIds.push(e.occurrence);
        if (e.rider === 0) primePaid += paidByPrime(before, race);
      }
    }
    const me = race.riders[0] as Rider;
    if (me.offRoad) shoulderSteps++;
    if (me.draft > 0) draftSteps++;
    if (me.pushing) pushSteps++;
    if (me.d < TUNING.centerline.overLineD) lineSteps++;
    if (me.draft === 0) windSteps++;
    if (me.effort.attackTimeLeft > 0) boostSteps++;
    const wasS = (history[history.length - 2] ?? race).riders[0]?.s ?? 0;
    if (summitS !== null && placeSummit === 0 && me.s >= summitS && wasS < summitS) {
      placeSummit = rank(race);
      legsSummit = me.effort.legs;
    }
    if (kiteS !== null && placeKite === 0 && me.s >= kiteS && wasS < kiteS) placeKite = rank(race);

    if (race.riders.some((r) => r.finishTime !== null)) lead.close();
    lead.update(
      race.time,
      race.riders.map((r) => r.s),
    );
    if (
      race.riders.some(
        (o) =>
          o !== me &&
          o.s > me.s &&
          o.s - me.s <= GAME.bump.length + 0.01 &&
          Math.abs(o.d - me.d) <= 0.5,
      )
    ) {
      heldSteps++;
    }
    stackMax = Math.max(stackMax, me.effort.stack);
    if (me.effort.attackTimeLeft > 0) lastBurn = race.time;

    if (step % SITUATION_EVERY === 0) {
      const sit = raceSituation(race, track);
      const mine = sit.groups.find((g) => g.hasPlayer);
      const tick = SITUATION_EVERY * GAME.dt;
      if (sit.offTheBack) secOff += tick;
      else if (mine && mine.size >= 2) secBunch += tick;
      else secSolo += tick;
    }
  }

  const timedOut = race.phase === 'racing';
  // Ride the rest of the field to the line first, so a finish is a real crossing wherever it can be.
  const settled = timedOut
    ? race
    : settleRace(race, track, undefined, options.onStep, options.intents);
  const projected = settled.riders
    .filter((r, i) => r.finishTime === null && !(i === 0 && r.penalty.disqualified))
    .map((r) => r.profile.id);
  const table = results(settled, track);
  const rows: PlaceRow[] = table.map((r) => ({
    id: r.id,
    place: r.place,
    totalTime: r.totalTime,
    status: r.status,
  }));
  const mine = table.find((r) => r.isPlayer) as Result;
  const first = table[0] as Result;
  const third = table[2];
  const finishers = table.filter((r) => r.status === 'finished');
  const margin13 =
    third && finishers.length >= 3 && third.totalTime !== null && first.totalTime !== null
      ? third.totalTime - first.totalTime
      : null;
  const final = race.riders[0] as Rider;

  let record: RaceRecord = {
    course: track.course.id,
    seed,
    persona,
    ids,
    status: mine.status,
    place: mine.place,
    totalTime: mine.totalTime,
    penaltySeconds: mine.penaltySeconds,
    places: rows,
    winnerId: first.id,
    margin13,
    gapToWinner:
      mine.totalTime !== null && first.totalTime !== null ? mine.totalTime - first.totalTime : null,
    leadChanges: lead.changes,
    secBunch,
    secSolo,
    secOff,
    boosts,
    cups,
    busts: final.penalty.busts,
    bales,
    shoulderSec: shoulderSteps * GAME.dt,
    draftSec: draftSteps * GAME.dt,
    pushSec: pushSteps * GAME.dt,
    lineSec: lineSteps * GAME.dt,
    windSec: windSteps * GAME.dt,
    heldSec: heldSteps * GAME.dt,
    stackMax,
    lastBoostOff: final.finishTime === null ? 0 : Math.max(0, final.finishTime - lastBurn),
    boostSec: boostSteps * GAME.dt,
    legsSummit,
    legsLine: final.effort.legs,
    placeSummit,
    placeKite,
    leadChangeS: [...lead.where],
    timedOut,
    projected,
    bottle: final.bottlesTaken.length > 0,
    komBy,
    primeWinners,
    primeIds,
    wild,
    primePaid,
    fronted,
    moved,
  };
  if (drop) {
    const totals = drop.reference.riders.flatMap((i) => {
      const row = table.find((r) => r.id === ids[i]);
      return row && row.totalTime !== null ? [row.totalTime] : [];
    });
    const gap = droppedGroupGap(mine.totalTime, totals);
    record = {
      ...record,
      drop: {
        time: drop.time,
        from: drop.from,
        playerS: drop.playerS,
        gapSeconds: drop.gapSeconds,
        groupSize: drop.groupSize,
        refKind: drop.reference.kind,
        refSize: drop.reference.riders.length,
        bunchGap: gap,
        backWithin: gap !== null && gap <= BACK_WITH_GROUP,
        recovered: recoveredToRear(mine.totalTime, totals),
        refThin: totals.length < 2,
      },
    };
  }
  if (incident) record = { ...record, incident: { how: incident.how(), fired: incident.fired() } };
  return record;
}
