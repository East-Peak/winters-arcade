import { refDisplay } from '../app/refDisplay';
import { gambleVelocity } from '../game/refGamble';
import { GAME } from '../game/config';
import { clamp, holdLaneSteer } from '../game/dynamics';
import type { Race } from '../game/types';
import { sampleAt } from '../track/query';
import { TUNING } from '../sim';
import type { BotInstance } from './bots';
export type Attacker = 'boxed' | 'legal-attacker' | 'camper';

/** Matched resources, steering, push and attack policy; only permission to use the left lane differs. */
export function boxedAttacker(persona: Attacker): BotInstance {
  let passing = false;
  let blockers: number[] = [];
  return {
    delaySteps: 0,
    act({ now, track }) {
      const me = now.riders[0]!;
      const clear =
        now.refRule === 'gamble'
          ? refDisplay(now.refRule, now.moto.offset, gambleVelocity(now), me.d, me.s)!.state ===
            'CLEAR'
          : Math.abs(now.moto.offset) > TUNING.centerline.motoRange + GAME.moto.closeSpeed * 2;
      if (!passing && persona !== 'legal-attacker' && now.boxedIn && clear) {
        passing = true;
        blockers = now.riders.flatMap((r, i) => (i && r.s > me.s && r.s - me.s < 12 ? [i] : []));
      }
      const bodies = now.riders
        .slice(1)
        .filter((r) => r.finishTime === null && Math.abs(r.s - me.s) < 12);
      const open = (d: number) =>
        bodies.every(
          (r) => r.s < me.s - GAME.bump.length || Math.abs(r.d - d) > GAME.bump.width + 0.1,
        );
      // Fine enough to find every body-sized corridor, including beside the yellow line.
      const lanes = Array.from({ length: 37 }, (_, i) => -0.25 + i * 0.1);
      const legal = lanes.filter(open).sort((a, b) => Math.abs(a - me.d) - Math.abs(b - me.d))[0];
      const returnOpen = bodies.every(
        (r) => Math.abs(r.s - me.s) > GAME.bump.length || r.d < -1.5 || r.d > 0.85,
      );
      if (
        !clear ||
        (persona === 'boxed' &&
          me.d < 0 &&
          returnOpen &&
          blockers.every((i) => now.riders[i]!.s < me.s - GAME.bump.length))
      )
        passing = false;
      const target = passing
        ? -1
        : me.d < 0 && open(0.3)
          ? 0.3
          : (legal ?? (me.d < 0 ? 0.3 : clamp(me.d, 0.3, 3.3)));
      const laterallyClear = open(me.d);
      const bend = sampleAt(track, me.s + me.v * 0.15).curvature;
      return {
        steer: clamp((target - me.d) * 1.4 + holdLaneSteer(me.v, bend), -1, 1),
        action: laterallyClear && me.effort.attackTimeLeft === 0 && me.effort.matches > 0,
        push: laterallyClear,
        ease: passing && me.d >= 0 && !laterallyClear,
      };
    },
  };
}
export interface Sample {
  t: number;
  s: number;
  v: number;
  place: number;
}
export interface Escape {
  at: number;
  escapedAt: number;
  speed: number;
}
export interface EscapeMetrics {
  opportunities: number;
  blockedSeconds: number;
  escapes: Escape[];
  samples: Sample[];
}
export function escapeRecorder() {
  const metrics: EscapeMetrics = { opportunities: 0, blockedSeconds: 0, escapes: [], samples: [] };
  let pending: { at: number; bodies: number[] } | undefined;
  let wasBoxed = false;
  let clearFor = 1;
  let crossed = false;
  return {
    metrics,
    step(race: Race) {
      const me = race.riders[0]!;
      if (race.phase !== 'racing' || me.penalty.disqualified) return;
      if (Math.round(race.time / GAME.dt) % 6 === 0)
        metrics.samples.push({
          t: race.time,
          s: me.s,
          v: me.v,
          place: 1 + race.riders.slice(1).filter((r) => r.s > me.s).length,
        });
      if (!race.boxedIn) clearFor += GAME.dt;
      if (race.boxedIn) {
        metrics.blockedSeconds += GAME.dt;
        if (!wasBoxed && clearFor >= 0.3) {
          metrics.opportunities++;
          pending = {
            at: race.time,
            bodies: race.riders.flatMap((r, i) => (i && r.s > me.s && r.s - me.s < 12 ? [i] : [])),
          };
          crossed = false;
        }
        clearFor = 0;
      }
      wasBoxed = !!race.boxedIn;
      if (!pending) return;
      if (me.penalty.holdTimeLeft > 0) {
        pending = undefined;
        return;
      }
      if (me.d < -0.5) crossed = true;
      if (
        crossed &&
        me.d >= 0 &&
        me.d <= GAME.steering.roadEdge &&
        pending.bodies.length > 0 &&
        pending.bodies.every((i) => me.s - race.riders[i]!.s > GAME.bump.length)
      ) {
        metrics.escapes.push({ at: pending.at, escapedAt: race.time, speed: me.v });
        pending = undefined;
      }
    },
  };
}
/** Clock-aligned difference-in-differences, measured ten seconds after clearing the original bodies. */
export function pairedEscapeGains(
  escapes: readonly Escape[],
  samples: readonly Sample[],
  legal: readonly Sample[],
) {
  const seconds: number[] = [],
    places: number[] = [];
  let excluded = 0;
  const at = (xs: readonly Sample[], t: number) =>
    xs.find((x) => x.t >= t - 1e-7 && x.t < t + 0.101);
  for (const e of escapes) {
    const a = at(samples, e.at),
      b = at(legal, e.at),
      c = at(samples, e.escapedAt + 10),
      d = at(legal, e.escapedAt + 10);
    if (!a || !b || !c || !d) {
      excluded++;
      continue;
    }
    seconds.push((c.s - d.s - (a.s - b.s)) / Math.max(d.v, 1));
    places.push(d.place - c.place - (b.place - a.place));
  }
  return { seconds, places, excluded };
}
