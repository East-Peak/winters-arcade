import { NO_WILD } from '../track/wild';
import type { PlaceRow, RaceRecord } from './play';

const IDS = ['you', 'diesel', 'feather', 'metronome', 'limpet', 'rookie'] as const;

/**
 * A synthetic race record for unit tests: the player finishes in `place`, the five AI riders
 * take the other places in roster order, every gap `step` seconds.
 */
export function fakeRecord(
  place = 3,
  over: Partial<RaceRecord> = {},
  step = 0.5,
  winner?: string,
): RaceRecord {
  const ai = IDS.slice(1) as readonly string[];
  const aiOrder = winner ? [winner, ...ai.filter((id) => id !== winner)] : [...ai];
  let k = 0;
  const order = Array.from({ length: 6 }, (_, i) =>
    i + 1 === place ? 'you' : (aiOrder[k++] as string),
  );
  const places: PlaceRow[] = order.map((id, i) => ({
    id,
    place: i + 1,
    totalTime: 80 + i * step,
    status: 'finished',
  }));
  const mine = places.find((p) => p.id === 'you') as PlaceRow;
  return {
    course: 'slice',
    timedOut: false,
    projected: [],
    seed: 0,
    persona: 'competent',
    ids: IDS,
    status: 'finished',
    place,
    totalTime: mine.totalTime,
    penaltySeconds: 0,
    places,
    winnerId: (places[0] as PlaceRow).id,
    margin13: 2 * step,
    gapToWinner: (mine.totalTime as number) - 80,
    leadChanges: 2,
    secBunch: 70,
    secSolo: 10,
    secOff: 5,
    boosts: [3, 1, 1, 1, 1, 1],
    cups: [1, 0, 0, 0, 0, 0],
    busts: 0,
    bales: 0,
    shoulderSec: 0,
    draftSec: 20,
    pushSec: 8,
    lineSec: 0,
    windSec: 60,
    heldSec: 2,
    stackMax: 1,
    lastBoostOff: 1,
    bottle: true,
    boostSec: 8,
    legsSummit: 0.5,
    legsLine: 0.3,
    placeSummit: 3,
    placeKite: 3,
    leadChangeS: [200, 900],
    komBy: null,
    primeWinners: [],
    primeIds: [],
    wild: NO_WILD,
    primePaid: 0,
    fronted: false,
    moved: false,
    ...over,
  };
}
