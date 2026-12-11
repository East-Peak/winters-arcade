// @vitest-environment jsdom
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { createRace, stepRace } from '../game/race';
import { courseRules } from '../game/courseRules';
import { lapPosition } from '../track/query';
import { raceReadout } from '../game/readout';
import { pieces, finishLine, helpTaper, lapLength, lapNumber } from '../track/course';
import { registerCompiledCourse } from '../track/courses';
import { buildCompiledCourse } from '../track/courses/compiled';
import { rosterFor } from '../track/courses/sponsors';
import { createHud } from '../ui/hud';
import { sceneryFor } from '../render/sceneryRecipes';
import { createTerrainField } from '../render/terrainField';
import { planWorld } from '../render/worldPlan';
import { planFeedZone } from '../render/feedZone';
import { archLines, planSigns } from '../render/sponsorPlan';
import { bunchOf, createFlybyDirector } from '../render/flyby';
import { overRoad, locate, stepFly } from '../render/fly';
import { withRunOut } from '../render/runout';
import { createWorlds } from './worlds';
import { registerInspectionLook } from './inspectionLook';
import { autopilot } from './autopilot';

const root = 'courses-src';
const ids = readdirSync(root).filter((id) => existsSync(`${root}/${id}/out/game.json`));
const read = (id: string, file: string) =>
  JSON.parse(readFileSync(`${root}/${id}/out/${file}.json`, 'utf8'));

function finite(value: unknown): void {
  if (typeof value === 'number') expect(Number.isFinite(value)).toBe(true);
  else if (Array.isArray(value)) value.forEach(finite);
  else if (value && typeof value === 'object') Object.values(value).forEach(finite);
}

it.each(ids)(
  'loads, rides and plans real compiled output: %s',
  async (id) => {
    const compiled = buildCompiledCourse(id, read(id, 'game'), read(id, 'road'));
    // Exercise even the compiled exports of shipped courses without replacing their tuned registry entries.
    const inspection = { ...compiled, course: { ...compiled.course, id: `load-test-${id}` } };
    inspection.build = (laps) => {
      const track = compiled.build(laps);
      return { ...track, course: { ...track.course, id: inspection.course.id } };
    };
    registerCompiledCourse(inspection);
    await registerInspectionLook(inspection, async () => read(id, 'look'));
    const hud = createHud();
    const { world } = createWorlds(
      {
        kits: ['#fff'],
        hud,
        touch: { setAction: () => undefined },
        audio: { setTerrain: finite, setSection: finite },
        now: () => 0,
        scene: () => null,
      },
      inspection.course.id,
      compiled.course.laps,
    );
    const { track, painter, reactions, readouts } = world.current;
    try {
      let race = createRace(track);
      expect(race.riders).toHaveLength(12);
      const flying = stepFly(overRoad(track, 0), { forward: 1, right: 0, up: 0, fast: false }, 1);
      finite(flying);
      finite(locate(track, flying.x, flying.z));
      const flyby = createFlybyDirector();
      for (let tick = 0; tick < 360; tick++) {
        race = stepRace(race, autopilot(track, race), track);
        race.events.forEach((event) => reactions.react(event, race));
        reactions.coach(race);
        if (tick % 60 === 0) {
          painter.paint({ race, screen: 'racing', easing: false, canArgue: false });
          finite(raceReadout(race, track));
          finite(flyby.pose(track, race.time, bunchOf(race.riders, race.riders[0]!.v)));
        }
      }
      expect(race.time).toBeGreaterThan(0);
      for (const rider of race.riders) finite([rider.s, rider.d, rider.v, rider.effort.legs]);
      expect(readouts.root.outerHTML).not.toMatch(/NaN|Infinity/);
      expect(readouts.root.querySelectorAll('.wr-map-feed')).toHaveLength(
        pieces(track.course, 'feed').length,
      );
      const length = lapLength(track.course);
      const line = pieces(track.course, 'finish')[0]!.at;
      expect(finishLine(track.course).at).toBe((track.course.laps - 1) * length + line);
      for (let lap = 0; lap < track.course.laps; lap++) {
        expect(lapNumber(track.course, lap * length + line - 0.01)).toBe(lap + 1);
        const before = {
          ...race,
          riders: race.riders.map((r, i) => ({
            ...r,
            s: lap * length + line - 0.01 - i * 5,
            v: 12,
          })),
        };
        const crossed = stepRace(before, { steer: 0, action: false }, track);
        const final = lap === track.course.laps - 1;
        expect(crossed.riders[0]!.finishTime !== null).toBe(final);
        expect(crossed.phase).toBe(final ? 'finished' : 'racing');
        expect(lapNumber(track.course, crossed.riders[0]!.s)).toBe(
          Math.min(lap + 2, track.course.laps),
        );
        painter.paint({ race: crossed, screen: 'racing', easing: false, canArgue: false });
        const lapLabel = readouts.root.querySelector<HTMLElement>('.wr-lap')!;
        const rules = courseRules(track.course);
        if (rules.kind === 'criterium') {
          const left = final ? 0 : track.course.laps - lap - 1;
          expect(lapLabel.textContent).toBe(`${left} ${left === 1 ? 'LAP' : 'LAPS'} TO GO`);
        } else if (!track.course.loop) expect(lapLabel.hidden).toBe(true);
        const taper = helpTaper(track.course, lap * length + line);
        expect(taper).toBe(track.course.taper && final ? 0 : 1);
      }
      if (track.course.loop && track.course.laps > 1)
        expect(lapPosition(track, length + 10)).toBeCloseTo(10);
      else expect(lapPosition(track, length + 10)).toBe(length);
      const outline = readouts.root
        .querySelector('.wr-map-loop')!
        .getAttribute('points')!
        .split(' ');
      expect(outline.length).toBe(
        compiled.road.points.length + (compiled.outlineShape === 'loop' ? 1 : 0),
      );
      const drawn = withRunOut(track);
      const zones = sceneryFor(drawn.course);
      const field = createTerrainField(drawn);
      const plan = planWorld(drawn, field, 1.5);
      finite(plan.roadside);
      if (!pieces(track.course, 'feed').length)
        expect(plan.roadside.placements.some((p) => p.prop === 'tractorDisc')).toBe(false);
      for (const feed of pieces(track.course, 'feed'))
        finite(planFeedZone(drawn, field, zones, feed.handUp));
      // No GPU or canvas textures: these are the same placements consumed by buildProps.
      const roster = rosterFor(id) ?? {
        presenter: 'Test event',
        sponsors: ['Test sponsor'],
        partners: ['Test partner'],
      };
      {
        const signs = planSigns({
          track: drawn,
          roster,
          ...plan.roadside,
          trees: plan.treeLists.flat(),
          groundAt: field.heightAt,
        });
        finite(signs);
        if (!pieces(track.course, 'feed').length)
          expect(signs.signs.some((s) => s.kind === 'feed')).toBe(false);
        for (const kind of ['kom', 'prime', 'kite', 'finish'] as const) {
          expect(archLines(track.course, roster).filter((a) => a.kind === kind)).toHaveLength(
            kind === 'finish' || roster.sponsors.length ? pieces(track.course, kind).length : 0,
          );
        }
      }
      reactions.reset();
      painter.reset();
    } finally {
      readouts.dispose();
    }
  },
  // Single worker (2026-12-10): Cantua 16.4 s; profiling found 11.4 s in
  // planWorld and 0.75 s in terrain setup. This is also player loading work:
  // keep the full plan covered, but track its performance separately from timeouts.
  70_000,
);
