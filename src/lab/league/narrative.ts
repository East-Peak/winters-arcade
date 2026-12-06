import { CONTENDER_SECONDS } from './quality';
import type { ToldRace } from './run';
import type { RaceTrace } from './trace';

/** A leader this far ahead of the next rider (s) has gone clear; under `CAUGHT` the field is back on. */
const CLEAR = 2;
const CAUGHT = 1;
/** The player this far behind the leader (s) has lost the front; under `BACK` they are in it again. */
const LOST = 3;
const BACK = 1.5;
/** More lead changes than this and only the first and last few are told. */
const MOST_TAKES = 8;
const FIRST_TAKES = 3;
const LAST_TAKES = 4;

/** Race time as m:ss. */
export function clock(seconds: number): string {
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

function ordinal(n: number): string {
  const tens = n % 100;
  const suffix = tens >= 11 && tens <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
  return `${n}${suffix}`;
}

interface Line {
  readonly t: number;
  readonly text: string;
}

function leadLines(trace: RaceTrace, name: (i: number) => string): Line[] {
  const takes = trace.takes.map((take) => ({
    t: take.t,
    text: `${name(take.rider)} ${take.rider === 0 ? 'take' : 'takes'} the lead at ${take.s.toFixed(0)} m`,
  }));
  const start = {
    t: 0,
    text: `${name(trace.opening)} ${trace.opening === 0 ? 'lead' : 'leads'} from the start`,
  };
  if (takes.length <= MOST_TAKES) return [start, ...takes];
  const hidden = takes.length - FIRST_TAKES - LAST_TAKES;
  const after = takes[FIRST_TAKES - 1] as Line;
  return [
    start,
    ...takes.slice(0, FIRST_TAKES),
    { t: after.t, text: `\u0000… ${hidden} more lead changes …` },
    ...takes.slice(-LAST_TAKES),
  ];
}

/** Going clear and being caught; the player losing the front and coming back. With hysteresis, so each is said once. */
function gapLines(trace: RaceTrace, name: (i: number) => string): Line[] {
  const out: Line[] = [];
  let away: { rider: number; most: number } | null = null;
  let lost: { most: number } | null = null;
  for (const s of trace.samples) {
    if (away && (s.leader !== away.rider || s.clear < CAUGHT)) {
      const had = away.rider === 0 ? 'you' : 'it';
      out.push({
        t: s.t,
        text: `the field is back on ${name(away.rider)} (most ${had} had: ${away.most.toFixed(1)} s)`,
      });
      away = null;
    }
    if (away) away.most = Math.max(away.most, s.clear);
    else if (s.clear >= CLEAR) {
      away = { rider: s.leader, most: s.clear };
      out.push({
        t: s.t,
        text: `${name(s.leader)} ${s.leader === 0 ? 'are' : 'is'} clear: ${s.clear.toFixed(1)} s on the next rider`,
      });
    }

    if (lost && s.gap < BACK) {
      out.push({ t: s.t, text: `you are back in it (furthest back: ${lost.most.toFixed(1)} s)` });
      lost = null;
    }
    if (lost) lost.most = Math.max(lost.most, s.gap);
    else if (s.gap >= LOST) {
      lost = { most: s.gap };
      out.push({
        t: s.t,
        text: `you lose the front: ${s.gap.toFixed(1)} s behind ${name(s.leader)}, ${ordinal(s.place)} on the road`,
      });
    }
  }
  return out;
}

function momentLines(trace: RaceTrace, name: (i: number) => string): Line[] {
  return trace.moments.flatMap((m): Line[] => {
    const at = `at ${m.s.toFixed(0)} m`;
    switch (m.kind) {
      case 'kom':
        return [{ t: m.t, text: `KOM: ${name(m.rider)}` }];
      case 'prime':
        return [{ t: m.t, text: `prime: ${name(m.rider)}` }];
      case 'bust':
        return [{ t: m.t, text: `you are busted by the ref ${at}` }];
      case 'dq':
        return [{ t: m.t, text: `you are disqualified ${at}` }];
      case 'crash':
        return m.rider === 0 ? [{ t: m.t, text: `you hit the bales ${at}` }] : [];
      default:
        return [];
    }
  });
}

function kmLine(trace: RaceTrace, name: (i: number) => string): Line[] {
  const km = trace.km;
  if (!km) return [];
  const order = km.behind
    .map((behind, rider) => ({ behind, rider }))
    .sort((a, b) => a.behind - b.behind);
  const leader = order[0] as { rider: number };
  const others = order.filter((o) => o.behind <= CONTENDER_SECONDS).length - 1;
  const within = others === 0 ? 'nobody else' : others === 1 ? '1 other' : `${others} others`;
  const next = order
    .slice(1, 3)
    .map((o) => `${name(o.rider)} +${o.behind.toFixed(1)}`)
    .join(', ');
  return [
    {
      t: km.t,
      text:
        `${km.toGo.toFixed(0)} m to go: ${name(leader.rider)} ${leader.rider === 0 ? 'lead' : 'leads'}; ` +
        `${within} within ${CONTENDER_SECONDS} s (next: ${next})`,
    },
  ];
}

/**
 * One race as a short text timeline: who led and when it changed, who went clear, where the
 * player was, what the ref did, the last kilometre, the finish order and the race's quality
 * numbers. Built from the record and the trace alone, so the same race always tells the same.
 */
export function narrate({ record, trace, quality }: ToldRace): string[] {
  const name = (i: number): string => trace.ids[i] ?? `rider ${i}`;
  const ending =
    record.status === 'dq'
      ? 'disqualified'
      : record.place === 1
        ? `won by ${(quality.winMargin ?? 0).toFixed(2)} s`
        : `${(record.gapToWinner ?? 0).toFixed(2)} s behind the winner`;
  const head =
    `${record.course} · ${record.persona} · seed ${record.seed} · ${record.ids.length} riders · ` +
    (record.status === 'dq'
      ? ending
      : `${ordinal(record.place)} of ${record.ids.length}, ${ending}`);

  const boosts = trace.moments.filter((m) => m.kind === 'attack');
  const mine = boosts.filter((m) => m.rider === 0);
  const boostLine =
    boosts.length === 0
      ? []
      : [
          `  boosts: you ${mine.length}` +
            (mine.length > 0 ? ` (${mine.map((m) => clock(m.t)).join(' ')})` : '') +
            ` · the field ${boosts.length - mine.length}`,
        ];

  const timeline = [
    ...leadLines(trace, name),
    ...gapLines(trace, name),
    ...momentLines(trace, name),
    ...kmLine(trace, name),
  ]
    .map((line, i) => ({ ...line, i }))
    .sort((a, b) => a.t - b.t || a.i - b.i)
    .map((line) =>
      line.text.startsWith('\u0000')
        ? `        ${line.text.slice(1)}`
        : `  ${clock(line.t)}  ${line.text}`,
    );

  const first = record.places[0]?.totalTime ?? null;
  const finish = record.places
    .map((p, i) =>
      p.totalTime === null || first === null
        ? `${p.id} ${p.status}`
        : i === 0
          ? `${p.id} ${p.totalTime.toFixed(1)}`
          : `${p.id} +${(p.totalTime - first).toFixed(2)}`,
    )
    .join(' · ');

  const share = (x: number): string => `${(x * 100).toFixed(0)} %`;
  const toGo = trace.km ? trace.km.toGo.toFixed(0) : '1000';
  const score =
    `  score: ${quality.leadChanges} lead change${quality.leadChanges === 1 ? '' : 's'} · ` +
    `${quality.contenders} contender${quality.contenders === 1 ? '' : 's'} at ${toGo} m · ` +
    (quality.decidedAt === null
      ? 'nobody finished'
      : `decided ${quality.decidedAt.toFixed(0)} m out`) +
    ` · bunch ${share(quality.bunch)} / solo ${share(quality.solo)} / off ${share(quality.off)}`;

  return [head, ...boostLine, ...timeline, `  line  ${finish}`, score];
}
