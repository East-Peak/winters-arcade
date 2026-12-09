import { describe, expect, it } from 'vitest';
import type { CourseRing } from '../courseRing/courseRing';
import { project, gradeColor } from './project';

const ring: CourseRing = {
  lapM: 800,
  climbM: 70,
  points: Array.from({ length: 8 }, (_, i) => [i * 10, i * 5, i * 10]),
};
const view = { width: 400, height: 300, angle: 0, zTopM: 100, enter: 1, direction: 1 as const };
describe('outline projection', () => {
  it('projects ground and top with the mock scale, tilt, additive lift and global height scale', () => {
    const p = project(ring, view);
    expect(p.points[0]).toEqual({ ground: { x: 200, y: 198 }, top: { x: 200, y: 192 }, depth: 0 });
    expect(p.points[1]!.ground.x).toBeCloseTo(217.6);
    expect(p.points[1]!.ground.y).toBeCloseTo(202.576);
    expect(p.points[1]!.top.y).toBeCloseTo(185.176);
    expect(p.ellipse).toEqual({ x: 200, y: 198, radiusX: 190.08, radiusY: 190.08 * 0.52 });
    expect(p.segments.map((s) => s.from)).toEqual([0, 1, 2, 3, 7, 4, 5, 6]);
    expect(p.segments.find((s) => s.from === 0)!.grade).toBeCloseTo(-20 / 600);
    expect(p.segments.find((s) => s.from === 7)!.to).toBe(0);
  });
  it.each(['out-and-back', 'point-to-point'] as const)(
    'clamps %s grades and road runs without a closing segment',
    (shape) => {
      const p = project({ ...ring, shape }, view);
      expect(p.closed).toBe(false);
      expect(p.segments).toHaveLength(7);
      expect(p.segments[0]!.grade).toBeCloseTo(30 / 600);
      expect(p.segments[0]!.road).toEqual([
        p.points[0]!.top,
        p.points[0]!.top,
        p.points[1]!.top,
        p.points[2]!.top,
      ]);
      expect(p.segments[6]!.road[3]).toEqual(p.points[7]!.top);
    },
  );
  it('rotates depth, shrinks and slides the entrance without mutating the ring', () => {
    const before = JSON.stringify(ring);
    const p = project(ring, { ...view, angle: Math.PI / 2, enter: 0, direction: -1 });
    expect(p.points[0]!.ground.x).toBe(-40);
    expect(p.points[0]!.top.y).toBe(195);
    expect(p.points[1]!.depth).toBeCloseTo(10);
    expect(p.points[1]!.ground.x).toBeCloseTo(-44.4);
    expect(JSON.stringify(ring)).toBe(before);
  });
  it('supports absent outlines and a flat global index', () => {
    expect(project(null, view)).toMatchObject({ points: [], segments: [], hasRing: false });
    expect(project(null, view).ellipse.radiusX).toBe(158.4);
    expect(project(ring, { ...view, zTopM: 0 }).points[1]!.top.y).toBeCloseTo(196.576);
  });
  it('maps downhill and flat to gold, uphill to red, with a configurable threshold', () => {
    expect(gradeColor(-1)).toBe('rgb(247,200,30)');
    expect(gradeColor(0)).toBe('rgb(247,200,30)');
    expect(gradeColor(0.035)).toBe('rgb(237,122,37)');
    expect(gradeColor(0.07)).toBe('rgb(226,44,44)');
    expect(gradeColor(1)).toBe('rgb(226,44,44)');
    expect(gradeColor(0.07, 0.14)).toBe('rgb(237,122,37)');
  });
});
