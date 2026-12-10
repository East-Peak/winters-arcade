import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { mergeRead, readSummary } from './read';
const read = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
const ids = readdirSync('courses-src').filter((id) =>
  existsSync(`courses-src/${id}/aerial-read.json`),
);
it('keeps all 22 visual grids, explicit inference anchors and automatic evidence reproducible', () => {
  expect(ids).toHaveLength(22);
  for (const id of ids) {
    const base = `courses-src/${id}`,
      visual = read(`${base}/aerial-read.json`),
      automatic = read(`${base}/out/aerial-width.json`),
      output = read(`${base}/out/aerial-read-width.json`);
    expect(visual.route).toEqual(automatic.route);
    for (const finding of visual.alignmentFindings) {
      expect(finding.startM).toBeGreaterThanOrEqual(0);
      expect(finding.endM).toBeLessThanOrEqual(visual.route.lengthM);
      for (let at = finding.startM; at < finding.endM; at = Math.floor(at / 125) * 125 + 125)
        expect(finding.crops).toContain(
          `/private/tmp/claude-501/s/164945231030/scratchpad/aerial/${id}/read/${String(Math.floor(at / 125) * 125).padStart(5, '0')}.png`,
        );
    }
    expect(output.samples).toEqual(automatic.samples);
    expect(output.candidates).toEqual(automatic.candidates);
    expect(output.provenance.automaticSha256).toBe(
      createHash('sha256')
        .update(readFileSync(`${base}/out/aerial-width.json`))
        .digest('hex'),
    );
    expect(output.resolved).toEqual(
      mergeRead(
        automatic.stretches,
        visual.stretches,
        automatic.reference,
        output.owner,
        visual.route.lengthM,
      ),
    );
    expect(output.summary).toEqual(readSummary(output.resolved, visual.route.lengthM));
    expect(visual.stretches).toHaveLength(Math.ceil(visual.route.lengthM / 25));
    for (let i = 0; i < visual.stretches.length; i++) {
      const r = visual.stretches[i];
      expect(r.startM).toBe(i * 25);
      expect(r.endM).toBe(Math.min((i + 1) * 25, visual.route.lengthM));
      expect(r.source).toBe('aerial-read');
      expect(['none', 'partial', 'full', 'unknown']).toContain(r.canopy);
      expect(r.crop).toContain(`/aerial/${id}/read/`);
      expect(r.widthM === null).toBe(r.method === 'unknown');
      if (r.method === 'inferred') {
        expect(r.confidenceLabel).toBe('low');
        expect(r.canopy).toBe('full');
        const [a, b] = r.inferenceEnds.map((e: { atM: number }) => e.atM);
        const lap = visual.route.lengthM;
        expect((r.startM - a + lap) % lap).toBeGreaterThan(0);
        expect((r.startM - a + lap) % lap).toBeLessThan((b - a + lap) % lap);
        expect(r.inferenceEnds).toHaveLength(2);
        expect(Math.abs(r.inferenceEnds[0].widthM - r.inferenceEnds[1].widthM)).toBeLessThanOrEqual(
          1.5,
        );
        for (const end of r.inferenceEnds) {
          const evidence = visual.stretches.find((q: { startM: number }) => q.startM === end.atM);
          expect(evidence.method).toBe('measured');
          expect(evidence.widthM).toBe(end.widthM);
          expect(evidence.crop).toBe(end.crop);
        }
      }
    }
  }
});
