import { leaderFreeTrack } from '../game/leaderFree';
import { describe, expect, it } from 'vitest';
import { GAME } from '../game/config';
import { createRace } from '../game/race';
import { scene } from '../game/testScene';
import type { Race, RaceEvent, Rider } from '../game/types';
import { TUNING } from '../sim';
import { firstOccurrence, loadTrack } from '../track';
import { occurrences } from '../track/course';
import { bottlePopup, komPopup, POPUPS } from '../ui/copy';
import { baleSpans } from '../render/baleSpans';
import { createRaceReactions } from './raceEffects';

const track = loadTrack('slice');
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
    expect(r.effects).toMatchObject([{ kind: 'sound', name: 'grab' }]);
    expect(r.popups).toMatchObject([{ text: bottlePopup(true) }]);
    expect(
      fx().react({ type: 'grab', rider: 0, boost: false, occurrence: occ }, race(1)).popups,
    ).toMatchObject([{ text: bottlePopup(false) }]);
  });

  it('a musette says what was in the bag, in the arcade voice; a full rack says the Legs', () => {
    const say = (bag: 'one' | 'legs' | 'two', boost: boolean) =>
      fx().react({ type: 'grab', rider: 0, boost, occurrence: occ, bag }, race(1)).popups;
    expect(say('one', true)).toMatchObject([{ text: 'MUSETTE: ONE BOOST' }]);
    expect(say('legs', true)).toMatchObject([{ text: 'MUSETTE: FULL LEGS' }]);
    expect(say('two', true)).toMatchObject([{ text: 'MUSETTE: TWO BOOSTS' }]);
    expect(say('one', false)).toMatchObject([{ text: 'MUSETTE: LEGS UP' }]);
    expect(say('two', false)).toMatchObject([{ text: 'MUSETTE: LEGS UP' }]);
    expect(say('legs', false)).toMatchObject([{ text: 'MUSETTE: FULL LEGS' }]);
  });

  it('somebody else taking a bottle says nothing', () => {
    expect(
      fx().react({ type: 'grab', rider: 2, boost: true, occurrence: occ }, race(1)),
    ).toMatchObject({
      effects: [],
      popups: [],
    });
  });

  it('the feed zone ahead and a missed bottle are pop-ups only', () => {
    expect(fx().react({ type: 'feedAhead', occurrence: occ }, race(1))).toMatchObject({
      effects: [],
      popups: [{ text: POPUPS.feedAhead, tone: 'cool' }],
    });
    expect(fx().react({ type: 'missedBottle', occurrence: occ }, race(1))).toMatchObject({
      effects: [],
      popups: [{ text: POPUPS.missedBottle, tone: 'warn' }],
    });
  });

  it('the player boosting: sound, and a pop-up that counts the boosts alight', () => {
    const stacked = (stack: number) =>
      race(1, { effort: { ...(base.riders[0] as Rider).effort, stack } });
    const e: RaceEvent = { type: 'attack', rider: 0 };
    expect(fx().react(e, stacked(1))).toMatchObject({
      effects: [{ kind: 'sound', name: 'attack' }],
      popups: [{ text: 'Boost!' }],
    });
    expect(fx().react(e, stacked(3)).popups).toMatchObject([{ text: 'Triple boost!' }]);
    // Zero alight is read as one, as the pop-up always has.
    expect(fx().react(e, stacked(0)).popups).toMatchObject([{ text: 'Boost!' }]);
    expect(fx().react({ type: 'attack', rider: 3 }, stacked(1))).toMatchObject({
      effects: [],
      popups: [],
    });
  });

  it('a boost lit on a launch pad says what the pad gave', () => {
    const full = loadTrack('winters');
    const lap = createRace(full);
    const pad = occurrences(full.course, 'pad')[0]!;
    const at = (s: number): Race => ({
      ...lap,
      riders: lap.riders.map((r, i) =>
        i === 0 ? { ...r, s, effort: { ...r.effort, stack: 1 } } : r,
      ),
    });
    const fxFull = createRaceReactions(full);
    const e: RaceEvent = { type: 'attack', rider: 0 };
    expect(fxFull.react(e, at((pad.from + pad.to) / 2)).popups).toMatchObject([
      { text: 'Boost! Zone bonus: lasts 1.5x' },
    ]);
    expect(fxFull.react(e, at(pad.to + 60)).popups).toMatchObject([{ text: 'Boost!' }]);
  });

  it('a wind-up is called out only for a rider the player can see', () => {
    const player = base.riders[0] as Rider;
    const near = race(1, {}, { index: 2, patch: { s: player.s + 20 } });
    const far = race(1, {}, { index: 2, patch: { s: player.s + 400 } });
    const name = (base.riders[2] as Rider).profile.name;
    expect(fx().react({ type: 'windUp', rider: 2 }, near)).toMatchObject({
      effects: [],
      popups: [{ text: `${name} is winding it up!`, tone: 'cool' }],
    });
    expect(fx().react({ type: 'windUp', rider: 2 }, far)).toMatchObject({
      effects: [],
      popups: [],
    });
  });

  it('the last kilometre speeds the music up and says so', () => {
    expect(fx().react({ type: 'lastKilometre', occurrence: occ }, race(1))).toMatchObject({
      effects: [{ kind: 'music', change: 'hurry' }],
      popups: [{ text: POPUPS.lastKilometre, tone: 'warn' }],
    });
  });

  it('hay bales: the player hears once per contact, others never', () => {
    const reactions = fx();
    const crash: RaceEvent = { type: 'crash', rider: 0 };
    const first = reactions.react(crash, race(10));
    expect(first).toMatchObject({
      effects: [{ kind: 'sound', name: 'closeCall' }],
      popups: [{ text: POPUPS.hayBale, tone: 'warn' }],
    });
    // The rules repeat the event every step in the bales; the latch keeps it to one.
    expect(reactions.react(crash, race(10.02))).toMatchObject({ effects: [], popups: [] });
    expect(reactions.react(crash, race(10 + 2))).toMatchObject(first);
    expect(fx().react({ type: 'crash', rider: 4 }, race(10))).toMatchObject({
      effects: [],
      popups: [],
    });
  });

  it('a hit on a bale row says what is drawn there: the hay bales at the stacks, the guardrail along the rest', () => {
    const winters = loadTrack('winters');
    const start = createRace(winters);
    const at = (s: number): Race => ({
      ...start,
      time: 10,
      riders: start.riders.map((r, i) => (i === 0 ? { ...r, s } : r)),
    });
    const [first] = baleSpans(winters);
    const crash: RaceEvent = { type: 'crash', rider: 0 };
    const said = (s: number): string | undefined =>
      createRaceReactions(winters).react(crash, at(s)).popups[0]?.text;
    expect(said(first!.centre)).toBe(POPUPS.hayBale);
    expect(said(first!.from + 0.2)).toBe(POPUPS.hayBale);
    expect(said(first!.row.from + 5)).toBe(POPUPS.guardrail);
    expect(said(first!.to + 5)).toBe(POPUPS.guardrail);
    expect(said(first!.row.to - 5)).toBe(POPUPS.guardrail);
    // Outside the rows (never in play): the line it always had.
    expect(said(100)).toBe(POPUPS.hayBale);
    expect(POPUPS.guardrail).toBe('Guardrail! Oof.');
  });

  it('an espresso: the player gets a sound and a pop-up; a rider in view gets named', () => {
    expect(
      fx().react({ type: 'pickup', index: 0, rider: 0, occurrence: occ }, race(1)),
    ).toMatchObject({
      effects: [{ kind: 'sound', name: 'grab' }],
      popups: [{ text: POPUPS.pickup }],
    });
    const player = base.riders[0] as Rider;
    const near = race(1, {}, { index: 1, patch: { s: player.s + 10 } });
    const name = (base.riders[1] as Rider).profile.name;
    expect(fx().react({ type: 'pickup', index: 0, rider: 1, occurrence: occ }, near)).toMatchObject(
      {
        effects: [],
        popups: [{ text: `${name} took the espresso!`, tone: 'cool' }],
      },
    );
    const far = race(1, {}, { index: 1, patch: { s: player.s + 900 } });
    expect(fx().react({ type: 'pickup', index: 0, rider: 1, occurrence: occ }, far)).toMatchObject({
      effects: [],
      popups: [],
    });
  });

  it('sitting in, a close call, a release', () => {
    expect(fx().react({ type: 'sittingIn' }, race(1))).toMatchObject({
      effects: [{ kind: 'sound', name: 'sittingIn' }],
      popups: [{ text: POPUPS.sittingIn, tone: 'cool' }],
    });
    expect(fx().react({ type: 'closeCall' }, race(1))).toMatchObject({
      effects: [{ kind: 'sound', name: 'closeCall' }],
      popups: [{ text: POPUPS.closeCall, tone: 'warn' }],
    });
    expect(fx().react({ type: 'released' }, race(1))).toMatchObject({
      effects: [{ kind: 'refRelease' }, { kind: 'sound', name: 'released' }],
      popups: [{ text: POPUPS.released, tone: 'warn' }],
    });
  });

  it('a bust: tallied, the ref yells, the sound plays, no pop-up', () => {
    expect(fx().react({ type: 'bust', busts: 2 }, race(1))).toMatchObject({
      effects: [
        { kind: 'track', name: 'bust' },
        { kind: 'refYell', busts: 2 },
        { kind: 'sound', name: 'bust' },
      ],
      popups: [],
    });
  });

  it('a bust for a third close call in a minute says so to the ref’s bubble', () => {
    expect(fx().react({ type: 'bust', busts: 1, cause: 'repeat' }, race(1))).toMatchObject({
      effects: [
        { kind: 'track', name: 'bust' },
        { kind: 'refYell', busts: 1, repeat: true },
        { kind: 'sound', name: 'bust' },
      ],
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
    expect(fx().react(komOf(0), race(1))).toMatchObject({
      effects: [{ kind: 'sound', name: 'kom' }],
      popups: [{ text: komPopup(true), tone: 'good' }],
    });
    expect(fx().react({ ...komOf(0), boost: false }, race(1)).popups).toMatchObject([
      { text: komPopup(false), tone: 'good' },
    ]);
    const name = (base.riders[3] as Rider).profile.name;
    expect(fx().react(komOf(3), race(1, { s: top.at - 20 }))).toMatchObject({
      effects: [],
      popups: [{ text: `KOM: ${name}`, tone: 'cool' }],
    });
    expect(fx().react(komOf(3), race(1, { s: top.at - 900 }))).toMatchObject({
      effects: [],
      popups: [],
    });
  });

  it('a disqualification clears the pop-ups and plays its sound; nothing may sit above the ref', () => {
    expect(fx().react({ type: 'disqualified' }, race(1))).toMatchObject({
      effects: [{ kind: 'clearPopups' }, { kind: 'sound', name: 'disqualified' }],
      popups: [],
    });
  });

  it('only the player finishing has a sound', () => {
    expect(fx().react({ type: 'finish', rider: 0, occurrence: occ }, race(1))).toMatchObject({
      effects: [{ kind: 'sound', name: 'finish' }],
      popups: [],
    });
    expect(fx().react({ type: 'finish', rider: 2, occurrence: occ }, race(1))).toMatchObject({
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
    expect(reactions.coach(race(10, { d: clear }))).toMatchObject({ effects: [], popups: [] });
    expect(reactions.coach(race(10.1, { d: over })).popups).toMatchObject([
      { text: POPUPS.yellowLine, tone: 'warn' },
    ]);
    expect(reactions.coach(race(10.2, { d: over })).popups).toMatchObject([]);
    reactions.coach(race(10.5, { d: clear }));
    expect(reactions.coach(race(11, { d: over })).popups).toMatchObject([]);
    reactions.coach(race(11.5, { d: clear }));
    expect(reactions.coach(race(13.2, { d: over })).popups).toMatchObject([
      { text: POPUPS.yellowLine, tone: 'warn' },
    ]);
  });

  it('stays quiet about the line for a rider the ref is holding', () => {
    const player = base.riders[0] as Rider;
    const held = { ...player.penalty, holdTimeLeft: 3 };
    const reactions = createRaceReactions(track);
    reactions.coach(race(10, { d: clear }));
    expect(reactions.coach(race(10.1, { d: over, penalty: held })).popups).toMatchObject([]);
  });

  it('says "Off the road!" on leaving the tarmac, once until back on it a while', () => {
    const reactions = createRaceReactions(track);
    expect(reactions.coach(race(5, { offRoad: true })).popups).toMatchObject([
      { text: POPUPS.offRoad, tone: 'warn' },
    ]);
    expect(reactions.coach(race(5.02, { offRoad: true })).popups).toMatchObject([]);
    expect(reactions.coach(race(5.04, { offRoad: false })).popups).toMatchObject([]);
    expect(reactions.coach(race(9, { offRoad: true })).popups).toMatchObject([
      { text: POPUPS.offRoad, tone: 'warn' },
    ]);
  });

  /** The player in the sweep on the legal side, a rider up the road (so the cups there are the player's to take). */
  const sweeping = (s: number): Race =>
    race(s / 10, { s, d: clear }, { index: 1, patch: { s: s + 50 } });

  it('praises a clean line once, after a sweep ridden on the legal side', () => {
    const top = firstOccurrence(track.course, 'kom').at;
    const reactions = createRaceReactions(track);
    const said: string[] = [];
    for (let s = top + 100; s <= top + 530; s += 20)
      reactions.coach(sweeping(s)).popups.forEach((p) => said.push(p.text));
    expect(said).toMatchObject([POPUPS.cleanLine]);
  });

  it('a close call inside the sweep spoils the praise; one outside does not', () => {
    const top = firstOccurrence(track.course, 'kom').at;
    const ride = (spoilAt: number): string[] => {
      const reactions = createRaceReactions(track);
      const said: string[] = [];
      for (let s = top + 100; s <= top + 530; s += 20) {
        if (s === top + 200) reactions.react({ type: 'closeCall' }, race(s / 10, { s: spoilAt }));
        reactions.coach(sweeping(s)).popups.forEach((p) => said.push(p.text));
      }
      return said;
    };
    expect(ride(top + 200)).toMatchObject([]);
    expect(ride(top - 300)).toMatchObject([POPUPS.cleanLine]);
  });

  it('a bust in the sweep spoils the praise too', () => {
    const top = firstOccurrence(track.course, 'kom').at;
    const reactions = createRaceReactions(track);
    reactions.react({ type: 'bust', busts: 1 }, race(1, { s: top + 300 }));
    const said: string[] = [];
    for (let s = top + 100; s <= top + 530; s += 20)
      reactions.coach(sweeping(s)).popups.forEach((p) => said.push(p.text));
    expect(said).toMatchObject([]);
  });

  it('reminds "No boosts left" on a press with nothing to burn, at most every four seconds', () => {
    const player = base.riders[0] as Rider;
    const empty = {
      effort: { ...player.effort, matches: 0, attackTimeLeft: 0 },
    };
    const reactions = createRaceReactions(track);
    expect(reactions.coachPress(race(10, empty), true).popups).toMatchObject([
      { text: POPUPS.noBoosts, tone: 'warn' },
    ]);
    expect(reactions.coachPress(race(11, empty), true).popups).toMatchObject([]);
    expect(reactions.coachPress(race(15, empty), false).popups).toMatchObject([]);
    expect(reactions.coachPress(race(15, empty), true).popups).toHaveLength(1);
    const stocked = { effort: { ...player.effort, matches: 2, attackTimeLeft: 0 } };
    expect(createRaceReactions(track).coachPress(race(10, stocked), true).popups).toMatchObject([]);
  });

  it('pinned, as it is today: a replay stays quiet about the line until the old warning time passes', () => {
    const reactions = createRaceReactions(track);
    reactions.coach(race(70, { d: clear }));
    expect(reactions.coach(race(71, { d: over })).popups).toHaveLength(1);
    reactions.reset();
    reactions.coach(race(1, { d: clear }));
    expect(reactions.coach(race(2, { d: over })).popups).toMatchObject([]);
  });

  it('reset forgets that the rider was over the line, so the first crossing of a new race is said', () => {
    const reactions = createRaceReactions(track);
    reactions.coach(race(70, { d: clear }));
    expect(reactions.coach(race(71, { d: over })).popups).toHaveLength(1);
    reactions.reset();
    expect(reactions.coach(race(80, { d: over })).popups).toHaveLength(1);
  });

  it('reset forgets the "No boosts left" reminder', () => {
    const player = base.riders[0] as Rider;
    const empty = { effort: { ...player.effort, matches: 0, attackTimeLeft: 0 } };
    const reactions = createRaceReactions(track);
    expect(reactions.coachPress(race(10, empty), true).popups).toHaveLength(1);
    reactions.reset();
    expect(reactions.coachPress(race(11, empty), true).popups).toHaveLength(1);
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

describe('what a pop-up says about itself, for a director', () => {
  const fx = () => createRaceReactions(track);
  const player = base.riders[0] as Rider;
  const near = (i: number) => race(1, {}, { index: i, patch: { s: player.s + 10 } });
  const first = (r: { popups: readonly unknown[] }) => r.popups[0];

  it('carries a stable key, a source and, when it is about a rider, who', () => {
    expect(
      first(fx().react({ type: 'grab', rider: 0, boost: true, occurrence: 'x' }, race(1))),
    ).toMatchObject({ key: 'grab', source: 'race', rider: 0 });
    expect(first(fx().react({ type: 'windUp', rider: 2 }, near(2)))).toMatchObject({
      key: 'windUp',
      source: 'race',
      rider: 2,
    });
    expect(
      first(fx().react({ type: 'pickup', index: 0, rider: 1, occurrence: 'x' }, near(1))),
    ).toMatchObject({ key: 'pickup', rider: 1 });
    expect(first(fx().react({ type: 'closeCall' }, race(1)))).toMatchObject({
      key: 'closeCall',
      rider: 0,
    });
  });

  it('leaves the rider out of a message about nobody in particular', () => {
    const p = first(fx().react({ type: 'lastKilometre', occurrence: 'x' }, race(1))) as object;
    expect(p).toMatchObject({ key: 'lastKilometre', source: 'race' });
    expect('rider' in p).toBe(false);
    expect('voice' in p).toBe(false);
  });

  it('the coaching checks are their own source, about the player', () => {
    const over = TUNING.centerline.overLineD - 0.5;
    expect(first(fx().coach(race(10, { d: over })))).toMatchObject({
      key: 'yellowLine',
      source: 'coach',
      rider: 0,
    });
    expect(first(fx().coach(race(10, { offRoad: true })))).toMatchObject({
      key: 'offRoad',
      source: 'coach',
    });
    const empty = { effort: { ...player.effort, matches: 0, attackTimeLeft: 0 } };
    expect(first(fx().coachPress(race(10, empty), true))).toMatchObject({
      key: 'noBoosts',
      source: 'coach',
      rider: 0,
    });
  });

  it('every key a message can have is one of a known few', () => {
    const keys = new Set<string>();
    const events: RaceEvent[] = [
      { type: 'grab', rider: 0, boost: true, occurrence: 'x' },
      { type: 'feedAhead', occurrence: 'x' },
      { type: 'missedBottle', occurrence: 'x' },
      { type: 'attack', rider: 0 },
      { type: 'lastKilometre', occurrence: 'x' },
      { type: 'crash', rider: 0 },
      { type: 'pickup', index: 0, rider: 0, occurrence: 'x' },
      { type: 'sittingIn' },
      { type: 'closeCall' },
      { type: 'released' },
      { type: 'kom', rider: 0, boost: true, occurrence: 'x' },
    ];
    for (const e of events) for (const p of fx().react(e, race(1)).popups) keys.add(p.key);
    expect([...keys].sort()).toEqual(
      [
        'attack',
        'closeCall',
        'crash',
        'feedAhead',
        'grab',
        'kom',
        'lastKilometre',
        'missedBottle',
        'pickup',
        'released',
        'sittingIn',
      ].sort(),
    );
  });
});

describe('the player’s ally blocks for the player (B4)', () => {
  const winters = loadTrack('winters');
  const blocking = (time: number, holds = true): Race => {
    const r = scene(
      [0, 1, 2, 3, 4, 5].map((i) => ({ s: 1000 - i * 5, d: 1.8, v: 20 })),
      [],
      winters,
    );
    return {
      ...r,
      time,
      move: {
        tick: 5,
        move: { riders: ['you'], since: 2, gap: 4, trend: 0, streak: {} },
        ended: null,
      },
      allocation: {
        tick: 5,
        roles: ['ride', 'ride', 'ride', 'block', 'ride', 'ride'],
        since: [0, 0, 0, 0, 0, 0],
        rest: [0, 0, 0, 0, 0, 0],
        passed: [0, 0, 0, 0, 0, 0],
        sitUp: -1,
        bunchS: -1,
        members: [true, false, false, false, false, false],
      },
      riders: r.riders.map((x, i) =>
        i === 3 && holds ? { ...x, brain: { intent: 'block', memory: { hold: 1 } } } : x,
      ),
    };
  };

  it('says "Metronome is blocking for you" once, the first time it holds the front, as a toast about the ally', () => {
    const reactions = createRaceReactions(winters);
    // The player is up the road in a move, so the ghost cups are explained on the first step too.
    const about = (r: Race) => reactions.coach(r).popups.filter((p) => p.key === 'allyBlock');
    expect(about(blocking(20, false))).toEqual([]);
    const first = about(blocking(21));
    expect(first).toMatchObject([
      { key: 'allyBlock', rider: 3, text: 'Metronome is blocking for you', tone: 'cool' },
    ]);
    expect(about(blocking(22))).toEqual([]);
    expect(reactions.coach(blocking(90)).popups).toEqual([]);
  });

  it('is said again in a new race', () => {
    const reactions = createRaceReactions(winters);
    reactions.coach(blocking(21));
    reactions.reset();
    expect(reactions.coach(blocking(21)).popups.filter((p) => p.key === 'allyBlock')).toHaveLength(
      1,
    );
  });

  it('is never said on the slice, where nobody blocks', () => {
    const reactions = createRaceReactions(track);
    expect(reactions.coach(race(30)).popups).toEqual([]);
  });
});

describe('the cups turn to ghosts for a player the rule keeps them from', () => {
  /** The player at 500 m: leading the race unless `led` puts rider 1 up the road. */
  const at500 = (time: number, player: Partial<Rider> = {}, led = false): Race =>
    race(time, { s: 500, v: 15, ...player }, led ? { index: 1, patch: { s: 550 } } : undefined);
  const said = (r: { popups: readonly { key: string }[] }) => r.popups.map((p) => p.key);

  it('says why the first time it happens in a race, in a line a phone can hold', () => {
    const fx = createRaceReactions(track);
    // In the bunch: solid cups, nothing to explain.
    expect(said(fx.coach(at500(20, {}, true)))).toEqual([]);
    expect(fx.coach(at500(30)).popups).toMatchObject([
      { key: 'cupLeft', source: 'coach', rider: 0, text: POPUPS.cupLeft, tone: 'cool' },
    ]);
    // No longer than the longest toast the phone already shows.
    expect(POPUPS.cupLeft.length).toBeLessThanOrEqual(POPUPS.feedAhead.length);
  });

  it('says it once a race, however often the player takes the front, and again in a new race', () => {
    const fx = createRaceReactions(track);
    expect(said(fx.coach(at500(30)))).toEqual(['cupLeft']);
    expect(said(fx.coach(at500(30.02)))).toEqual([]);
    expect(said(fx.coach(at500(40, {}, true)))).toEqual([]);
    expect(said(fx.coach(at500(50)))).toEqual([]);
    fx.reset();
    expect(said(fx.coach(at500(5)))).toEqual(['cupLeft']);
  });

  it('says the cups are gone because the player is clear of the field, not because it leads', () => {
    expect(POPUPS.cupLeft).toMatch(/clear/i);
    expect(POPUPS.cupLeft).not.toMatch(/leading/i);
  });

  it('says nothing while the player leads with the field on its wheel: the cups are open in groups', () => {
    // 2 m back at 15 m/s is 0.13 s: inside the 0.3 s `leaderClear` (it was 5 m at a 1 s rule).
    const together = race(30, { s: 500, v: 15 }, { index: 1, patch: { s: 498, v: 15 } });
    expect(said(createRaceReactions(track).coach(together))).toEqual([]);
  });

  it('never explains denied cups in the leader-free play-test, including after reset', () => {
    const fx = createRaceReactions(leaderFreeTrack(track, true));
    expect(said(fx.coach(at500(30)))).not.toContain('cupLeft');
    fx.reset();
    expect(said(fx.coach(at500(30)))).not.toContain('cupLeft');
  });

  it('says nothing while the cups are solid', () => {
    const quiet = (r: Race) => expect(said(createRaceReactions(track).coach(r))).toEqual([]);
    // The rack is full: the carry limit, not the rule.
    quiet(at500(30, { effort: { ...base.riders[0]!.effort, matches: TUNING.effort.maxMatches } }));
    // The race is over.
    quiet({ ...at500(30), phase: 'finished' });
    // Another rule: with every rider free to take a cup, nothing is kept from anyone.
    const pickups = GAME.pickups as { leaderTakes: number };
    const shipped = pickups.leaderTakes;
    pickups.leaderTakes = 1;
    try {
      quiet(at500(30));
    } finally {
      pickups.leaderTakes = shipped;
    }
  });
});

it('routes the final-lap event to the existing bell cue without a popup', () => {
  expect(createRaceReactions(track).react({ type: 'finalLapBell' }, base)).toEqual({
    effects: [{ kind: 'sound', name: 'bell' }],
    popups: [],
  });
});
