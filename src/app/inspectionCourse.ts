import { COURSE_IDS, registerCompiledCourse, courseDefinition, lapChoices } from '../track/courses';
import type { CompiledCourse } from '../track/courses/compiled';

const loadCompiled = async (id: string): Promise<CompiledCourse | undefined> =>
  (await import('../track/courses/catalog')).compiledRegistry.load(id);

/** Shipped aliases preserve their original definitions, including all hand-tuned settings. */
export const canonicalCourseId = (id: string): string =>
  id === 'berkeley-hills' ? 'berkeley' : id;

/** Resolve before building a world; an inspection pick is never written to player storage. */
export async function resolveInspectionCourse(
  params: URLSearchParams,
  devAids: boolean,
  fallback: string,
  load = loadCompiled,
  note: (message: string, error?: unknown) => void = console.info,
): Promise<string> {
  const asked = params.get('course');
  if (!asked || (!devAids && !params.has('fly'))) return fallback;
  const id = canonicalCourseId(asked);
  if (COURSE_IDS.includes(id)) return id;
  try {
    const compiled = await load(id);
    if (compiled) {
      await (await import('./inspectionLook')).registerInspectionLook(compiled);
      registerCompiledCourse(compiled);
      return id;
    }
    note(`Course "${asked}" is not compiled; using "${fallback}".`);
  } catch (error) {
    note(`Course "${asked}" could not load; using "${fallback}".`, error);
  }
  return fallback;
}

export async function inspectableCourseIds(
  list = async (): Promise<readonly string[]> =>
    (await import('../track/courses/catalog')).compiledRegistry.ids,
  note: (message: string, error?: unknown) => void = console.info,
): Promise<readonly string[]> {
  try {
    return [...new Set([...COURSE_IDS, ...(await list()).map(canonicalCourseId)])].sort();
  } catch (error) {
    note('Compiled course list could not load; showing released courses.', error);
    return COURSE_IDS;
  }
}

/** A future release only changes the explicit release list, not the startup or picker code. */
export async function loadReleasedCourses(): Promise<void> {
  for (const id of COURSE_IDS) {
    if (['slice', 'winters', 'berkeley', 'pescadero'].includes(id)) continue;
    const compiled = await loadCompiled(id);
    if (!compiled) throw new Error(`Released course "${id}" has no compiled output`);
    await (await import('./inspectionLook')).registerInspectionLook(compiled);
    registerCompiledCourse(compiled);
  }
}

/** Inspection ignores saved public-picker laps; only an explicit, valid URL overrides its default. */
export function inspectionLaps(id: string, requested: number | null): number {
  return requested !== null && lapChoices(id).includes(requested)
    ? requested
    : courseDefinition(id).laps;
}
