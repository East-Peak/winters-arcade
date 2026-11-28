import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CALM, type Wind } from '../sim';
import { occurrences } from '../track/course';
import { courseDefinition } from '../track/courses';
import { lap } from './decisions';
import { HUMAN_PERSONAS, type HumanPersonaId } from './personas';
import { courseTrack, playRace } from './play';
import { drawWild, MUSETTES, type Musette } from '../track/wild';

/**
 * The Goal B3 report table, produced from the lab on the tree it is run on. Skipped unless B3_REPORT
 * names a path (a markdown file is written there, and the same numbers as JSON beside it):
 *
 *   B3_REPORT=/tmp/b3.md npx vitest run src/lab/b3Report.test.ts
 *
 * It holds: lap times per persona per wind (mean and range), the 20 s list (the longest gap between
 * decision points per wind, and every gap over 15 s), who wins each set prime and how often (by
 * persona; the computer riders are the same races' other riders), and how often each pad is used
 * (a boost lit on it) by the lab rider and by the computer riders. The pad margin is the pad proof's
 * own measurement: `PAD_REPORT=/tmp/pads.json npx vitest run src/lab/padProofs.test.ts`.
 */
const course = courseDefinition('winters');
const track = courseTrack('winters');
const WINDS: readonly Wind[] = [CALM, ...course.winds.map((o) => o.wind)];
const windName = (w: Wind): string => (w.speed === 0 ? 'calm' : `${w.from}/${w.speed}`);
const LAP_SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];
const PRIME_SEEDS = Array.from({ length: 25 }, (_, i) => i + 1);
const primes = occurrences(course, 'prime');
const pads = occurrences(course, 'pad');
const SLOW = 900_000;

const one = (n: number): string => n.toFixed(1);

/** How often each musette is drawn, and where the surprise prime lands, over seeds 1 to `seeds`. */
function wildTable(seeds: number): {
  musette: Record<Musette, number>;
  stretches: { from: number; to: number; count: number }[];
  places: Record<number, number>;
} {
  const data = course.wild!;
  const musette: Record<Musette, number> = { one: 0, legs: 0, two: 0 };
  const stretches = data.surprise.map((s) => ({ ...s, count: 0 }));
  const places: Record<number, number> = {};
  for (let seed = 1; seed <= seeds; seed++) {
    const wild = drawWild(data, seed);
    musette[wild.musette]++;
    const at = wild.surprise as number;
    places[at] = (places[at] ?? 0) + 1;
    stretches.find((s) => at >= s.from && at <= s.to)!.count++;
  }
  return { musette, stretches, places };
}

/** The wild cards' lines for the report. */
function wildLines(seeds: number): string[] {
  const t = wildTable(seeds);
  return [
    `## Wild cards: the draw over seeds 1 to ${seeds}`,
    '',
    `- musette: ${MUSETTES.map((m) => `${m} ${t.musette[m]}`).join(', ')} (about 600, 300 and 100 in 1,000)`,
    `- surprise prime, by stretch: ${t.stretches.map((s) => `${s.from} to ${s.to}: ${s.count}`).join('; ')}`,
    `- surprise prime, by place (m: seeds): ${Object.entries(t.places)
      .map(([at, n]) => `${at}: ${n}`)
      .join(', ')}`,
  ];
}

describe('the wild cards over 1,000 seeds (always run: it is only the draw)', () => {
  const t = wildTable(1000);

  it('draws the musette near 600, 300 and 100', () => {
    expect(t.musette.one + t.musette.legs + t.musette.two).toBe(1000);
    expect(Math.abs(t.musette.one - 600)).toBeLessThan(45);
    expect(Math.abs(t.musette.legs - 300)).toBeLessThan(45);
    expect(Math.abs(t.musette.two - 100)).toBeLessThan(30);
  });

  it('lands the surprise prime in every listed stretch, about in proportion to its length', () => {
    const total = t.stretches.reduce((n, s) => n + (s.to - s.from), 0);
    for (const s of t.stretches) {
      expect(s.count).toBeGreaterThan(0);
      expect(Math.abs(s.count - (1000 * (s.to - s.from)) / total)).toBeLessThan(70);
    }
  });
});

describe.skipIf(!process.env.B3_REPORT)('the B3 report table', () => {
  it(
    'is written',
    () => {
      const out: string[] = ['# Goal B3 report table (from the lab)', ''];
      const json: Record<string, unknown> = {};

      out.push(...wildLines(1000), '');
      json.wild = wildTable(1000);

      // ---- lap times -------------------------------------------------------------
      out.push('## Lap times, seconds: mean (min to max), seeds 1 to 8', '');
      out.push(
        `| persona | ${WINDS.map(windName).join(' | ')} |`,
        `|---|${WINDS.map(() => '---|').join('')}`,
      );
      const lapTimes: Record<string, Record<string, number[]>> = {};
      for (const persona of HUMAN_PERSONAS) {
        const cells = WINDS.map((w) => {
          const t = LAP_SEEDS.map(
            (seed) => playRace({ seed, course: 'winters', persona, wind: w }).totalTime!,
          );
          (lapTimes[persona] ??= {})[windName(w)] = t;
          const mean = t.reduce((a, b) => a + b, 0) / t.length;
          return `${one(mean)} (${one(Math.min(...t))} to ${one(Math.max(...t))})`;
        });
        out.push(`| ${persona} | ${cells.join(' | ')} |`);
      }
      json.lapTimes = lapTimes;

      // ---- the 20 s list ---------------------------------------------------------
      out.push('', '## The 20 s list: competent lap, seeds 1 to 8', '');
      const gapList: Record<string, unknown> = {};
      for (const w of WINDS) {
        const laps = LAP_SEEDS.map((seed) => lap({ seed, wind: w }));
        const worst = new Map<string, number>();
        for (const l of laps)
          for (const g of l.gaps) {
            const key = `${g.from} -> ${g.to}`;
            worst.set(key, Math.max(worst.get(key) ?? 0, g.seconds));
          }
        const longest = Math.max(...laps.map((l) => l.longest.seconds));
        const over = [...worst.entries()].filter(([, s]) => s > 15);
        out.push(
          `- ${windName(w)}: longest ${one(longest)} s; gaps over 15 s: ${over.length === 0 ? 'none' : over.map(([k, s]) => `${k} ${one(s)}`).join('; ')}`,
        );
        gapList[windName(w)] = { longest, worst: Object.fromEntries(worst) };
      }
      json.gaps = gapList;

      // ---- primes and pads -------------------------------------------------------
      out.push(
        '',
        '## Who wins each set prime (races of 25 seeds in each of the four winds = 100 per persona)',
        '',
      );
      const primeWins: Record<string, Record<string, Record<string, number>>> = {};
      const padUse: Record<string, Record<string, { lab: number; field: number }>> = {};
      for (const persona of HUMAN_PERSONAS as readonly HumanPersonaId[]) {
        primeWins[persona] = {};
        padUse[persona] = {};
        for (const p of pads) padUse[persona][p.id] = { lab: 0, field: 0 };
        for (const w of WINDS)
          for (const seed of PRIME_SEEDS) {
            const lit = new Set<string>();
            const rec = playRace({
              seed,
              course: 'winters',
              persona,
              wind: w,
              onStep: (before, after) => {
                for (const e of after.events) {
                  if (e.type !== 'attack') continue;
                  const s = before.riders[e.rider]?.s ?? 0;
                  const pad = pads.find((p) => s >= p.from && s <= p.to);
                  if (pad) lit.add(`${e.rider === 0 ? 'lab' : 'field'}:${pad.id}`);
                }
              },
            });
            // The set primes only: the surprise prime is reported with the wild cards.
            rec.primeWinners.forEach((rider, i) => {
              const showing = rec.primeIds[i] ?? '';
              if (showing.startsWith('prime-surprise')) return;
              const id = showing.replace(/#\d+$/, '');
              const who = rider === 0 ? 'lab rider' : (rec.ids[rider] ?? '?');
              const row = ((primeWins[persona] as Record<string, Record<string, number>>)[id] ??=
                {});
              row[who] = (row[who] ?? 0) + 1;
            });
            for (const key of lit) {
              const [who, id] = key.split(':') as ['lab' | 'field', string];
              (padUse[persona] as Record<string, { lab: number; field: number }>)[id]![who]++;
            }
          }
        for (const p of primes) {
          const row = primeWins[persona]![p.id] ?? {};
          out.push(
            `- ${persona}, ${p.id}: ${Object.entries(row)
              .sort((a, b) => b[1] - a[1])
              .map(([k, n]) => `${k} ${n}`)
              .join(', ')}`,
          );
        }
      }
      json.primeWins = primeWins;

      out.push(
        '',
        '## Pad use: races (of 100 per persona) in which a boost was lit on the pad',
        '',
      );
      for (const persona of HUMAN_PERSONAS)
        out.push(
          `- ${persona}: ${pads.map((p) => `${p.id} lab ${padUse[persona]![p.id]!.lab}, any computer rider ${padUse[persona]![p.id]!.field}`).join('; ')}`,
        );
      json.padUse = padUse;
      out.push('', 'Pad margin: see the pad proof (`PAD_REPORT`).');

      const path = process.env.B3_REPORT as string;
      writeFileSync(path, out.join('\n') + '\n');
      writeFileSync(`${path}.json`, JSON.stringify(json, null, 1));
      expect(track.course.id).toBe('winters');
    },
    SLOW,
  );
});
