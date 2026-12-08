import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CALM } from '../sim/wind';
import { validateCourse, type CourseDefinition } from '../track/course';
import { GENERATOR, compileDraft } from './compile';
import { lapTrack, parseGpx } from './gpx';
import { resample } from './resample';
import { parseSource, type CourseSource } from './source';

const dir = '../../courses-src/berkeley-hills/';
const read = (name: string) => readFileSync(new URL(dir + name, import.meta.url), 'utf8');
const source = parseSource(JSON.parse(read('course.json')));
const road = resample(
  lapTrack(parseGpx(read('route.gpx')), 'Berkeley Hills Road Race, one lap').points,
  100,
);
const hashes = { route: 'r', course: 'c' };
const draft = compileDraft({ source, road, hashes });

describe('compileDraft on the Berkeley Hills files', () => {
  it('proposes one sector per section, over the whole lap', () => {
    expect(draft.sectors.map((s) => s.name)).toEqual(source.sections.map((s) => s.id));
    expect(draft.sectors[draft.sectors.length - 1]!.realEndM).toBe(road.length_m);
  });

  it('puts the finish at mile 15.6 of the lap, short of the lap line', () => {
    const finish = draft.pieces.find((p) => p.kind === 'finish') as { at: number };
    expect(finish.at).toBeLessThan(draft.lapGameM);
    expect(draft.finish.realM).toBeCloseTo((15.6 / 18.76) * road.length_m, 0);
  });

  it('ends the feed zone at the foot of Papa Bear and stands the KOM at its top', () => {
    const feed = draft.pieces.find((p) => p.kind === 'feed') as { end: number };
    const papa = draft.sectors.find((s) => s.name === 'papa-bear')!;
    expect(feed.end).toBe(papa.gameStart);
    const kom = draft.pieces.find((p) => p.kind === 'kom') as { at: number; label: string };
    expect(kom.label).toBe('KOM · PAPA BEAR');
    expect(kom.at).toBeCloseTo(papa.gameEnd, -1);
  });

  it('finds the corners on the real road and keeps them in game metres', () => {
    expect(draft.corners.length).toBeGreaterThan(0);
    for (const c of draft.corners) expect(c.gameM).toBeGreaterThanOrEqual(0);
  });

  it('records the generator and the hashes of its inputs, and names the event', () => {
    expect(draft.generator).toBe(GENERATOR);
    expect(draft.inputs).toEqual({ routeSha256: 'r', courseSha256: 'c' });
    expect(draft.event.promoter).toBe('Berkeley Bicycle Club');
  });

  it('lists what the rules could not place, as text', () => {
    expect(draft.skipped.every((s) => typeof s === 'string')).toBe(true);
  });

  it('gives the same bytes every time', () => {
    expect(JSON.stringify(compileDraft({ source, road, hashes }))).toBe(JSON.stringify(draft));
  });

  it('makes pieces the game would accept on a course', () => {
    const course: CourseDefinition = {
      id: 'winters',
      labels: {
        stage: '',
        blurb: '',
        choice: { name: '', length: '' },
        card: { name: '', facts: '' },
      },
      start: { speed: 12, leaderS: 26, rowGap: 3.4, legs: 1 },
      lesson: { freeUntil: 300, quietUntil: 300 },
      laps: 2,
      winds: [{ wind: CALM, weight: 1 }],
      sectors: draft.sectors,
      pieces: draft.pieces,
    };
    expect(() => validateCourse(course)).not.toThrow();
  });
});

describe('hand overrides', () => {
  const withOverrides = (overrides: CourseSource['overrides']) =>
    compileDraft({ source: { ...source, overrides }, road, hashes });

  it('anchor to a named feature and resolve to game metres last', () => {
    const d = withOverrides([
      {
        op: 'place',
        piece: { kind: 'prime', id: 'prime-dam' },
        anchor: 'landmark:briones-dam',
        offset: 0,
        note: 'n',
      },
    ]);
    const dam = d.anchors['landmark:briones-dam']!;
    expect(d.pieces).toContainEqual({ kind: 'prime', id: 'prime-dam', at: dam.gameM });
  });

  it('fail on an anchor the course does not have', () => {
    expect(() =>
      withOverrides([{ op: 'move', id: 'feed', anchor: 'climb:nowhere:foot', note: 'n' }]),
    ).toThrow(/climb:nowhere:foot/);
  });
});
