// Pure CLI planning: no Playwright, filesystem, or subprocess imports.
const MOBILE_FLAGS = [
  '--no-playthrough',
  '--allow-fallback-fonts',
  '--pause-only',
  '--bubble-only',
  '--touch-only',
];
function value(args, i) {
  if (!args[i + 1] || args[i + 1].startsWith('--')) throw new Error(`Missing value for ${args[i]}`);
  return args[i + 1];
}
export function parseSelection(args) {
  const result = { list: false };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--list-profiles') result.list = true;
    else if (MOBILE_FLAGS.includes(arg)) continue;
    else if (arg === '--course')
      value(args, i++); // Consumed by checkCourse.mjs.
    else if (['--profile', '--shard', '--only'].includes(arg)) {
      if (result.profile !== undefined || result.shard !== undefined || result.only !== undefined)
        throw new Error('Use only one of --profile, --shard, or --only');
      const next = value(args, i++);
      if (arg === '--shard') {
        if (!/^[1-9]\d*\/[1-9]\d*$/.test(next)) throw new Error('Shard must be i/n (1-based)');
        const [index, count] = next.split('/').map(Number);
        if (!Number.isSafeInteger(index) || !Number.isSafeInteger(count) || index > count)
          throw new Error('Invalid shard range');
        result.shard = { index, count };
      } else result[arg.slice(2)] = next;
    } else throw new Error(`Unknown option: ${arg}`);
  }
  return result;
}
export function selectProfiles(names, selection) {
  if (selection.profile !== undefined) {
    if (!names.includes(selection.profile))
      throw new Error(`Unknown profile: ${selection.profile}. Available: ${names.join(', ')}`);
    return [selection.profile];
  }
  if (selection.shard) {
    const { index, count } = selection.shard;
    if (count > names.length)
      throw new Error(`At most ${names.length} nonempty shards are available`);
    return names.filter((_, i) => i % count === index - 1);
  }
  if (selection.only !== undefined)
    return names.filter((name) => name.toLowerCase().includes(selection.only.toLowerCase()));
  return [...names];
}
export function parseGateArgs(args) {
  const result = { concurrency: 4, since: undefined };
  const seen = new Set();
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (!['--concurrency', '--since'].includes(arg) || seen.has(arg))
      throw new Error(`Unknown or repeated option: ${arg}`);
    seen.add(arg);
    const next = value(args, i++);
    if (arg === '--since') result.since = next;
    else {
      if (!/^[1-9]\d*$/.test(next) || !Number.isSafeInteger(Number(next)))
        throw new Error('Concurrency must be a positive integer');
      result.concurrency = Number(next);
    }
  }
  return result;
}
export const ALL_CHECKS = [
  'check',
  'screen',
  'mobile',
  'popout',
  'budget',
  'load',
  'race',
  'balance',
];
export function chooseChecks(paths) {
  const relevant = paths.filter(
    (p) => !p.startsWith('docs/') && !/^courses-src\/(?:.*\/)?cache(?:\/|$)/.test(p),
  );
  if (!relevant.length) return ['check'];
  if (relevant.every((p) => p.endsWith('.css'))) return ['check', 'screen', 'mobile'];
  // Paths cannot tell whether a rendering edit *adds* drawn objects. Keep the budget gate.
  if (relevant.every((p) => /^src\/(ui|render|app)\//.test(p) || p.endsWith('.css')))
    return ALL_CHECKS.filter((c) => c !== 'race' && c !== 'balance');
  // Unknown/shared changes fail closed: includes tuning, course data, scripts, and dependencies.
  return [...ALL_CHECKS];
}
export async function runPool(jobs, concurrency, run) {
  const results = new Array(jobs.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(concurrency, jobs.length) }, async () => {
      while (next < jobs.length) {
        const index = next++;
        try {
          results[index] = await run(jobs[index], index);
        } catch (error) {
          results[index] = error instanceof Error ? error : new Error(String(error));
        }
      }
    }),
  );
  return results;
}
export function mergeSummaries(logs) {
  const result = { pass: 0, fail: 0, warn: 0 };
  for (const log of logs) {
    for (const match of log.matchAll(/^(\d+) pass(?:ed)?, (\d+) fail(?:ed)?(?:, (\d+) warn)?/gm)) {
      result.pass += Number(match[1]);
      result.fail += Number(match[2]);
      result.warn += Number(match[3] ?? 0);
    }
  }
  return result;
}
export const SCREEN_PROFILES = ['body', 'desktop', 'phone'];
export function screenCommand(profile) {
  if (profile === 'body') return ['scripts/check-body.mjs'];
  if (profile === 'desktop') return ['scripts/check-mobile.mjs', '--only', 'desktop'];
  if (profile === 'phone')
    return ['scripts/check-mobile.mjs', '--only', 'iPhone 13', '--no-playthrough'];
  throw new Error(`Unknown screen part: ${profile}`);
}

export function mobileUnitNames(
  phones,
  layouts,
  { playthrough = true, pauseOnly = false, bubbleOnly = false, touchOnly = false },
) {
  return [
    ...phones,
    ...(playthrough && !pauseOnly && !bubbleOnly && !touchOnly ? layouts : []),
    ...(!bubbleOnly && !touchOnly && (playthrough || pauseOnly) ? ['desktop'] : []),
  ];
}
