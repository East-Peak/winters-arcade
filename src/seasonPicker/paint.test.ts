import { expect, it } from 'vitest';
import { paint } from './paint';
import { project } from './project';
import type { CourseRing } from '../courseRing/courseRing';

function recorder() {
  const calls: { name: string; args: unknown[] }[] = [];
  const ctx = new Proxy(
    {},
    {
      get:
        (_, name: string) =>
        (...args: unknown[]) =>
          calls.push({ name, args }),
      set: (_, name: string, value: unknown) => {
        calls.push({ name, args: [value] });
        return true;
      },
    },
  ) as CanvasRenderingContext2D;
  return { ctx, calls, named: (name: string) => calls.filter((c) => c.name === name) };
}
const ring: CourseRing = {
  lapM: 1000,
  climbM: 10,
  points: [
    [0, 0, 0],
    [100, 0, 10],
    [0, 100, 0],
  ],
};
const view = { width: 400, height: 300, angle: 0, zTopM: 1215, enter: 1, direction: 1 as const };
it('paints ellipse, closed shadow, then each wall, outlined road and finish in painter order', () => {
  const r = recorder(),
    p = project(ring, view);
  paint(r.ctx, p, { playable: true });
  expect(r.named('ellipse')).toHaveLength(1);
  expect(r.named('closePath')).toHaveLength(4);
  expect(r.named('stroke')).toHaveLength(10);
  expect(r.named('fill')).toHaveLength(6);
  expect(r.named('arc').map((c) => c.args[2])).toEqual([11, 8]);
  expect(r.named('fillText')).toHaveLength(0);
  expect(
    r.calls.filter((c) => ['ellipse', 'fill', 'stroke', 'arc'].includes(c.name)).map((c) => c.name),
  ).toEqual([
    'ellipse',
    'fill',
    'stroke',
    'fill',
    'stroke',
    'stroke',
    'stroke',
    'arc',
    'fill',
    'arc',
    'fill',
    'fill',
    'stroke',
    'stroke',
    'stroke',
    'fill',
    'stroke',
    'stroke',
    'stroke',
  ]);
  const wallMoves = r
    .named('moveTo')
    .slice(1)
    .filter((_, i) => i % 3 === 0);
  expect(wallMoves.map((c) => c.args)).toEqual(
    p.segments.map((s) => [p.points[s.from]!.ground.x, p.points[s.from]!.ground.y]),
  );
  expect(r.calls[0]!.name).toBe('save');
  expect(r.calls.at(-1)!.name).toBe('restore');
});
it.each(['out-and-back', 'point-to-point'] as const)(
  'leaves the %s shadow open and draws only its walls',
  (shape) => {
    const r = recorder();
    paint(r.ctx, project({ ...ring, shape }, view), { playable: true });
    expect(r.named('closePath')).toHaveLength(2);
    expect(r.named('stroke')).toHaveLength(7);
  },
);
it('uses silhouette colors, suppresses finish, and paints caller banner last', () => {
  const r = recorder();
  paint(r.ctx, project(ring, view), { playable: false, banner: 'TEST BANNER' });
  expect(r.named('arc')).toHaveLength(0);
  expect(r.named('strokeStyle').map((c) => c.args[0])).toContain('#0c0b0f');
  expect(r.named('strokeStyle').map((c) => c.args[0])).toContain('#2b2733');
  expect(r.named('fillStyle').map((c) => c.args[0])).toContain('rgb(26,23,32)');
  expect(r.named('fillText')).toEqual([{ name: 'fillText', args: ['TEST BANNER', 0, 2, 307.2] }]);
  expect(r.calls.slice(-3).map((c) => c.name)).toEqual(['fillText', 'restore', 'restore']);
  expect(r.named('rotate')[0]!.args).toEqual([-0.055]);
});
it('draws a missing-ring question mark and optional caller copy, including compact banner', () => {
  const r = recorder();
  paint(r.ctx, project(null, { ...view, height: 200 }), { playable: false, banner: 'TEST' });
  expect(r.named('fillText').map((c) => c.args[0])).toEqual(['?', 'TEST']);
  expect(r.named('stroke')).toHaveLength(1);
  expect(r.named('font').map((c) => c.args[0])).toEqual([
    "120px 'Bungee', sans-serif",
    "19px 'Bungee', sans-serif",
  ]);
  const bare = recorder();
  paint(bare.ctx, project(null, view), { playable: false });
  expect(bare.named('fillText')).toHaveLength(1);
});
it('accepts a finish fraction and entrance scale', () => {
  const r = recorder(),
    p = project(ring, { ...view, enter: 0 });
  paint(r.ctx, p, { playable: true, finishFraction: 1 / 3 });
  expect(r.named('arc')[0]!.args.slice(0, 3)).toEqual([
    p.points[1]!.top.x,
    p.points[1]!.top.y,
    5.5,
  ]);
});

it.each([
  ['BRING IT BACK', '#1fc6b4', '#1d1b22'],
  ['COURSE COMING', '#ff3d6e', '#fff6dd'],
])('paints %s with its own readable ribbon palette', (banner, background, text) => {
  const r = recorder();
  paint(r.ctx, project(null, view), { playable: false, banner });
  expect(
    r
      .named('fillStyle')
      .slice(-2)
      .map((c) => c.args[0]),
  ).toEqual([background, text]);
});
