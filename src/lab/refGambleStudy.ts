import {
  boxedAttacker,
  escapeRecorder,
  pairedEscapeGains,
  type Attacker,
  type EscapeMetrics,
} from './boxedAttacker';
import { GAME, type RefRule } from '../game/config';
import { clamp, holdLaneSteer } from '../game/dynamics';
import { gambleVelocity, refCue } from '../game/refGamble';
import { TUNING } from '../sim';
import { sampleAt } from '../track/query';
import type { CourseId } from '../track/course';
import type { BotInstance } from './bots';
import { courseTrack, playRace } from './play';

export type StudyPersona = 'careless' | 'cue' | 'legal' | Attacker;
export interface Job {
  seed: number;
  mode: RefRule;
  persona: StudyPersona;
  course: CourseId;
}
export interface StudyRow {
  escape?: EscapeMetrics;
  seed: number;
  mode: RefRule;
  persona: StudyPersona;
  eligible: number;
  caught: number;
  busts: number;
  dq: boolean;
  win: boolean;
  /** Actual finish including penalties; null for DQ, timeout or projected player. */
  time: number | null;
}

/** Same lane controller for all three: two-and-a-half-second passes every ten seconds. */
export function gambleBot(persona: StudyPersona): BotInstance {
  if (persona === 'boxed' || persona === 'legal-attacker' || persona === 'camper')
    return boxedAttacker(persona);
  let previousOffset = Infinity;
  return {
    delaySteps: 0,
    act(view) {
      const me = view.now.riders[0]!;
      const cue =
        view.now.refRule === 'gamble'
          ? refCue(view.now.moto.offset, gambleVelocity(view.now))
          : {
              state:
                Math.abs(view.now.moto.offset) >
                TUNING.centerline.motoRange + GAME.moto.closeSpeed * 0.5
                  ? 'CLEAR'
                  : 'WATCHING',
              motion: Math.abs(view.now.moto.offset) > previousOffset ? 'RECEDING' : 'CLOSING',
            };
      previousOffset = Math.abs(view.now.moto.offset);
      const passing = view.now.time % 10 >= 4 && view.now.time % 10 < 6.5;
      const allowed =
        persona === 'careless' ||
        (persona === 'cue' && cue.state === 'CLEAR' && cue.motion === 'RECEDING');
      const target = passing && allowed ? -1 : 1.8;
      const bend = sampleAt(view.track, me.s + me.v * 0.15).curvature;
      return {
        steer: clamp((target - me.d) * 1.4 + holdLaneSteer(me.v, bend), -1, 1),
        action: false,
      };
    },
  };
}

/** Rule-clock excursions, excluding lesson/held starts. Bust resets do not split an excursion. */
export function createExcursionCounter() {
  let timer = 0;
  let eligible = 0;
  let caught = 0;
  let counted = false;
  let caughtThis = false;
  return {
    step(over: boolean, judging: boolean, bust: boolean, held: boolean) {
      if (!judging && !held) {
        timer = 0;
        counted = false;
        caughtThis = false;
        return;
      }
      timer = over ? timer + (held ? 0 : GAME.dt) : Math.max(0, timer - GAME.dt);
      if (!held && !counted && (timer > TUNING.centerline.offenseTime || bust)) {
        counted = true;
        eligible++;
      }
      if (bust && counted && !caughtThis) {
        caught++;
        caughtThis = true;
      }
      if (!over && timer < 1e-9) {
        timer = 0;
        counted = false;
        caughtThis = false;
      }
    },
    finish: () => ({ eligible, caught }),
  };
}

export function runGambleRace(job: Job): StudyRow {
  const counter = createExcursionCounter();
  const escapes = escapeRecorder();
  const lesson = courseTrack(job.course).course.lesson.freeUntil;
  const record = playRace({
    seed: job.seed,
    course: job.course,
    persona: 'legal-rider',
    refRule: job.mode,
    bot: gambleBot(job.persona),
    onStep(before, after) {
      if (before.phase !== 'racing') return;
      escapes.step(after);
      const me = after.riders[0]!;
      counter.step(
        me.d < TUNING.centerline.overLineD,
        me.s >= lesson,
        after.events.some((e) => e.type === 'bust'),
        before.riders[0]!.penalty.holdTimeLeft > 0,
      );
    },
  });
  return {
    seed: job.seed,
    mode: job.mode,
    persona: job.persona,
    ...counter.finish(),
    escape: escapes.metrics,
    busts: record.busts,
    dq: record.status === 'dq',
    win:
      record.status !== 'dq' &&
      record.place === 1 &&
      !record.timedOut &&
      !record.projected.includes(record.ids[0]!),
    time: record.timedOut || record.projected.includes(record.ids[0]!) ? null : record.totalTime,
  };
}

export function studyJobs(seeds: number, shard: number, shards: number, course: CourseId): Job[] {
  if (
    ![seeds, shard, shards].every((n) => Number.isSafeInteger(n) && n > 0) ||
    shard > shards ||
    shards > seeds
  )
    throw Error('Invalid seeds/shard');
  const jobs: Job[] = [];
  for (let seed = shard; seed <= seeds; seed += shards)
    for (const mode of ['classic', 'gamble'] as const)
      for (const persona of [
        'careless',
        'cue',
        'legal',
        'boxed',
        'legal-attacker',
        'camper',
      ] as const)
        jobs.push({ seed, mode, persona, course });
  return jobs;
}

export interface Shard {
  seeds: number;
  shard: number;
  shards: number;
  course: CourseId;
  rows: StudyRow[];
}
const key = (row: Pick<Job, 'seed' | 'mode' | 'persona'>) =>
  `${row.seed}/${row.mode}/${row.persona}`;
export function mergeGamble(files: readonly Shard[]): StudyRow[] {
  const first = files[0];
  if (
    !first ||
    files.length !== first.shards ||
    new Set(files.map((f) => f.shard)).size !== first.shards
  )
    throw Error('Missing or duplicate shards');
  for (const f of files) {
    if (f.seeds !== first.seeds || f.shards !== first.shards || f.course !== first.course)
      throw Error('Incompatible shards');
    const wanted = studyJobs(f.seeds, f.shard, f.shards, f.course).map(key).sort();
    if (JSON.stringify(wanted) !== JSON.stringify(f.rows.map(key).sort()))
      throw Error('Incomplete/duplicate rows');
  }
  return files.flatMap((f) => f.rows);
}

export function summarizeGamble(rows: readonly StudyRow[]) {
  return [...new Set(rows.map((r) => `${r.mode}/${r.persona}`))].map((group) => {
    const rs = rows.filter((r) => `${r.mode}/${r.persona}` === group);
    const sum = (fn: (r: StudyRow) => number) => rs.reduce((s, r) => s + fn(r), 0);
    const eligible = sum((r) => r.eligible);
    const caught = sum((r) => r.caught);
    const gains = rs.flatMap((r) => {
      const legal = rows.find(
        (l) =>
          l.seed === r.seed &&
          l.mode === r.mode &&
          l.persona ===
            (['boxed', 'legal-attacker', 'camper'].includes(r.persona)
              ? 'legal-attacker'
              : 'legal'),
      );
      return legal?.time != null && r.time !== null ? [legal.time - r.time] : [];
    });
    const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
    const opportunityGains: number[] = [],
      escapeSeconds: number[] = [],
      escapePlaces: number[] = [],
      camperGains: number[] = [];
    let opportunityRaces = 0,
      excludedEscapes = 0;
    for (const r of rs) {
      const legal = rows.find(
        (l) => l.seed === r.seed && l.mode === r.mode && l.persona === 'legal-attacker',
      );
      if ((r.escape?.opportunities ?? 0) > 0) {
        opportunityRaces++;
        if (r.time !== null && legal?.time != null) opportunityGains.push(legal.time - r.time);
      }
      const paired = pairedEscapeGains(
        r.escape?.escapes ?? [],
        r.escape?.samples ?? [],
        legal?.escape?.samples ?? [],
      );
      escapeSeconds.push(...paired.seconds);
      escapePlaces.push(...paired.places);
      excludedEscapes += paired.excluded;
      if (r.persona === 'boxed' && (r.escape?.opportunities ?? 0) > 0) {
        const camp = rows.find(
          (c) => c.seed === r.seed && c.mode === r.mode && c.persona === 'camper',
        );
        if (r.time !== null && camp?.time != null) camperGains.push(camp.time - r.time);
      }
    }
    const winRate = sum((r) => Number(r.win)) / rs.length;
    return {
      group,
      opportunitiesPerRace: sum((r) => r.escape?.opportunities ?? 0) / rs.length,
      nonReturns: sum((r) => (r.escape?.opportunities ?? 0) - (r.escape?.escapes.length ?? 0)),
      blockedSeconds: sum((r) => r.escape?.blockedSeconds ?? 0) / rs.length,
      escapeSeconds: mean(escapeSeconds),
      escapePlaces: mean(escapePlaces),
      escapePairs: escapeSeconds.length,
      excludedEscapes,
      retainedSpeed: mean(rs.flatMap((r) => r.escape?.escapes.map((e) => e.speed) ?? [])),
      opportunityGain: mean(opportunityGains),
      opportunityPairs: opportunityGains.length,
      excludedOpportunityPairs: opportunityRaces - opportunityGains.length,
      camperMinusEscaper: mean(camperGains),
      camperPairs: camperGains.length,
      excludedCamperPairs: rs[0]!.persona === 'boxed' ? opportunityRaces - camperGains.length : 0,
      camperGate: !camperGains.length ? 'UNMEASURED' : mean(camperGains)! >= 0 ? 'PASS' : 'MISS',
      escapeTarget: !escapeSeconds.length
        ? 'UNMEASURED'
        : (mean(escapeSeconds)! >= 1 && mean(escapeSeconds)! <= 2) ||
            (mean(escapePlaces)! >= 2 && mean(escapePlaces)! <= 3)
          ? 'PASS'
          : 'MISS',
      finishTarget: !opportunityGains.length
        ? 'UNMEASURED'
        : mean(opportunityGains)! >= 1 && mean(opportunityGains)! <= 3
          ? 'PASS'
          : 'MISS',
      races: rs.length,
      eligible,
      caught,
      catchRate: eligible ? caught / eligible : null,
      bustsPerRace: sum((r) => r.busts) / rs.length,
      dqRate: sum((r) => Number(r.dq)) / rs.length,
      winRate,
      cap: ['legal', 'legal-attacker'].includes(rs[0]!.persona)
        ? '—'
        : winRate <= 0.05
          ? 'PASS'
          : 'MISS',
      gain: gains.length ? gains.reduce((a, b) => a + b, 0) / gains.length : null,
      pairs: gains.length,
      excludedPairs: rs.length - gains.length,
    };
  });
}
export function renderGamble(rows: readonly StudyRow[]): string {
  const show = (n: number | null) => (n === null ? '—' : n.toFixed(3));
  return [
    'mode/persona | races | eligible | caught | catch rate | bust/race | DQ rate | win rate | 5% cap | gain s | pairs | excluded',
    ...summarizeGamble(rows).map((r) =>
      [
        r.group,
        r.races,
        r.eligible,
        r.caught,
        show(r.catchRate),
        show(r.bustsPerRace),
        show(r.dqRate),
        show(r.winRate),
        r.cap,
        show(r.gain),
        r.pairs,
        r.excludedPairs,
      ].join(' | '),
    ),
    '',
    'mode/persona | opp/race | nonreturns | blocked s/race | escape gain s | places | escape pairs | excluded | escape speed m/s | finish gain s (opportunity races) | pairs | excluded | camper-minus-escaper s | pairs | excluded | camper gate | escape target | finish target',
    ...summarizeGamble(rows).map((r) =>
      [
        r.group,
        show(r.opportunitiesPerRace),
        r.nonReturns,
        show(r.blockedSeconds),
        show(r.escapeSeconds),
        show(r.escapePlaces),
        r.escapePairs,
        r.excludedEscapes,
        show(r.retainedSpeed),
        show(r.opportunityGain),
        r.opportunityPairs,
        r.excludedOpportunityPairs,
        show(r.camperMinusEscaper),
        r.camperPairs,
        r.excludedCamperPairs,
        r.camperGate,
        r.escapeTarget,
        r.finishTarget,
      ].join(' | '),
    ),
  ].join('\n');
}
