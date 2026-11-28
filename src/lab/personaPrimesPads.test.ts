import { describe, expect, it } from 'vitest';
import { GAME } from '../game/config';
import { occurrences } from '../track/course';
import { createRace } from '../game/race';
import { CALM } from '../sim';
import { courseTrack, playRace, type PlayOptions } from './play';
import { makeBot, SKILLS, type HumanPersonaId } from './personas';
import { variedRoster } from './variation';
import type { AblationFlags, Skill } from './bots';

/*
 * Goal B3, item 6: on `winters` the personas that used to seek cups seek primes and pads. The first
 * two do none of it, the competent does it when it has a boost to spare, the expert does it with
 * more reach. The slice has neither, so none of this exists there (the balance check proves that).
 */
const track = courseTrack('winters');
const course = track.course;
const pads = occurrences(course, 'pad');
const primes = occurrences(course, 'prime');
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const SLOW = 300_000;

/** Where the lab rider's boosts land (its position when the boost lights), per race. */
function ignitions(
  persona: HumanPersonaId,
  seed: number,
  over: Partial<PlayOptions> = {},
): number[] {
  const at: number[] = [];
  playRace({
    seed,
    course: 'winters',
    persona,
    ...over,
    onStep: (before, after) => {
      over.onStep?.(before, after);
      if (after.events.some((e) => e.type === 'attack' && e.rider === 0))
        at.push(before.riders[0]!.s);
    },
  });
  return at;
}

const nearLine = (s: number, at: number): boolean =>
  at - s > 0 && at - s <= GAME.prime.sprintLead + 30;

describe('the personas and the primes', () => {
  it('the first-timer and the casual rider do none of it; the competent and the expert do', () => {
    expect(SKILLS['first-timer'].primes).toBeNull();
    expect(SKILLS['first-timer'].pads).toBeNull();
    expect(SKILLS.casual.primes).toBeNull();
    expect(SKILLS.casual.pads).toBeNull();
    // A boost to spare: they keep two for the finish.
    expect(SKILLS.competent.primes?.minBoosts).toBe(SKILLS.competent.reserve + 1);
    expect(SKILLS.expert.primes?.minBoosts).toBe(SKILLS.expert.reserve + 1);
    // The expert does it better: sees the front from further back, reaches for a pad from further out.
    expect(SKILLS.expert.primes!.field).toBeGreaterThan(SKILLS.competent.primes!.field);
    expect(SKILLS.expert.pads!.reach).toBeGreaterThan(SKILLS.competent.pads!.reach);
  });

  it(
    'the competent rider with a boost to spare sprints for a prime: a boost lands just before the line',
    () => {
      const sprinted = SEEDS.filter((seed) =>
        ignitions('competent', seed).some((s) => primes.some((p) => nearLine(s, p.at))),
      );
      expect(sprinted.length).toBeGreaterThanOrEqual(3);
    },
    SLOW,
  );

  it(
    'control: told to ignore primes, the same rider on the front with boosts to spare sprints for fewer of them',
    () => {
      // On the front at the bell, five boosts in hand: it has everything the habit asks for.
      const count = (flags: AblationFlags): number =>
        SEEDS.filter((seed) =>
          ignitions('competent', seed, {
            flags,
            front: { atPrimeBell: true },
            start: { matches: 5 },
          }).some((s) => nearLine(s, primes[0]!.at)),
        ).length;
      const sprints = count({});
      const ignores = count({ prime: 'ignore' });
      expect(sprints).toBeGreaterThanOrEqual(SEEDS.length - 2);
      expect(ignores).toBeLessThan(sprints - 3);
    },
    SLOW,
  );

  it(
    'a rider who never holds three boosts keeps them: no sprint for the first prime',
    () => {
      // Starting with two, and never picking one up before the line (a cup would make three).
      let kept = 0;
      for (const seed of SEEDS) {
        let most = 0;
        const lit = ignitions('competent', seed, {
          start: { matches: 2 },
          onStep: (before) => {
            if (before.riders[0]!.s < primes[0]!.at)
              most = Math.max(most, before.riders[0]!.effort.matches);
          },
        });
        if (most >= 3) continue;
        kept++;
        expect(
          lit.filter((s) => nearLine(s, primes[0]!.at)),
          `seed ${seed}`,
        ).toEqual([]);
      }
      expect(kept).toBeGreaterThanOrEqual(4);
    },
    SLOW,
  );
});

describe('the personas and the pads', () => {
  /**
   * The rider sits 10 m behind an attacker that is winding up, holding four boosts (two to spare).
   * It is `before` metres short of the pad's start. Whether it presses within a second of steps.
   */
  function pressesAt(before: number, persona: HumanPersonaId, habit: boolean): boolean {
    const pad = pads[0]!;
    let race = createRace(track, variedRoster(1, course), CALM);
    const s = pad.from - before;
    race = {
      ...race,
      riders: race.riders.map((r, i) =>
        i === 0
          ? { ...r, s, v: 25, d: 1.8, effort: { ...r.effort, matches: 4 } }
          : i === 1
            ? { ...r, s: s + 10, v: 25, d: 1.8, windUp: 0.5 }
            : { ...r, s: s - 200 - i * 10 },
      ),
    };
    const table = SKILLS as Record<HumanPersonaId, Skill>;
    const saved = table[persona];
    if (!habit) table[persona] = { ...saved, pads: null };
    try {
      const bot = makeBot(persona, 7, { prime: 'ignore' });
      for (let k = 0; k < 40; k++) {
        const control = bot.act({ now: race, seen: race, track });
        if (control.action) return true;
      }
      return false;
    } finally {
      table[persona] = saved;
    }
  }

  it('holds the boost it would light short of a pad, then lights it so the ignition lands on the pad', () => {
    // 60 m short at 25 m/s the ignition (a second on) would land 35 m short: wait.
    expect(pressesAt(60, 'competent', true)).toBe(false);
    // 20 m short it lands 5 m into the pad: wait still (a margin of 10 m into the pad).
    expect(pressesAt(20, 'competent', true)).toBe(false);
    // 5 m short it lands 20 m into the pad.
    expect(pressesAt(5, 'competent', true)).toBe(true);
    // Already on the pad.
    expect(pressesAt(-30, 'competent', true)).toBe(true);
  });

  it('control: without the habit the same rider presses at once, short of the pad', () => {
    expect(pressesAt(60, 'competent', false)).toBe(true);
  });

  it('reaches further: the expert waits where the competent rider (reach 100 m) no longer does', () => {
    // 130 m short: beyond the competent rider's reach, inside the expert's.
    expect(pressesAt(130, 'competent', true)).toBe(true);
    expect(pressesAt(130, 'expert', true)).toBe(false);
  });

  it('a rider with no pad habit (the casual rider) is not held either', () => {
    expect(SKILLS.casual.pads).toBeNull();
  });
});

describe('the personas and the surprise prime', () => {
  const TIMM = 1800;
  const nearSurprise = (s: number): boolean => nearLine(s, TIMM);

  it(
    'know nothing of where it is before its bell: the same ride whatever was drawn',
    () => {
      // The first set prime (1200) is ridden first, and the earliest bell of any place is at 1350.
      const trail = (surprise: number | null): number[] => {
        const seen: number[] = [];
        playRace({
          seed: 4,
          course: 'winters',
          persona: 'competent',
          wild: { surprise, musette: 'one' },
          capSeconds: 90,
          onStep: (before) => {
            if (Math.max(...before.riders.map((r) => r.s)) < 1340) seen.push(before.riders[0]!.s);
          },
        });
        return seen;
      };
      const base = trail(null);
      expect(base.length).toBeGreaterThan(300);
      for (const surprise of [1700, 1950, 4260, 5340]) expect(trail(surprise)).toEqual(base);
    },
    SLOW,
  );

  it(
    'sprint for it from its bell, as for any prime',
    () => {
      const count = (surprise: number | null): number =>
        SEEDS.filter((seed) =>
          ignitions('competent', seed, {
            wild: { surprise, musette: 'one' },
            start: { matches: 5 },
          }).some(nearSurprise),
        ).length;
      expect(count(TIMM)).toBeGreaterThan(count(null));
    },
    SLOW,
  );
});
