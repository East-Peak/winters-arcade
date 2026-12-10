import { describe, expect, it } from 'vitest';
import { draftShape } from '../test/courseShapes';
import { buildCompiledTrack } from './build';
import { geometryQuality } from './quality';
import { sampleGeometry } from './geometry';

const track = () => {
  const { road, game, course } = draftShape('criterium', 1, { length: 1100, corners: 4 });
  const built = buildCompiledTrack(road, game, { course, step: 5, roadWidth: 7 });
  const step = game.geometry!.length / Math.ceil(game.geometry!.length / 5);
  return { ...built, step, samples: sampleGeometry(game.geometry!, road.points, step) };
};

describe('course geometry quality gate', () => {
  it('accepts a rounded circuit, including its lap seam', () => {
    expect(geometryQuality(track()).issues).toEqual([]);
  });

  it('detects tangent kinks and backward/duplicate centerline steps independently of headings', () => {
    const t = track();
    const samples = t.samples.map((s) => ({ ...s }));
    samples[10] = { ...samples[10]!, x: samples[9]!.x, z: samples[9]!.z };
    samples[12] = { ...samples[12]!, x: samples[8]!.x, z: samples[8]!.z };
    const kinds = geometryQuality({ ...t, samples }).issues.map((i) => i.kind);
    expect(kinds).toContain('short-step');
    expect(kinds).toContain('tangent-kink');
    expect(kinds).toContain('reversal');
  });

  it('checks sub-sample arcs against the road half width and inspects backward joins', () => {
    const t = track();
    const geometry = {
      closed: false,
      length: 2,
      pieces: [
        { x: 0, z: 0, heading: 0, curvature: 1, length: 0.01 },
        { x: 0, z: 0, heading: Math.PI, curvature: 0, length: 1.99 },
      ],
    };
    const issues = geometryQuality(t, geometry).issues;
    expect(issues).toContainEqual(
      expect.objectContaining({ kind: 'tight-radius', s: 0, value: 1 }),
    );
    expect(issues.some((i) => i.kind === 'join-kink')).toBe(true);
    expect(issues.some((i) => i.kind === 'join-gap')).toBe(true);
  });

  it('does not treat the ends of an open route as a join', () => {
    const geometry = {
      closed: false,
      length: 100,
      pieces: [{ x: 0, z: 0, heading: 0, curvature: 0, length: 100 }],
    };
    expect(geometryQuality(track(), geometry).issues).toEqual([]);
  });

  it('checks the final-to-first tangent at a closed lap', () => {
    const t = track();
    const samples = t.samples.map((s) => ({ ...s }));
    samples[samples.length - 2]!.x += 20;
    expect(geometryQuality({ ...t, samples }).issues.some((i) => i.s === 0)).toBe(true);
  });
});

it('detects a displaced stored endpoint even when sampleAt wraps it to the start', () => {
  const t = track();
  const samples = t.samples.map((s) => ({ ...s }));
  samples[samples.length - 1]!.x += 2;
  expect(geometryQuality({ ...t, samples }).issues).toContainEqual({
    kind: 'join-gap',
    s: 0,
    value: 2,
  });
});

it('detects an offset folding backward even when the centerline advances', () => {
  const t = track();
  // A 2m radius arc, sampled finely: the inside road edge lies beyond its center.
  const samples = Array.from({ length: 101 }, (_, i) => {
    const s = i / 10;
    const h = s / 2;
    return {
      s,
      x: 2 * (1 - Math.cos(h)),
      z: -2 * Math.sin(h),
      y: 0,
      heading: h,
      curvature: 0.5,
      grade: 0,
    };
  });
  const issues = geometryQuality({
    ...t,
    length: 10,
    step: 0.1,
    samples,
  }).issues;
  expect(issues.some((i) => i.kind === 'offset-reversal')).toBe(true);
});
