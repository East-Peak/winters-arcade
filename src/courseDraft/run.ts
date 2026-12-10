import { courseRing } from '../courseRing/courseRing';
import { adaptDraft } from './adapt';
import { compareToShipped } from './compare';
import { compileDraft } from './compile';
import { lapTrack, parseGpx } from './gpx';
import { lengthRuleLines } from './mapping';
import { flagsOf, makeCard, renderReport, sectorRows, type Card } from './report';
import { distanceM, resample } from './resample';
import { renderReview } from './review';
import { parseSource } from './source';
import type { RoadFile } from './types';

const STEP_M = 100;

export interface RunInput {
  /** The parsed `course.json`. */
  readonly courseJson: unknown;
  /** The route: a GPX file to resample, or a road file the game already ships. */
  readonly route:
    | { readonly kind: 'gpx'; readonly text: string }
    | { readonly kind: 'road'; readonly road: RoadFile };
  /** SHA-256 hex of the route file and of the course file. */
  readonly hashes: { readonly route: string; readonly course: string };
  /** The course the report card is set beside: its `course.json` and the road it rides. */
  readonly baseline?: {
    readonly name: string;
    readonly courseJson: unknown;
    readonly road: RoadFile;
  };
}

const json = (v: unknown, indent?: number): string => `${JSON.stringify(v, null, indent)}\n`;

/** Everything a course draft writes, by file name. Pure: the caller reads and writes the files. */
export function runDraft(input: RunInput): Record<string, string> {
  const source = parseSource(input.courseJson);
  const gpx = input.route.kind === 'gpx';
  const precise = source.kind === 'criterium' || source.shape === 'out-and-back';
  let route =
    input.route.kind === 'gpx'
      ? lapTrack(parseGpx(input.route.text), source.route.track ?? '').points
      : undefined;
  // Closing a loop must contribute distance and elevation samples, not just geometry.
  if (
    route &&
    source.kind === 'criterium' &&
    source.route.closed &&
    distanceM(route[0]!, route.at(-1)!) > 0
  ) {
    route = [...route, route[0]!];
  }
  let road =
    input.route.kind === 'gpx'
      ? resample(route!, precise ? 5 : STEP_M, precise || !source.route.closed)
      : input.route.road;

  if (precise && route) {
    let m = 0;
    const vertices = route
      .map((p, i) => {
        if (i) m += distanceM(route[i - 1]!, p);
        return { ...p, m };
      })
      .filter((p, i, all) => i === 0 || p.m > all[i - 1]!.m);
    road = { ...road, vertices };
  }
  const draft = compileDraft({ source, road, hashes: input.hashes });
  const card = makeCard(road, draft.sectors, draft.pieces);
  const rows = sectorRows(
    road,
    draft.sectors,
    Object.fromEntries(draft.sections.map((s) => [s.id, s.name])),
  );

  let baseline: Card | undefined;
  if (input.baseline) {
    const shipped = parseSource(input.baseline.courseJson).shipped;
    if (!shipped)
      throw new RangeError(`baseline "${input.baseline.name}" has no shipped course to read`);
    baseline = makeCard(input.baseline.road, shipped.sectors, shipped.pieces);
  }
  const flags = [
    ...flagsOf(card, rows, draft.pieces, baseline),
    ...draft.skipped.map((s) => `Not placed by the rules: ${s}.`),
  ];
  const title = source.event.name;
  // The climb the finish stands on, if it stands on one: a finish within 100 m of a summit.
  const finishClimb = draft.climbs.find((c) => Math.abs(c.summitM - draft.finish.realM) <= 100);

  const out: Record<string, string> = {
    'draft.json': json(draft, 2),
    'ring.json': json({
      ...courseRing(road.points, { closed: source.route.closed }),
      ...(source.shape && { shape: source.shape }),
      ...(!source.shape && !source.route.closed && { shape: 'point-to-point' as const }),
    }),
    'report.md': renderReport({
      title,
      card,
      rows,
      flags,
      notes: draft.notes,
      lengthRule: precise
        ? [
            source.kind === 'criterium'
              ? 'The mapped streets retain their established scale. Lap distance records the fitted corner arcs; section and finish distances follow the fitted lap. Corners have target speeds; opposing directions use separated lanes. No circuit-closure bend is applied.'
              : 'Game distance is 1:1 with real distance. Corners use local circular arcs with target speeds; opposing directions use separated lanes. No circuit-closure bend is applied.',
          ]
        : lengthRuleLines(draft.lengthened),
      races: {
        onePass: draft.shape === 'point-to-point',
        finishGameM: draft.finish.gameM,
        climbName: finishClimb?.name,
      },
      ...(baseline && input.baseline && { baseline, baselineName: input.baseline.name }),
    }),
    'review.html': renderReview({
      draft,
      road,
      flags,
      ...(!gpx && {
        credit: "Road: the game's shipped road file (its source is not recorded here).",
      }),
    }),
  };
  // A course made from a route file is a new course for the game: its road and its game data.
  if (gpx) {
    out['road.json'] = json(road);
    out['game.json'] = json(adaptDraft(draft), 2);
  }
  if (source.shipped) {
    out['compare.md'] = compareToShipped({
      title: source.event.name,
      draft,
      shipped: { sectors: source.shipped.sectors, pieces: source.shipped.pieces },
      ...(source.compareNotes && { notes: source.compareNotes }),
    });
  }
  return out;
}
