import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { expect, it } from 'vitest';
import { summarizeCourseLook } from './courseLook';

const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const ids = readdirSync('courses-src').filter((id) =>
  ['game', 'road'].every((file) => existsSync(`courses-src/${id}/out/${file}.json`)),
);
it.each(ids)('keeps the generated look fresh: %s (npm run courses:looks)', (id) => {
  const dir = `courses-src/${id}`;
  const sheet = existsSync(`${dir}/out/sheet.json`) ? read(`${dir}/out/sheet.json`) : undefined;
  const game = read(`${dir}/out/game.json`);
  const look = summarizeCourseLook(
    id,
    sheet,
    read(`${dir}/course.json`),
    game.sectors.at(-1).realEndM,
  );
  expect(read(`${dir}/out/look.json`)).toEqual(look);
  if (!sheet) expect(look.lengthM).toBe(read(`${dir}/out/game.json`).sectors.at(-1).realEndM);
  expect(look.stretches[0]!.fromM).toBe(0);
  expect(look.stretches.at(-1)!.toM).toBe(look.lengthM);
});
it('merges adjacent equal stretches without losing route coverage', () => {
  const look = summarizeCourseLook(
    'test',
    { route: { lengthM: 1000 }, points: [{ atM: 0 }, { atM: 500 }] },
    {},
    1000,
  );
  expect(look.stretches).toHaveLength(1);
  expect(look.stretches[0]).toMatchObject({ fromM: 0, toM: 1000 });
});
