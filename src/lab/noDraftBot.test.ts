import { SLICE_MARKS } from '../test/sliceMarks';
import { describe, expect, it } from 'vitest';
import { createRace } from '../game/race';
import type { Race, Rider } from '../game/types';
import { humanBot } from './bots';
import { SKILLS } from './personas';
import { courseTrack } from './play';

const track = courseTrack('slice');

/** The player at (s, d) and one rider (index 1) at (s + gap, d + across); here `s` is the rival's, `gap` is how far ahead of the player the rival is, everyone else far away. */
function scene(s: number, gap: number, across: number, d: number): Race {
  const race = createRace(track);
  const riders = race.riders.map((r, i): Rider => {
    if (i === 0) return { ...r, s, d, v: 20 };
    if (i === 1) return { ...r, s: s + gap, d: d + across, v: 19 };
    return { ...r, s: s - 400 - i * 10, d: 0 };
  });
  return { ...race, time: 40, riders };
}

const steerOf = (bot: ReturnType<typeof humanBot>, race: Race): number =>
  bot.act({ now: race, seen: race, track }).steer;

describe('the no-draft rider still overtakes', () => {
  const skill = SKILLS.competent;
  const sprint = SLICE_MARKS.finish - 200;

  it('pulls out and holds the pass lane past a slower wheel, as the drafting rider does', () => {
    // Sprint distance: this rider wants to go, so they pull out, and stay out while alongside.
    // Rival at d = -0.5; the pass lane is 1.3 m to the side of it, away from the lane's middle at 1.8.
    const states = [
      scene(sprint, 6, 0, -0.5),
      scene(sprint + 7, -1, -1.3, 0.8),
      scene(sprint + 8, -2, -1.3, 0.8),
    ];
    const draft = humanBot(skill, 7);
    const noDraft = humanBot(skill, 7, { noDraft: true });
    states.forEach((race, i) => {
      expect(steerOf(noDraft, race), `state ${i}`).toBeCloseTo(steerOf(draft, race), 9);
    });
  });

  it('never sits in the wake when there is no reason to pass: it rides offset', () => {
    const early = scene(300, 6, 0, 1.8);
    const draft = steerOf(humanBot(skill, 7), early);
    const noDraft = steerOf(humanBot(skill, 7, { noDraft: true }), early);
    expect(Math.abs(noDraft - draft)).toBeGreaterThan(0.05);
  });
});
