// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { buildCompiledCourse } from '../../track/courses/compiled';
import game from '../../../courses-src/regalado/out/game.json';
import road from '../../../courses-src/regalado/out/road.json';
import { createCard } from './card';

it('preserves the exact compiled dedication through the frozen labels to the inspection card', () => {
  const course = buildCompiledCourse(
    'regalado',
    game as Parameters<typeof buildCompiledCourse>[1],
    road as Parameters<typeof buildCompiledCourse>[2],
  ).course;
  expect(course.labels.card).toMatchObject({ dedication: game.card.dedication });
  const card = createCard(course.labels.card);
  expect(card.root.querySelector('.wr-card-dedication')?.textContent).toBe(game.card.dedication);
});
it('does not add a dedication line to ordinary cards', () => {
  expect(
    createCard({ name: 'FINISH', facts: '1 MI' }).root.querySelector('.wr-card-dedication'),
  ).toBeNull();
});
