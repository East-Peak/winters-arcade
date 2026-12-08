import { COURSE_IDS } from '../../track/courses';
import type { CourseId } from '../../track/course';
import { parseOverride } from '../overrides';
import { PERSONAS, type PersonaId } from '../personas';
import { STYLES, type StyleId } from '../styles';
import { KNOBS, type Knob } from './knobs';
import type { MeasureOptions, NightOptions } from './night';
import { problemById } from './problems';
import type { Shard } from './search';

/** The most threads a league run uses: the limit for one job on the shared second Mac. */
export const MAX_WORKERS = 4;

interface Common {
  readonly workers: number;
  /** The folder the run writes into (git-ignored). */
  readonly out: string;
}

export type LeagueArgs =
  | (Common & { readonly command: 'measure'; readonly measure: MeasureOptions })
  | (Common & { readonly command: 'search'; readonly night: NightOptions });

const SEARCH_ONLY = new Set([
  '--candidates',
  '--rungs',
  '--keep',
  '--finalists',
  '--holdout-races',
  '--balance-races',
  '--no-balance',
  '--knobs',
  '--shard',
]);
const MEASURE_ONLY = new Set(['--races', '--course', '--style']);

/** Reads `npm run league -- measure|search …`. Anything it does not recognize is an error. */
export function parseLeagueArgs(argv: readonly string[]): LeagueArgs {
  const [command, ...rest] = argv;
  if (command !== 'measure' && command !== 'search') {
    throw new Error('league: say what to do, measure or search');
  }
  let workers = MAX_WORKERS;
  let out = 'league-out';
  let seed = 1;
  let field: number | undefined;
  let laps: number | undefined;
  let races = 100;
  // Berkeley has no enforced targets yet: the default league measures the two courses that do.
  // `--course berkeley` still names it.
  let courses: CourseId[] = COURSE_IDS.filter((id) => id !== 'berkeley');
  let styles: (PersonaId | StyleId)[] = [...STYLES];
  const set: string[] = [];
  let problem = 'slice-attacker';
  let asked = false;
  let candidates = 96;
  let rungs = [16, 48, 144];
  let keep = 1 / 3;
  let finalists = 3;
  let holdoutRaces = 304;
  let balanceRaces = 500;
  let knobs: Knob[] | undefined;
  let shard: Shard | undefined;

  for (let i = 0; i < rest.length; i++) {
    const flag = rest[i] as string;
    if (command === 'measure' && SEARCH_ONLY.has(flag))
      throw new Error(`${flag} is only for search`);
    if (command === 'search' && MEASURE_ONLY.has(flag))
      throw new Error(`${flag} is only for measure`);
    const value = (): string => {
      const v = rest[++i];
      if (v === undefined) throw new Error(`${flag} needs a value`);
      return v;
    };
    const count = (min: number): number => {
      const raw = value();
      const n = Number(raw);
      if (!Number.isInteger(n) || n < min) {
        throw new Error(
          min <= 1
            ? `${flag} needs a ${min === 1 ? 'positive' : 'non-negative'} integer, got "${raw}"`
            : `${flag} needs a whole number, at least ${min}, got "${raw}"`,
        );
      }
      return n;
    };
    switch (flag) {
      case '--workers':
        workers = count(1);
        if (workers > MAX_WORKERS) throw new Error(`--workers: at most ${MAX_WORKERS}`);
        break;
      case '--out':
        out = value();
        break;
      case '--seed':
        seed = count(0);
        break;
      case '--field':
        field = count(2);
        break;
      case '--laps':
        laps = count(1);
        break;
      case '--races':
        races = count(1);
        break;
      case '--course':
        courses = value().split(',') as CourseId[];
        for (const c of courses) {
          if (!COURSE_IDS.includes(c)) {
            throw new Error(`unknown course "${c}" (one of ${COURSE_IDS.join(', ')})`);
          }
        }
        break;
      case '--style': {
        const known: readonly string[] = [...STYLES, ...PERSONAS];
        styles = value().split(',') as (PersonaId | StyleId)[];
        for (const s of styles) {
          if (!known.includes(s))
            throw new Error(`unknown style "${s}" (one of ${known.join(', ')})`);
        }
        break;
      }
      case '--set': {
        const spec = value();
        parseOverride(spec);
        set.push(spec);
        break;
      }
      case '--problem':
        problem = problemById(value()).id;
        asked = true;
        break;
      case '--candidates':
        candidates = count(0);
        break;
      case '--rungs': {
        const raw = value();
        rungs = raw.split(',').map(Number);
        const rising = rungs.every(
          (n, k) => Number.isInteger(n) && n > 0 && (k === 0 || n > (rungs[k - 1] as number)),
        );
        if (!rising)
          throw new Error(`--rungs needs rising race counts like 16,48,144, got "${raw}"`);
        break;
      }
      case '--keep':
        keep = Number(value());
        if (!(keep > 0 && keep < 1)) throw new Error('--keep needs a share between 0 and 1');
        break;
      case '--finalists':
        finalists = count(1);
        break;
      case '--holdout-races':
        holdoutRaces = count(1);
        break;
      case '--balance-races':
        balanceRaces = count(1);
        break;
      case '--knobs':
        knobs = value()
          .split(',')
          .map((path) => {
            const knob = KNOBS.find((k) => k.path === path);
            if (!knob)
              throw new Error(`unknown knob "${path}" (see KNOBS in src/lab/league/knobs.ts)`);
            return knob;
          });
        break;
      case '--shard': {
        const raw = value();
        const [index, of] = raw.split('/').map(Number) as [number, number];
        const whole = (n: number): boolean => Number.isInteger(n) && n >= 1;
        if (!/^\d+\/\d+$/.test(raw) || !whole(index) || !whole(of) || index > of) {
          throw new Error(`--shard needs i/n with 1 <= i <= n, like 2/4, got "${raw}"`);
        }
        shard = { index, of };
        break;
      }
      case '--no-balance':
        balanceRaces = 0;
        break;
      default:
        throw new Error(`unknown option ${flag}`);
    }
  }

  // A problem names the field and laps it is about; the command line overrides either.
  const own = problemById(problem);
  field ??= own.setup?.field;
  laps ??= own.setup?.laps;
  knobs ??= own.knobs?.map((path) => KNOBS.find((k) => k.path === path) as Knob);
  const sizes = {
    ...(field !== undefined && { field }),
    ...(laps !== undefined && { laps }),
  };
  if (command === 'measure') {
    return {
      command,
      workers,
      out,
      measure: {
        races,
        seed,
        courses,
        styles,
        set,
        ...(asked && { cells: problemById(problem).cells }),
        ...sizes,
      },
    };
  }
  return {
    command,
    workers,
    out,
    night: {
      problem,
      seed,
      candidates,
      rungs,
      keep,
      finalists,
      holdoutRaces,
      balanceRaces,
      ...(knobs && { knobs }),
      ...(shard && { shard }),
      ...(set.length > 0 && { fixed: set }),
      ...sizes,
    },
  };
}
