import { describe, expect, it } from 'vitest';
import { adaptDraft } from './adapt';
import type { Draft } from './compile';

/** A small draft: three sectors, a feed, a KOM on one climb and the finish on the top of another. */
const draft = (over: Partial<Draft> = {}): Draft =>
  ({
    generator: 'course-draft/1',
    inputs: { routeSha256: 'r', courseSha256: 'c' },
    id: 'hills',
    event: {
      name: 'Hills Road Race',
      promoter: 'Hills Bicycle Club',
      place: 'Hilltown, CA',
      since: 'since 1960',
      link: 'https://example.org/hills',
    },
    direction: 'clockwise',
    lapRealM: 3000,
    lapGameM: 900,
    sectors: [
      sector('flat', 0, 300, 0, 1000),
      sector('first-climb', 300, 500, 1000, 1500),
      sector('second-climb', 500, 900, 1500, 3000),
    ],
    lengthened: [],
    pieces: [
      { kind: 'kom', id: 'summit', at: 500, label: 'KOM · FIRST CLIMB' },
      { kind: 'finish', id: 'finish', at: 880 },
    ],
    skipped: [],
    notes: [],
    sections: [],
    climbs: [
      { id: 'first-climb', name: 'First Climb', footM: 1000, summitM: 1500 },
      { id: 'second-climb', name: 'Second Climb', footM: 1500, summitM: 2900 },
    ],
    landmarks: [],
    metresPerMile: 1000,
    finish: { realM: 2900, gameM: 880, lapLineGameM: 900 },
    corners: [],
    anchors: {},
    ...over,
  }) as Draft;

function sector(
  name: string,
  gameStart: number,
  gameEnd: number,
  realStartM: number,
  realEndM: number,
) {
  return {
    name,
    gameStart,
    gameEnd,
    realStartM,
    realEndM,
    turnScale: 1,
    maxCurvature: 0.02,
    gradeScale: 1.5,
    maxGrade: 0.06,
    musicLift: 0,
  };
}

describe('adaptDraft water', () => {
  const lake = {
    id: 'pond',
    name: 'The Pond',
    side: 'right',
    from: 100,
    to: 300,
    shore: [
      [100, 50, 150],
      [300, 80, 200],
    ],
  } as const;

  it('carries the water over as it is', () => {
    expect(adaptDraft(draft({ water: [lake] })).water).toEqual([lake]);
  });

  it('has none when the draft has none', () => {
    expect(adaptDraft(draft({ water: [] })).water).toEqual([]);
  });
});

describe('adaptDraft', () => {
  it('carries the sectors and pieces over untouched', () => {
    const d = draft();
    const out = adaptDraft(d);
    expect(out.sectors).toEqual(d.sectors);
    expect(out.pieces).toEqual(d.pieces);
  });

  it('names the club, the place and the year on the event, and credits the road data', () => {
    const { about } = adaptDraft(draft());
    expect(about).toEqual({
      event: 'Hills Road Race',
      promoter: 'Hills Bicycle Club',
      place: 'Hilltown, CA',
      since: 'since 1960',
      link: 'https://example.org/hills',
      credit: 'Map data © OpenStreetMap contributors',
    });
  });

  it('says the stage, and a blurb that names the club and the climb the finish stands on', () => {
    const out = adaptDraft(draft());
    expect(out.stage).toBe('Hills Road Race · Hilltown, CA');
    expect(out.blurb).toBe(
      'Second Climb to the line. Put on by the Hills Bicycle Club, Hilltown, CA, since 1960. {riders} riders. One referee.',
    );
  });

  it('makes the climb card from the climb the finish stands on, its length in the course miles', () => {
    expect(adaptDraft(draft()).card).toEqual({ name: 'SECOND CLIMB', facts: '1.4 MI · FINISH' });
  });

  it('points the riders scripts at the finish when it stands on a summit', () => {
    expect(adaptDraft(draft()).decisive).toEqual({ piece: 'finish' });
  });

  it('points them at the KOM when the finish is on no climb, and at nothing when there is neither', () => {
    const flat = draft({ finish: { realM: 600, gameM: 880, lapLineGameM: 900 } });
    expect(adaptDraft(flat).decisive).toEqual({ piece: 'summit' });
    expect(adaptDraft(flat).card.facts).toBe('0.5 MI · KOM');
    const none = draft({
      finish: { realM: 600, gameM: 880, lapLineGameM: 900 },
      pieces: [{ kind: 'finish', id: 'finish', at: 880 }],
    });
    expect(adaptDraft(none).decisive).toBeNull();
  });
});

it('omits the year separator when the event has no year', () => {
  const d = draft();
  expect(adaptDraft({ ...d, event: { ...d.event, since: '' } }).blurb).toBe(
    'Second Climb to the line. Put on by the Hills Bicycle Club, Hilltown, CA. {riders} riders. One referee.',
  );
});

it('carries an empty promoter article to the game and uses it in the blurb', () => {
  const d = draft();
  const event = { ...d.event, promoterArticle: '' as const };
  const out = adaptDraft({ ...d, event });
  expect(out.about).toMatchObject({ promoterArticle: '' });
  expect(out.blurb).toBe(
    'Second Climb to the line. Put on by Hills Bicycle Club, Hilltown, CA, since 1960. {riders} riders. One referee.',
  );
});

it('carries dedication onto cards with and without a climb', () => {
  const dedication = 'In honor of our community';
  for (const climbs of [draft().climbs, []]) {
    const d = draft({ climbs, event: { ...draft().event, dedication } });
    expect(adaptDraft(d).card).toMatchObject({ dedication });
  }
  expect(adaptDraft(draft()).card).not.toHaveProperty('dedication');
});
