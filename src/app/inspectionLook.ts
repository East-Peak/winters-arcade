import type { CompiledCourse } from '../track/courses/compiled';
import { summarizeCourseLook, type CourseLook } from '../render/courseLook';
import { registerCourseLook, registerUrbanCorners } from '../render/defaultLook';

import type { FrontageLook } from '../render/frontageLook';
const frontages = import.meta.glob<FrontageLook>('../../courses-src/*/out/frontage.json', {
  import: 'default',
});

import type { StreetCorner } from '../render/urbanPlan';
const games = import.meta.glob<{ corners?: StreetCorner[] }>('../../courses-src/*/out/game.json', {
  import: 'default',
});

// Only compact summaries enter the browser, on request. Never import full sheets here.
const looks = import.meta.glob<CourseLook>('../../courses-src/*/out/look.json', {
  import: 'default',
});

const loadSummary = (id: string): Promise<CourseLook | undefined> =>
  looks[`../../courses-src/${id}/out/look.json`]?.() ?? Promise.resolve(undefined);

export async function registerInspectionLook(
  compiled: CompiledCourse,
  load = loadSummary,
  note: (message: string, error?: unknown) => void = console.info,
): Promise<void> {
  const { course } = compiled;
  const game = await games[`../../courses-src/${course.id}/out/game.json`]?.();
  registerUrbanCorners(course.id, game?.corners ?? []);
  let look: CourseLook | undefined;
  try {
    look = await load(course.id);
    const frontage = await frontages[`../../courses-src/${course.id}/out/frontage.json`]?.();
    if (look && frontage) look = { ...look, frontage };
  } catch (error) {
    note(`Course "${course.id}" look could not load; using neutral scenery.`, error);
  }
  registerCourseLook(
    course.id,
    look ??
      summarizeCourseLook(
        course.id,
        undefined,
        { kind: course.kind },
        course.sectors.at(-1)!.realEndM,
      ),
  );
}
