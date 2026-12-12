import { URL, URLSearchParams } from 'node:url';
export const PACKS = ['menu', 'tutorial', 'cats-hill', 'crits-smoke', 'shipped', 'nevada-city'];
export const VIEWPORTS = {
  desktop: { width: 1280, height: 720 },
  phone: { width: 390, height: 844 },
  'phone-bars': { width: 390, height: 664 },
  'phone-bars-landscape': { width: 750, height: 342 },
  'phone-short-landscape': { width: 844, height: 300 },
  'phone-small': { width: 320, height: 568 },
  'phone-landscape': { width: 568, height: 320 },
};
export function buildUrl(base, query) {
  const url = new URL(base);
  const params = new URLSearchParams('probe&look=1&seed=1&silent&freeze=1');
  for (const [key, value] of new URLSearchParams(query)) params.set(key, value);
  url.search = params.toString();
  url.hash = '';
  return url.href;
}
export function changedPacks(paths) {
  const chosen = new Set();
  for (const path of paths) {
    const pack = /^scripts\/look\/packs\/([^/]+)\.json$/.exec(path)?.[1];
    if (pack && PACKS.includes(pack)) {
      chosen.add(pack);
      continue;
    }
    let names = [];
    if (/tutorial|lesson/i.test(path)) names = ['tutorial'];
    else if (/^src\/ui\/racer/i.test(path)) names = ['menu', 'shipped'];
    else if (/src\/(ui\/(mainMenu|menuCopy|clubSponsors)|seasonPicker)/.test(path))
      names = ['menu'];
    else if (path.startsWith('courses-src/cats-hill-classic/'))
      names = ['cats-hill', 'crits-smoke', 'shipped'];
    else if (path.startsWith('courses-src/')) names = ['crits-smoke', 'shipped'];
    else if (
      /^(src\/|public\/|scripts\/look\/|scripts\/lib\/harness|index\.html|package|vite\.)/.test(
        path,
      )
    )
      names = PACKS;
    for (const name of names) chosen.add(name);
  }
  return PACKS.filter((name) => chosen.has(name));
}
export function selectPacks(requested, available, paths) {
  const chosen = new Set();
  for (const name of requested) {
    if (name === 'all') available.forEach((n) => chosen.add(n));
    else if (name === 'changed') changedPacks(paths).forEach((n) => chosen.add(n));
    else if (available.includes(name)) chosen.add(name);
    else throw new Error(`Unknown pack: ${name}`);
  }
  return available.filter((name) => chosen.has(name));
}
export function validatePack(pack) {
  if (!Array.isArray(pack.shots) || !pack.shots.length) throw new Error('Pack needs shots');
  const names = new Set();
  for (const shot of pack.shots) {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(shot.name) || names.has(shot.name))
      throw new Error('Invalid or duplicate shot name');
    names.add(shot.name);
    if (!Object.hasOwn(VIEWPORTS, shot.viewport) || typeof shot.query !== 'string')
      throw new Error(`Invalid shot: ${shot.name}`);
  }
  return pack;
}
/** 560x315 image well, letterboxed without distortion; 85px for the name and wrapped query. */
export function sheetLayout(count) {
  if (!Number.isInteger(count) || count < 0) throw new RangeError('Invalid tile count');
  const sheets = [];
  for (let first = 0; first < count; first += 9) {
    const length = Math.min(9, count - first);
    const columns = Math.min(3, length);
    sheets.push({
      width: columns * 560,
      height: Math.ceil(length / columns) * 400,
      tiles: Array.from({ length }, (_, i) => ({
        index: first + i,
        x: (i % columns) * 560,
        y: Math.floor(i / columns) * 400,
        width: 560,
        imageHeight: 315,
        captionHeight: 85,
      })),
    });
  }
  return sheets;
}
export function summarizeFrames(frames) {
  if (
    frames.length !== 120 ||
    frames.some(
      (f) =>
        !['ms', 'calls', 'triangles'].every((k) => Number.isFinite(f[k]) && f[k] >= 0) ||
        f.ms === 0,
    )
  )
    throw new Error('Expected 120 valid rendered frame samples');
  const stats = (key) => {
    const values = frames.map((f) => f[key]).sort((a, b) => a - b);
    return {
      mean: values.reduce((sum, n) => sum + n, 0) / values.length,
      p95: values[Math.ceil(values.length * 0.95) - 1],
      max: values.at(-1),
    };
  };
  const frameMs = stats('ms');
  return {
    frames: frames.length,
    fps: 1000 / frameMs.mean,
    frameMs,
    calls: stats('calls'),
    triangles: stats('triangles'),
  };
}

export function verifyCourse(query, actual) {
  const asked = new URLSearchParams(query).get('course');
  const canonical = asked === 'berkeley-hills' ? 'berkeley' : asked;
  if (asked && canonical !== actual) throw new Error(`Requested ${asked}, rendered ${actual}`);
}

/** Optional UI steps happen after readiness and before the screenshot. */
export async function prepareShot(page, shot) {
  for (const selector of shot.click ?? []) await page.locator(selector).click();
  if (shot.waitFor) await page.locator(shot.waitFor).waitFor({ state: 'visible', timeout: 60000 });
  if (shot.scrollTo) await page.locator(shot.scrollTo).scrollIntoViewIfNeeded();
}

/** Resolve capture-only anchors against the freshly compiled lap. No game URL API changes. */
export function resolveShotQuery(query, game) {
  const q = new URLSearchParams(query);
  const keys = ['atLap', 'atFinish', 'atCorner'].filter((k) => q.has(k));
  if (!keys.length) return query;
  if (keys.length !== 1 || q.has('at')) throw new Error('Choose one shot anchor');
  const length = game.length;
  const key = keys[0],
    value = Number(q.get(key));
  if (!Number.isFinite(length) || length <= 0 || !Number.isFinite(value))
    throw new Error('Invalid shot anchor');
  let at;
  if (key === 'atLap') {
    if (value < 0 || value >= 1) throw new Error('Invalid lap fraction');
    at = length * value;
  } else if (key === 'atFinish') at = (((length + value) % length) + length) % length;
  else {
    if (!Number.isInteger(value) || !game.corners[value]) throw new Error('Missing shot corner');
    at = game.corners[value].gameM;
  }
  q.delete(key);
  q.set('at', String(at));
  return q.toString();
}
