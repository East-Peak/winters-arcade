import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { CALM } from '../sim';
import { courseDefinition } from '../track/courses';
import { FRESH } from './b4Proofs';
import { withOverrides } from './league/knobs';
import { rideMove, studyWinds } from './moveStudy';
import { realRoots } from './overrides';
import { courseTrack } from './play';
import { pureWind, soloCost, withoutDraft } from './windStudy';

const SET = (process.env.CUP_SET ?? '').split(',').filter(Boolean);
const OUT = process.env.CUP_OUT ?? '.tmp/probe.json';

it.skipIf(process.env.CUP_WHAT !== 'b4')(
  'b4 survival under a cup rule',
  () => {
    const out = withOverrides(SET, realRoots(), () => {
      const winds = studyWinds();
      const res: Record<string, unknown> = {};
      for (const place of ['taper', 'pastKom'] as const) {
        const rows = winds.flatMap((wind) =>
          FRESH.map((seed) => rideMove(seed, place, wind, false, 'set')),
        );
        res[place] = {
          n: rows.length,
          away: rows.filter((r) => r.outcome === 'away').length,
          byWind: winds.map((w) => [
            w.name,
            rows.filter((r) => r.wind === w.name && r.outcome === 'away').length,
          ]),
        };
      }
      return res;
    });
    writeFileSync(OUT, JSON.stringify({ set: SET, ...out }));
  },
  3_600_000,
);

it.skipIf(process.env.CUP_WHAT !== 'wind')(
  'the solo wind cost under a cup rule',
  () => {
    const track = courseTrack('winters');
    const speeds = [...new Set(courseDefinition('winters').winds.map((o) => o.wind.speed))];
    const FLAT = { from: 150, length: 900 };
    const cost = (kind: 'head' | 'tail' | 'calm', speed: number) =>
      soloCost(
        track,
        kind === 'calm' ? CALM : pureWind(track, FLAT.from, kind, speed),
        FLAT.from,
        FLAT.length,
      );
    const out = withOverrides(SET, realRoots(), () => ({
      calm: cost('calm', 0),
      drafting: speeds.map((s) => ({ s, head: cost('head', s), tail: cost('tail', s) })),
      noDraft: speeds.map((s) => ({
        s,
        head: withoutDraft(() => cost('head', s)),
        tail: withoutDraft(() => cost('tail', s)),
        calm: withoutDraft(() => cost('calm', 0)),
      })),
    }));
    writeFileSync(OUT, JSON.stringify({ set: SET, ...out }));
  },
  3_600_000,
);
