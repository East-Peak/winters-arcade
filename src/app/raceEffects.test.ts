import { describe, expect, it } from 'vitest';
import { createRace } from '../game/race';
import type { Race, RaceEvent, Rider } from '../game/types';
import { TUNING } from '../sim';
import { firstOccurrence, loadSliceTrack } from '../track';
import { bottlePopup, komPopup, POPUPS } from '../ui/copy';
import { createRaceReactions } from './raceEffects';

const track = loadSliceTrack();
const base = createRace(track);

/** The first race with changes to the player (rider 0) and, optionally, rider `other`. */
function race(
  time: number,
  player: Partial<Rider> = {},
  other?: { index: number; patch: Partial<Rider> },
  top: Partial<Race> = {},
): Race {
  return {
    ...base,
    ...top,
    time,
    riders: base.riders.map((r, i) =>
      i === 0 ? { ...r, ...player } : other && i === other.index ? { ...r, ...other.patch } : r,
    ),
  };
}
const occ = 'x';

describe('race events -> immediate effects, apart from the pop-up', () => {
  const fx = () => createRaceReactions(track);

  it('the player taking a bottle: a sound, and the bottle pop-up', () => {
    const r = fx().react({ type: 'grab', rider: 0, boost: true, occurrence: occ }, race(1));
    expect(r.effects).toEqual([{ kind: 'sound', name: 'grab' }]);
    expect(r.popups).toEqual([{ text: bottlePopup(true) }]);
    expect(
      fx().react({ type: 'grab', rider: 0, boost: false, occurrence: occ }, race(1)).popups,
    ).toEqual([{ text: bottlePopup(false) }]);
  });

  it('somebody else taking a bottle says nothing', () => {
    expect(fx().react({ type: 'grab', rider: 2, boost: true, occurrence: occ }, race(1))).toEqual({
      effects: [],
      popups: [],
    });
  });

  it('the feed zone ahead and a missed bottle are pop-ups only', () => {
    expect(fx().react({ type: 'feedAhead', occurrence: occ }, race(1))).toEqual({
      effects: [],
      popups: [{ text: POPUPS.feedAhead, tone: 'cool' }],
    });
    expect(fx().react({ type: 'missedBottle', occurrence: occ }, race(1))).toEqual({
      effects: [],
      popups: [{ text: POPUPS.missedBottle, tone: 'warn' }],
    });
  });

  it('the player boosting: sound, and a pop-up that counts the boosts alight', () => {
    const stacked = (stack: number) =>
      race(1, { effort: { ...(base.riders[0] as Rider).effort, stack } });
    const e: RaceEvent = { type: 'attack', rider: 0 };
    expect(fx().react(e, stacked(1))).toEqual({
      effects: [{ kind: 'sound', name: 'attack' }],
      popups: [{ text: 'Boost!' }],
    });
    expect(fx().react(e, stacked(3)).popups).toEqual([{ text: 'Triple boost!' }]);
    // Zero alight is read as one, as the pop-up always has.
    expect(fx().react(e, stacked(0)).popups).toEqual([{ text: 'Boost!' }]);
    expect(fx().react({ type: 'attack', rider: 3 }, stacked(1))).toEqual({
      effects: [],
      popups: [],
    });
  });

  it('a wind-up is called out only for a rider the player can see', () => {
    const player = base.riders[0] as Rider;
    const near = race(1, {}, { index: 2, patch: { s: player.s + 20 } });
    const far = race(1, {}, { index: 2, patch: { s: player.s + 400 } });
    const name = (base.riders[2] as Rider).profile.name;
    expect(fx().react({ type: 'windUp', rider: 2 }, near)).toEqual({
      effects: [],
      popups: [{ text: `${name} is winding it up!`, tone: 'cool' }],
    });
    expect(fx().react({ type: 'windUp', rider: 2 }, far)).toEqual({ effects: [], popups: [] });
  });

  it('the last kilometre speeds the music up and says so', () => {
    expect(fx().react({ type: 'lastKilometre', occurrence: occ }, race(1))).toEqual({
      effects: [{ kind: 'music', change: 'hurry' }],
      popups: [{ text: POPUPS.lastKilometre, tone: 'warn' }],
    });
  });

  it('hay bales: the player hears once per contact, others never', () => {
    const reactions = fx();
    const crash: RaceEvent = { type: 'crash', rider: 0 };
    const first = reactions.react(crash, race(10));
    expect(first).toEqual({
      effects: [{ kind: 'sound', name: 'closeCall' }],
      popups: [{ text: POPUPS.hayBale, tone: 'warn' }],
    });
    // The rules repeat the event every step in the bales; the latch keeps it to one.
    expect(reactions.react(crash, race(10.02))).toEqual({ effects: [], popups: [] });
    expect(reactions.react(crash, race(10 + 2))).toEqual(first);
    expect(fx().react({ type: 'crash', rider: 4 }, race(10))).toEqual({ effects: [], popups: [] });
  });

  it('an espresso: the player gets a sound and a pop-up; a rider in view gets named', () => {
    expect(fx().react({ type: 'pickup', index: 0, rider: 0, occurrence: occ }, race(1))).toEqual({
      effects: [{ kind: 'sound', name: 'grab' }],
      popups: [{ text: POPUPS.pickup }],
    });
    const player = base.riders[0] as Rider;
    const near = race(1, {}, { index: 1, patch: { s: player.s + 10 } });
    const name = (base.riders[1] as Rider).profile.name;
    expect(fx().react({ type: 'pickup', index: 0, rider: 1, occurrence: occ }, near)).toEqual({
      effects: [],
      popups: [{ text: `${name} took the espresso!`, tone: 'cool' }],
    });
    const far = race(1, {}, { index: 1, patch: { s: player.s + 900 } });
    expect(fx().react({ type: 'pickup', index: 0, rider: 1, occurrence: occ }, far)).toEqual({
      effects: [],
      popups: [],
    });
  });

  it('sitting in, a close call, a release', () => {
    expect(fx().react({ type: 'sittingIn' }, race(1))).toEqual({
      effects: [{ kind: 'sound', name: 'sittingIn' }],
      popups: [{ text: POPUPS.sittingIn, tone: 'cool' }],
    });
    expect(fx().react({ type: 'closeCall' }, race(1))).toEqual({
      effects: [{ kind: 'sound', name: 'closeCall' }],
      popups: [{ text: POPUPS.closeCall, tone: 'warn' }],
    });
    expect(fx().react({ type: 'released' }, race(1))).toEqual({
      effects: [{ kind: 'refHide' }, { kind: 'sound', name: 'released' }],
      popups: [{ text: POPUPS.released, tone: 'warn' }],
    });
  });

  it('a bust: tallied, the ref yells, the sound plays, no pop-up', () => {
    expect(fx().react({ type: 'bust', busts: 2 }, race(1))).toEqual({
      effects: [
        { kind: 'track', name: 'bust' },
        { kind: 'refYell', busts: 2 },
        { kind: 'sound', name: 'bust' },
      ],
      popups: [],
    });
  });

  it('the KOM: the player gets sound and pop-up; others only when the player is near the top', () => {
    const top = firstOccurrence(track.course, 'kom');
    const komOf = (rider: number) => ({
      type: 'kom' as const,
      rider,
      boost: true,
      occurrence: top.occurrence,
    });
    expect(fx().react(komOf(0), race(1))).toEqual({
      effects: [{ kind: 'sound', name: 'kom' }],
      popups: [{ text: komPopup(true), tone: 'good' }],
    });
    expect(fx().react({ ...komOf(0), boost: false }, race(1)).popups).toEqual([
      { text: komPopup(false), tone: 'good' },
    ]);
    const name = (base.riders[3] as Rider).profile.name;
    expect(fx().react(komOf(3), race(1, { s: top.at - 20 }))).toEqual({
      effects: [],
      popups: [{ text: `KOM: ${name}`, tone: 'cool' }],
    });
    expect(fx().react(komOf(3), race(1, { s: top.at - 900 }))).toEqual({
      effects: [],
      popups: [],
    });
  });

  it('a disqualification clears the pop-ups and plays its sound; nothing may sit above the ref', () => {
    expect(fx().react({ type: 'disqualified' }, race(1))).toEqual({
      effects: [{ kind: 'clearPopups' }, { kind: 'sound', name: 'disqualified' }],
      popups: [],
    });
  });

  it('only the player finishing has a sound', () => {
    expect(fx().react({ type: 'finish', rider: 0, occurrence: occ }, race(1))).toEqual({
      effects: [{ kind: 'sound', name: 'finish' }],
      popups: [],
    });
    expect(fx().react({ type: 'finish', rider: 2, occurrence: occ }, race(1))).toEqual({
      effects: [],
      popups: [],
    });
  });
});

describe('the coaching checks', () => {
  const over = TUNING.centerline.overLineD - 0.5;
  const clear = TUNING.centerline.overLineD + 1;

  it('says "Yellow line!" on crossing, then not again for three race seconds', () => {
    const reactions = createRaceReactions(track);
    expect(reactions.coach(race(10, { d: clear }))).toEqual({ effects: [], popups: [] });
    expect(reactions.coach(race(10.1, { d: over })).popups).toEqual([
      { text: POPUPS.yellowLine, tone: 'warn' },
    ]);
    expect(reactions.coach(race(10.2, { d: over })).popups).toEqual([]);
    reactions.coach(race(10.5, { d: clear }));
    expect(reactions.coach(race(11, { d: over })).popups).toEqual([]);
    reactions.coach(race(11.5, { d: clear }));
    expect(reactions.coach(race(13.2, { d: over })).popups).toEqual([
      { text: POPUPS.yellowLine, tone: 'warn' },
    ]);
  });

  it('stays quiet about the line for a rider the ref is holding', () => {
    const player = base.riders[0] as Rider;
    const held = { ...player.penalty, holdTimeLeft: 3 };
    const reactions = createRaceReactions(track);
    reactions.coach(race(10, { d: clear }));
    expect(reactions.coach(race(10.1, { d: over, penalty: held })).popups).toEqual([]);
  });

  it('says "Off the road!" on leaving the tarmac, once until back on it a while', () => {
    const reactions = createRaceReactions(track);
    expect(reactions.coach(race(5, { offRoad: true })).popups).toEqual([
      { text: POPUPS.offRoad, tone: 'warn' },
    ]);
    expect(reactions.coach(race(5.02, { offRoad: true })).popups).toEqual([]);
    expect(reactions.coach(race(5.04, { offRoad: false })).popups).toEqual([]);
    expect(reactions.coach(race(9, { offRoad: true })).popups).toEqual([
      { text: POPUPS.offRoad, tone: 'warn' },
    ]);
  });

  it('praises a clean line once, after a sweep ridden on the legal side', () => {
    const top = firstOccurrence(track.course, 'kom').at;
    const reactions = createRaceReactions(track);
    const said: string[] = [];
    for (let s = top + 100; s <= top + 530; s += 20)
      reactions.coach(race(s / 10, { s, d: clear })).popups.forEach((p) => said.push(p.text));
    expect(said).toEqual([POPUPS.cleanLine]);
  });

  it('a close call inside the sweep spoils the praise; one outside does not', () => {
    const top = firstOccurrence(track.course, 'kom').at;
    const ride = (spoilAt: number): string[] => {
      const reactions = createRaceReactions(track);
      const said: string[] = [];
      for (let s = top + 100; s <= top + 530; s += 20) {
        if (s === top + 200) reactions.react({ type: 'closeCall' }, race(s / 10, { s: spoilAt }));
        reactions.coach(race(s / 10, { s, d: clear })).popups.forEach((p) => said.push(p.text));
      }
      return said;
    };
    expect(ride(top + 200)).toEqual([]);
    expect(ride(top - 300)).toEqual([POPUPS.cleanLine]);
  });

  it('a bust in the sweep spoils the praise too', () => {
    const top = firstOccurrence(track.course, 'kom').at;
    const reactions = createRaceReactions(track);
    reactions.react({ type: 'bust', busts: 1 }, race(1, { s: top + 300 }));
    const said: string[] = [];
    for (let s = top + 100; s <= top + 530; s += 20)
      reactions.coach(race(s / 10, { s, d: clear })).popups.forEach((p) => said.push(p.text));
    expect(said).toEqual([]);
  });

  it('reminds "No boosts left" on a press with nothing to burn, at most every four seconds', () => {
    const player = base.riders[0] as Rider;
    const empty = {
      effort: { ...player.effort, matches: 0, attackTimeLeft: 0 },
    };
    const reactions = createRaceReactions(track);
    expect(reactions.coachPress(race(10, empty), true).popups).toEqual([
      { text: POPUPS.noBoosts, tone: 'warn' },
    ]);
    expect(reactions.coachPress(race(11, empty), true).popups).toEqual([]);
    expect(reactions.coachPress(race(15, empty), false).popups).toEqual([]);
    expect(reactions.coachPress(race(15, empty), true).popups).toHaveLength(1);
    const stocked = { effort: { ...player.effort, matches: 2, attackTimeLeft: 0 } };
    expect(createRaceReactions(track).coachPress(race(10, stocked), true).popups).toEqual([]);
  });

  it('pinned, as it is today: a replay stays quiet about the line until the old warning time passes', () => {
    const reactions = createRaceReactions(track);
    reactions.coach(race(70, { d: clear }));
    expect(reactions.coach(race(71, { d: over })).popups).toHaveLength(1);
    reactions.reset();
    reactions.coach(race(1, { d: clear }));
    expect(reactions.coach(race(2, { d: over })).popups).toEqual([]);
  });

  it('reset forgets every latch: a new race gets its own warnings', () => {
    const reactions = createRaceReactions(track);
    reactions.react({ type: 'crash', rider: 0 }, race(10));
    reactions.coach(race(10, { offRoad: true }));
    reactions.reset();
    expect(reactions.react({ type: 'crash', rider: 0 }, race(10.02)).popups).toHaveLength(1);
    expect(reactions.coach(race(10.02, { offRoad: true })).popups).toHaveLength(1);
  });
});
