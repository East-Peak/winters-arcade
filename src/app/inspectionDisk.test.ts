import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { resolveInspectionCourse } from './inspectionCourse';
import { courseDefinition, COURSE_IDS, loadTrack, PICKER_ORDER } from '../track/courses';
import { registeredLook, defaultScenery } from '../render/defaultLook';

const ids = readdirSync('courses-src').filter(
  (id) =>
    !['berkeley-hills', 'pescadero'].includes(id) &&
    ['game', 'road'].every((file) => existsSync(`courses-src/${id}/out/${file}.json`)),
);
for (const mode of ['ride', 'fly']) {
  it.each(ids)(`${mode} loads the real course and its look: %s`, async (id) => {
    const selected = await resolveInspectionCourse(
      new URLSearchParams(`${mode === 'fly' ? 'fly&' : ''}course=${id}`),
      mode === 'ride',
      'winters',
    );
    expect(selected).toBe(id);
    const course = courseDefinition(id);
    const track = loadTrack(id);
    expect(track.course).toEqual(course);
    const look = registeredLook(id)!;
    const frontagePath = `courses-src/${id}/out/frontage.json`;
    const generated = JSON.parse(readFileSync(`courses-src/${id}/out/look.json`, 'utf8'));
    expect(look).toEqual({
      ...generated,
      ...(id === 'nevada-city'
        ? {
            season: 'green',
            crowd: { beforeM: 60, afterM: 40 },
            sky: { ...generated.sky, haze: 0.05, sun: 1 },
          }
        : {}),
      ...(existsSync(frontagePath)
        ? { frontage: JSON.parse(readFileSync(frontagePath, 'utf8')) }
        : {}),
    });
    const scenery = defaultScenery(course)!;
    expect(scenery.zones[0]!.from).toBe(0);
    expect(scenery.zones.at(-1)!.to).toBe(track.length);
    expect(COURSE_IDS).not.toContain(id);
    expect(PICKER_ORDER).not.toContain(id);
  });
}
