import { GAME } from '../game/config';
import { createRace, results, settleRace, stepRace, type Result } from '../game/race';
import { raceSituation } from '../game/situation';
import type { Race, Rider } from '../game/types';
import { TUNING } from '../sim';
import { loadSliceTrack, type Track } from '../track';
import type { AblationFlags, BotView } from './bots';
import { createIncident, withIncident, type IncidentHow, type IncidentKind } from './incidents';
import { makeBot, type PersonaId } from './personas';
import { deriveSeed } from './rng';
import { variedRoster } from './variation';

export type DropPlace = 'summit' | 'kite' | number;

export interface PlayOptions {
  /** The race seed: roster, bot sloppiness and everything else derive from it. */
  readonly seed: number;
  readonly persona: PersonaId;
  readonly flags?: AblationFlags;
  /** Set the player back this many seconds behind the tail of their group when they reach `at`. */
  readonly drop?: { readonly seconds: number; readonly at: DropPlace };
  readonly incident?: IncidentKind;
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
  /** Riders in the group the player was riding with (player included). */
  readonly groupSize: number;
  /** Seconds the player finished behind the tail of the bunch (0 if not behind); null if never measured. */
  readonly bunchGap: number | null;
  readonly bunchSize: number | null;
  readonly backWithin: boolean;
}

export interface RaceRecord {
  readonly seed: number;
  readonly persona: PersonaId;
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
  readonly bottle: boolean;
  /** Roster index of whoever took the KOM boost, or null. */
  readonly komBy: number | null;
  readonly drop?: DropRecord;
  readonly incident?: { readonly how: IncidentHow; readonly fired: boolean };
}

/** Race seconds of the player's race before it is called off (it never gets near this). */
const MAX_SECONDS = 400;
/** The bunch radar is sampled this often (steps), to keep a race cheap. */
const SITUATION_EVERY = 6;
/** A new leader must hold the front this long to count as a lead change, s. */
const LEAD_HOLD = 0.5;
/** "Back with the bunch" means finishing within this many seconds of its tail. */
export const BACK_WITH_BUNCH = 1.5;
/** The post-finish ride that finds the bunch is cut off after this many seconds. */
const BUNCH_LOOKAHEAD = 60;
const BUNCH_TICK = 0.1;

let cachedTrack: Track | null = null;
export function sliceTrack(): Track {
  cachedTrack ??= loadSliceTrack();
  return cachedTrack;
}

function dropDistance(at: DropPlace, track: Track): number {
  if (typeof at === 'number') return at;
  return at === 'summit'
    ? track.landmarks.summit
    : track.landmarks.finish - GAME.lastKilometre.before;
}

/**
 * Sets the player back so they are `seconds` behind the tail of the group they were
 * riding in. The tail is the rearmost rider of that group (the player included — a player
 * already at the back of their group drops `seconds` further). "Seconds" is metres over
 * the tail's own speed. The player keeps their lane, Legs and boosts and is given the
 * tail's speed. If that spot is on top of someone they slide back 2.5 m at a time.
 */
export function dropPlayer(
  race: Race,
  track: Track,
  seconds: number,
): { race: Race; groupSize: number; gapSeconds: number } {
  const player = race.riders[0] as Rider;
  const situation = raceSituation(race, track);
  const group = situation.groups.find((g) => g.hasPlayer);
  const members = (group?.riders ?? []).map((m) => race.riders[m.kit] as Rider);
  const tail = members.reduce((back, r) => (r.s < back.s ? r : back), player);
  const speed = Math.max(tail.v, 1);
  let s = tail.s - seconds * speed;
  const blocked = (): boolean =>
    race.riders.some(
      (r) =>
        r !== player &&
        Math.abs(r.s - s) < GAME.bump.length * 1.3 &&
        Math.abs(r.d - player.d) < GAME.bump.width * 2,
    );
  while (blocked() && s > 0) s -= 2.5;
  const riders = race.riders.map((r, i) => (i === 0 ? { ...r, s, v: speed } : r));
  return {
    race: { ...race, riders },
    groupSize: members.length,
    gapSeconds: (tail.s - s) / speed,
  };
}

/**
 * Rides the field home after the player's race to find the bunch: at each tenth of a
 * second the groups are read with `raceSituation`; the bunch is the largest group (the
 * front one on ties); the first moment its tail has crossed the line, the player's gap is
 * their total time minus that tail's finish time (0 if they were ahead of it).
 */
function bunchAtTheLine(
  race: Race,
  track: Track,
  playerTotal: number | null,
): { gap: number | null; size: number | null } {
  if (playerTotal === null) return { gap: null, size: null };
  let current = race;
  for (let i = 0; i < BUNCH_LOOKAHEAD / BUNCH_TICK; i++) {
    const { groups } = raceSituation(current, track);
    let bunch = groups[0];
    for (const g of groups) if (bunch && g.size > bunch.size) bunch = g;
    const tail = bunch ? bunch.riders[bunch.riders.length - 1] : undefined;
    const rider = tail ? (current.riders[tail.kit] as Rider) : undefined;
    if (bunch && rider && rider.finishTime !== null) {
      const tailTotal = rider.finishTime + (rider.isPlayer ? rider.penalty.penaltySeconds : 0);
      return { gap: Math.max(0, playerTotal - tailTotal), size: bunch.size };
    }
    current = settleRace(current, track, BUNCH_TICK);
  }
  return { gap: null, size: null };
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
  const track = sliceTrack();
  const { seed, persona } = options;
  const roster = variedRoster(seed);
  const ids = roster.map((r) => r.id);
  let race = createRace(roster);
  const bot = makeBot(persona, deriveSeed(seed, 'bot', persona), options.flags ?? {});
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
  let boostSteps = 0;
  let legsSummit = 0;
  let placeSummit = 0;
  let placeKite = 0;
  const leadChangeS: number[] = [];
  const kiteS = track.landmarks.finish - GAME.lastKilometre.before;
  const rank = (r: Race): number => {
    const p = r.riders[0] as Rider;
    return 1 + r.riders.filter((o) => o.s > p.s).length;
  };
  let komBy: number | null = null;
  let leader: number | null = null;
  let candidate = -1;
  let candidateSince = 0;
  let leadChanges = 0;
  let leadOpen = true;
  let secBunch = 0;
  let secSolo = 0;
  let secOff = 0;
  let drop: Omit<DropRecord, 'bunchGap' | 'bunchSize' | 'backWithin'> | null = null;

  for (let step = 0; step < MAX_SECONDS / GAME.dt && race.phase === 'racing'; step++) {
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
      };
    }
    if (incident) race = incident.patch(race);
    const seen = history[Math.max(0, history.length - 1 - bot.delaySteps)] as Race;
    const view: BotView = { now: race, seen, track };
    const base = bot.act(view);
    const control = incident ? withIncident(incident, view, base) : base;
    race = stepRace(race, control, track);
    history.push(race);
    if (history.length > bot.delaySteps + 2) history.shift();

    for (const e of race.events) {
      if (e.type === 'attack') boosts[e.rider] = (boosts[e.rider] ?? 0) + 1;
      else if (e.type === 'pickup') cups[e.rider] = (cups[e.rider] ?? 0) + 1;
      else if (e.type === 'crash' && e.rider === 0) bales++;
      else if (e.type === 'kom') komBy = e.rider;
    }
    const me = race.riders[0] as Rider;
    if (me.offRoad) shoulderSteps++;
    if (me.draft > 0) draftSteps++;
    if (me.pushing) pushSteps++;
    if (me.effort.attackTimeLeft > 0) boostSteps++;
    const wasS = (history[history.length - 2] ?? race).riders[0]?.s ?? 0;
    if (placeSummit === 0 && me.s >= track.landmarks.summit && wasS < track.landmarks.summit) {
      placeSummit = rank(race);
      legsSummit = me.effort.legs;
    }
    if (placeKite === 0 && me.s >= kiteS && wasS < kiteS) placeKite = rank(race);

    if (leadOpen) {
      if (race.riders.some((r) => r.finishTime !== null)) leadOpen = false;
      else {
        let front = 0;
        race.riders.forEach((r, i) => {
          if (r.s > (race.riders[front] as Rider).s) front = i;
        });
        if (leader === null) {
          leader = front;
          candidate = front;
        } else if (front === leader) candidate = front;
        else if (front !== candidate) {
          candidate = front;
          candidateSince = race.time;
        } else if (race.time - candidateSince >= LEAD_HOLD) {
          leader = front;
          leadChanges++;
          leadChangeS.push((race.riders[front] as Rider).s);
        }
      }
    }

    if (step % SITUATION_EVERY === 0) {
      const sit = raceSituation(race, track);
      const mine = sit.groups.find((g) => g.hasPlayer);
      const tick = SITUATION_EVERY * GAME.dt;
      if (sit.offTheBack) secOff += tick;
      else if (mine && mine.size >= 2) secBunch += tick;
      else secSolo += tick;
    }
  }

  const table = results(race, track);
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
    leadChanges,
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
    boostSec: boostSteps * GAME.dt,
    legsSummit,
    legsLine: final.effort.legs,
    placeSummit,
    placeKite,
    leadChangeS,
    bottle: final.bottleTaken,
    komBy,
  };
  if (drop) {
    const bunch = bunchAtTheLine(race, track, mine.totalTime);
    record = {
      ...record,
      drop: {
        ...drop,
        bunchGap: bunch.gap,
        bunchSize: bunch.size,
        backWithin: bunch.gap !== null && bunch.gap <= BACK_WITH_BUNCH,
      },
    };
  }
  if (incident) record = { ...record, incident: { how: incident.how(), fired: incident.fired() } };
  return record;
}
