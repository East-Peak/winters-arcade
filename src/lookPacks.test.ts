import { expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import {
  buildUrl,
  selectPacks,
  sheetLayout,
  changedPacks,
  validatePack,
} from '../scripts/look/lib.mjs';
import { COURSE_IDS } from './track/courses';
const packs = Object.fromEntries(
  readdirSync('scripts/look/packs')
    .filter((f) => f.endsWith('.json'))
    .map((f) => [f.slice(0, -5), JSON.parse(readFileSync(`scripts/look/packs/${f}`, 'utf8'))]),
);
it('builds encoded URLs with fixed probe defaults, preserving the preview path', () => {
  const url = new URL(
    buildUrl('http://localhost:4173/preview/?old=1', 'course=cats-hill-classic&at=650&pos=7'),
  );
  expect(url.pathname).toBe('/preview/');
  expect(url.searchParams.get('old')).toBeNull();
  expect(url.searchParams.get('probe')).toBe('');
  expect(url.searchParams.get('seed')).toBe('1');
  expect(url.searchParams.get('freeze')).toBe('1');
  expect(url.searchParams.get('pos')).toBe('7');
  expect(new URL(buildUrl(url.href, 'seed=42&freeze=0')).searchParams.get('seed')).toBe('42');
});
it('selects explicit, all and changed packs, rejects typos and deduplicates', () => {
  const names = ['menu', 'tutorial', 'cats-hill', 'crits-smoke', 'shipped'];
  expect(selectPacks(['menu', 'menu'], names, [])).toEqual(['menu']);
  expect(selectPacks(['all'], names, [])).toEqual(names);
  expect(selectPacks(['changed'], names, ['src/ui/racerScreen.css'])).toEqual(['menu', 'shipped']);
  expect(() => selectPacks(['typo'], names, [])).toThrow('Unknown pack');
  expect(selectPacks(['changed'], names, ['README.md'])).toEqual([]);
});
it('maps source areas and both sides of renames conservatively', () => {
  expect(changedPacks(['src/tutorial/cards.ts'])).toEqual(['tutorial']);
  expect(changedPacks(['courses-src/cats-hill-classic/course.json'])).toEqual([
    'cats-hill',
    'crits-smoke',
    'shipped',
  ]);
  expect(changedPacks(['src/render/scene.ts'])).toEqual([
    'menu',
    'tutorial',
    'cats-hill',
    'crits-smoke',
    'shipped',
    'nevada-city',
  ]);
  expect(changedPacks(['scripts/look/packs/menu.json'])).toEqual(['menu']);
  expect(changedPacks(['src/ui/mainMenu.css'])).toEqual(['menu']);
  expect(changedPacks(['src/track/courses/released.ts'])).toContain('shipped');
});
it('paginates into at most 3x3 tiles with caption space, preserving portrait aspect', () => {
  const sheets = sheetLayout(20);
  expect(sheets.map((s) => s.tiles.length)).toEqual([9, 9, 2]);
  expect(sheets[0]!.width).toBe(1680);
  expect(sheets[0]!.height).toBe(1200);
  expect(sheets[1]!.tiles[0]!.index).toBe(9);
  expect(sheets[0]!.tiles[4]).toMatchObject({
    x: 560,
    y: 400,
    width: 560,
    imageHeight: 315,
    captionHeight: 85,
  });
  expect(sheetLayout(0)).toEqual([]);
  expect(() => sheetLayout(-1)).toThrow();
});
it('validates every pack and covers every released road course and compiled crit', () => {
  expect(Object.keys(packs).sort()).toEqual([
    'cats-hill',
    'crits-smoke',
    'menu',
    'nevada-city',
    'shipped',
    'tutorial',
  ]);
  for (const pack of Object.values(packs)) expect(() => validatePack(pack)).not.toThrow();
  const courses = (name: string) =>
    packs[name].shots.map((s: { query: string }) => new URLSearchParams(s.query).get('course'));
  expect(courses('shipped')).toEqual(expect.arrayContaining([...COURSE_IDS]));
  const crits = readdirSync('courses-src').filter((id) => {
    try {
      return JSON.parse(readFileSync(`courses-src/${id}/course.json`, 'utf8')).kind === 'criterium';
    } catch {
      return false;
    }
  });
  expect(courses('crits-smoke').sort()).toEqual(crits.sort());
  expect(() =>
    validatePack({ shots: [{ name: '../bad', query: '', viewport: 'desktop' }] }),
  ).toThrow();
});

it('reports actual frame intervals and draw counts across exactly 120 rendered frames', async () => {
  const { summarizeFrames } = await import('../scripts/look/lib.mjs');
  const frames = Array.from({ length: 120 }, (_, i) => ({
    ms: 20,
    calls: 100 + (i % 2),
    triangles: 1000,
  }));
  expect(summarizeFrames(frames)).toMatchObject({
    frames: 120,
    fps: 50,
    frameMs: { mean: 20, p95: 20, max: 20 },
    calls: { mean: 100.5, max: 101 },
  });
  expect(() => summarizeFrames(frames.slice(1))).toThrow();
  expect(() => summarizeFrames(frames.map((f) => ({ ...f, ms: NaN })))).toThrow();
});

it('selects all affected races for rider rendering and rejects a fallback course', async () => {
  const { verifyCourse } = await import('../scripts/look/lib.mjs');
  expect(changedPacks(['src/render/playerAppearance.ts'])).toEqual([
    'menu',
    'tutorial',
    'cats-hill',
    'crits-smoke',
    'shipped',
    'nevada-city',
  ]);
  expect(() => verifyCourse('course=cats-hill-classic', 'winters')).toThrow('Requested');
  expect(() => verifyCourse('course=berkeley-hills', 'berkeley')).not.toThrow();
});

it('makes tutorial and pinch shots available and pins the pinch mouth to the active road', async () => {
  for (const pack of Object.values(packs))
    for (const shot of pack.shots) expect(shot.unavailable, shot.name).toBeUndefined();
  expect(packs.tutorial.shots.length).toBeGreaterThanOrEqual(12);
  const shot = packs.shipped.shots.find((s: { name: string }) => s.name === 'pinch-mouth');
  const query = new URLSearchParams(shot.query);
  const { compiledRegistry } = await import('./track/courses/catalog');
  const { roadWidthAt } = await import('./track/roadWidth');
  const track = (await compiledRegistry.load(query.get('course')!))!.build(1);
  const at = Number(query.get('at'));
  const sector = track.course.sectors.find((s) => at < s.gameEnd)!;
  const real =
    sector.realStartM +
    ((at - sector.gameStart) / (sector.gameEnd - sector.gameStart)) *
      (sector.realEndM - sector.realStartM);
  // The adopted Cats Hill narrow street begins at 550 real-route meters.
  expect(real).toBeCloseTo(550, 2);
  expect(roadWidthAt(track, at).width).toBeCloseTo(6.5, 8);
  expect(roadWidthAt(track, at - 25).width).toBeGreaterThan(6.5);
});

it('shows the pack ahead in 40-rider and pinch captures, including a high view', () => {
  for (const shot of [...packs['cats-hill'].shots, ...packs.shipped.shots]) {
    const q = new URLSearchParams(shot.query);
    if (q.get('field') === '40' || shot.name === 'pinch-mouth') expect(q.get('pos')).toBe('30');
  }
  expect(
    packs['cats-hill'].shots.some((shot: { query: string }) => {
      const q = new URLSearchParams(shot.query);
      return (
        q.get('field') === '40' && q.get('cam') === 'high' && q.get('at') === '549.4942733774684'
      );
    }),
  ).toBe(true);
});

it('captures the smallest portrait and landscape tutorial layouts with touch viewports', async () => {
  const { VIEWPORTS } = await import('../scripts/look/lib.mjs');
  expect(VIEWPORTS['phone-small']).toEqual({ width: 320, height: 568 });
  expect(VIEWPORTS['phone-landscape']).toEqual({ width: 568, height: 320 });
  for (const viewport of ['phone-small', 'phone-landscape']) {
    expect(
      packs.tutorial.shots.some(
        (s: { viewport: string; name: string }) =>
          s.viewport === viewport && s.name.startsWith('center-line-card-1'),
      ),
    ).toBe(true);
  }
});

it('prepares credit dialogs and timed hints before capturing a shot', async () => {
  const { prepareShot } = await import('../scripts/look/lib.mjs');
  const calls: string[] = [];
  const page = {
    locator: (selector: string) => ({
      click: async () => {
        calls.push(`click ${selector}`);
      },
      waitFor: async () => {
        calls.push(`wait ${selector}`);
      },
      scrollIntoViewIfNeeded: async () => {
        calls.push(`scroll ${selector}`);
      },
    }),
  };
  await prepareShot(page, {
    click: ['.season-help'],
    waitFor: '.course-credits',
    scrollTo: '.course-credits',
  });
  expect(calls).toEqual(['click .season-help', 'wait .course-credits', 'scroll .course-credits']);
});

it('resolves hill-town shots from the current lap and corners, not baked-in distances', async () => {
  const { resolveShotQuery } = await import('../scripts/look/lib.mjs');
  const game = { length: 1000, corners: [{ gameM: 100 }, { gameM: 700 }] };
  expect(
    new URLSearchParams(resolveShotQuery('course=nevada-city&atLap=0.25', game)).get('at'),
  ).toBe('250');
  expect(
    new URLSearchParams(resolveShotQuery('course=nevada-city&atFinish=-30', game)).get('at'),
  ).toBe('970');
  expect(
    new URLSearchParams(resolveShotQuery('course=nevada-city&atCorner=0', game)).get('at'),
  ).toBe('100');
  expect(() => resolveShotQuery('atCorner=3', game)).toThrow();
  expect(changedPacks(['scripts/look/packs/nevada-city.json'])).toEqual(['nevada-city']);
});
