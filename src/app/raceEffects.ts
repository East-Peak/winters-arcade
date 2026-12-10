/**
 * What the race's news does the moment it happens, kept apart from how it is shown.
 *
 * `react` (a `RaceEvent`) and the two `coach` checks (the things worth telling the player
 * that the rules themselves don't announce) each return a `Reaction`:
 * - `effects`: the immediate consequences (a sound, the music, the tally, the ref's bubble,
 *   clearing the screen of pop-ups). They are never delayed, whatever happens to the pop-ups.
 * - `popups`: the words to put up, as data. Today they go straight to the HUD; this is the
 *   seam a callout director routes them through.
 *
 * Nothing here touches the DOM, the audio engine or the clock; the controller applies what
 * comes back. The state kept is the rules' own: how often each kind of contact is worth
 * saying (the latches) and the sweep judge's verdict on the "clean line".
 */
import { cupsKeptFrom } from '../game/cups';
import { allyBlocksFor, tacticsLine } from '../game/tacticsLine';
import { createSweepJudge, isNewsFromRider, isNewsKom, type SweepJudge } from '../game/news';
import { SURPRISE_PRIME_ID } from '../game/racePrimes';
import type { Race, RaceEvent } from '../game/types';
import type { SoundName } from '../audioPort';
import { isHeld, TUNING } from '../sim';
import { firstOccurrence } from '../track';
import { padTest } from './bodyController';
import type { Track } from '../track/types';
import { wallAt } from '../render/baleSpans';
import { createContactLatch } from '../ui/contact';
import { allyBlockPopup, bottlePopup, boostPopup, komPopup, POPUPS, primePopup } from '../ui/copy';
import { createEmptyBoostNag } from '../ui/emptyBoost';
import type { PopupTone } from '../ui/hud';
import type { TallyEvent } from '../ui/tally';
import type { PopupKey } from './calloutPolicy';

export type Effect =
  | { readonly kind: 'sound'; readonly name: SoundName }
  | { readonly kind: 'music'; readonly change: 'hurry' }
  | { readonly kind: 'track'; readonly name: TallyEvent }
  | { readonly kind: 'refYell'; readonly busts: number; readonly repeat?: true }
  | { readonly kind: 'refRelease' }
  /** Every pop-up off the screen at once: a disqualification says nothing else. */
  | { readonly kind: 'clearPopups' };

export interface Popup {
  /** Stable, the event or check that made it (`grab`, `yellowLine`): the row of the director's policy. */
  readonly key: PopupKey;
  /** From the race's own events, or from the coaching checks that sit outside them. */
  readonly source: 'race' | 'coach';
  /** Who it is about, by rider index (0 is the player); left out when it is about nobody in particular. */
  readonly rider?: number;
  readonly text: string;
  /** Left out for the default (gold, "good news"). */
  readonly tone?: PopupTone;
  /** A voice line to play on the same beat. Nothing sets it yet. */
  readonly voice?: string;
}

export interface Reaction {
  readonly effects: readonly Effect[];
  readonly popups: readonly Popup[];
}

const NOTHING: Reaction = { effects: [], popups: [] };
const sound = (name: SoundName): Effect => ({ kind: 'sound', name });
const say = (
  key: PopupKey,
  source: Popup['source'],
  rider: number | undefined,
  text: string,
  tone?: PopupTone,
): Popup => ({
  key,
  source,
  ...(rider === undefined ? {} : { rider }),
  text,
  ...(tone ? { tone } : {}),
});

export interface RaceReactions {
  /** An event the race reported this step; `race` is the race after the step. */
  react(event: RaceEvent, race: Race): Reaction;
  /** Every step, after the events: the line, the verge and the sweep. */
  coach(race: Race): Reaction;
  /** Every step, before it: was the boost button pressed with nothing to burn? */
  coachPress(race: Race, pressed: boolean): Reaction;
  /** A new race: every latch and the sweep judge start over. */
  reset(): void;
}

export function createRaceReactions(track: Track): RaceReactions {
  /** The sweep judge and the climb follow the first KOM. */
  const komAt = firstOccurrence(track.course, 'kom').at;
  let sweep: SweepJudge = createSweepJudge(komAt);
  let lineWarnedAt = -Infinity;
  let wasOverLine = false;
  /** Each kind of contact says its piece once, until the player has been clear a while. */
  const baleContact = createContactLatch();
  const offRoadContact = createContactLatch();
  const emptyNag = createEmptyBoostNag();
  /** The player's ally has been said to block for them, this race. */
  let allyBlockSaid = false;
  /** Why the cups turned to ghosts has been explained, this race: the first time is enough. */
  let cupLeftSaid = false;
  const cooperationSaid = new Set<number>();
  let cooperationAt = -Infinity;

  /** The launch pads, per showing: a boost lit on one says what the pad gave. */
  const onAPad = padTest(track);

  const nameOf = (race: Race, rider: number, fallback: string): string =>
    race.riders[rider]?.profile.name ?? fallback;

  function react(event: RaceEvent, race: Race): Reaction {
    switch (event.type) {
      case 'grab':
        if (event.rider !== 0) return NOTHING;
        return {
          effects: [sound('grab')],
          popups: [say('grab', 'race', 0, bottlePopup(event.boost, event.bag))],
        };
      case 'feedAhead':
        return {
          effects: [],
          popups: [say('feedAhead', 'race', undefined, POPUPS.feedAhead, 'cool')],
        };
      case 'missedBottle':
        return {
          effects: [],
          popups: [say('missedBottle', 'race', 0, POPUPS.missedBottle, 'warn')],
        };
      case 'attack': {
        if (event.rider !== 0) return NOTHING;
        const alight = Math.max(1, race.riders[0]?.effort.stack ?? 1);
        return {
          effects: [sound('attack')],
          popups: [say('attack', 'race', 0, boostPopup(alight, onAPad(race.riders[0]?.s ?? 0)))],
        };
      }
      case 'windUp':
        // The tell: called out so a newcomer learns what the rocking bike means — for a rider
        // close enough to be seen rocking.
        if (!isNewsFromRider(race, event.rider)) return NOTHING;
        return {
          effects: [],
          popups: [
            say(
              'windUp',
              'race',
              event.rider,
              `${nameOf(race, event.rider, 'Someone')} is winding it up!`,
              'cool',
            ),
          ],
        };
      case 'crosswind':
        return {
          effects: [],
          popups: [say('crosswind', 'race', 0, POPUPS.crosswind, 'cool')],
        };
      case 'lastKilometre':
        return {
          effects: [{ kind: 'music', change: 'hurry' }],
          popups: [say('lastKilometre', 'race', undefined, POPUPS.lastKilometre, 'warn')],
        };
      case 'crash':
        // The rules say so every step the rider is in the bales; the player hears it once.
        if (event.rider !== 0 || !baleContact.step(true, race.time)) return NOTHING;
        // What was hit is what is drawn there: the bales where the stacks stand, the guardrail along the rest of the row.
        return {
          effects: [sound('closeCall')],
          popups: [
            say(
              'crash',
              'race',
              0,
              wallAt(track, race.riders[0]?.s ?? 0) === 'rail' ? POPUPS.guardrail : POPUPS.hayBale,
              'warn',
            ),
          ],
        };
      case 'pickup':
        // Someone else got there first: say who, so the missing cup makes sense.
        if (event.rider !== 0) {
          if (!isNewsFromRider(race, event.rider)) return NOTHING;
          return {
            effects: [],
            popups: [
              say(
                'pickup',
                'race',
                event.rider,
                `${nameOf(race, event.rider, 'Someone')} took the espresso!`,
                'cool',
              ),
            ],
          };
        }
        return { effects: [sound('grab')], popups: [say('pickup', 'race', 0, POPUPS.pickup)] };
      case 'sittingIn':
        return {
          effects: [sound('sittingIn')],
          popups: [say('sittingIn', 'race', 0, POPUPS.sittingIn, 'cool')],
        };
      case 'closeCall':
        sweep.spoil(race.riders[0]?.s ?? 0);
        return {
          effects: [sound('closeCall')],
          popups: [say('closeCall', 'race', 0, POPUPS.closeCall, 'warn')],
        };
      case 'bust':
        sweep.spoil(race.riders[0]?.s ?? 0);
        return {
          effects: [
            { kind: 'track', name: 'bust' },
            {
              kind: 'refYell',
              busts: event.busts,
              ...(event.cause === 'repeat' && { repeat: true }),
            },
            sound('bust'),
          ],
          popups: [],
        };
      case 'released':
        return {
          effects: [{ kind: 'refRelease' }, sound('released')],
          popups: [say('released', 'race', 0, POPUPS.released, 'warn')],
        };
      case 'kom':
        if (event.rider !== 0) {
          // Race news, but only from the summit's neighbourhood: further back it is noise.
          return isNewsKom(race, event, track.course)
            ? {
                effects: [],
                popups: [
                  say('kom', 'race', event.rider, `KOM: ${nameOf(race, event.rider, '')}`, 'cool'),
                ],
              }
            : NOTHING;
        }
        return {
          effects: [sound('kom')],
          popups: [say('kom', 'race', 0, komPopup(event.boost), 'good')],
        };
      case 'finalLapBell':
        return { effects: [sound('bell')], popups: [] };
      case 'primeAhead':
        // The bell is the course strip's to say ("PRIME IN 300 m"): no pop-up over the road. The
        // surprise prime, which nothing else announces, also rings an audible bell.
        return event.occurrence.startsWith(SURPRISE_PRIME_ID)
          ? { effects: [sound('bell')], popups: [] }
          : NOTHING;
      case 'prime':
        if (event.rider !== 0) {
          // Every prime names its winner, wherever they are on the road (a BIG: see the policy).
          return {
            effects: [],
            popups: [
              say('prime', 'race', event.rider, `PRIME: ${nameOf(race, event.rider, '')}`, 'cool'),
            ],
          };
        }
        return {
          effects: [sound('grab')],
          popups: [say('prime', 'race', 0, primePopup(event.boost), 'good')],
        };
      case 'disqualified':
        // Nothing may say "back in the race" above the ref's last word.
        return { effects: [{ kind: 'clearPopups' }, sound('disqualified')], popups: [] };
      case 'finish':
        return event.rider === 0 ? { effects: [sound('finish')], popups: [] } : NOTHING;
    }
  }

  function coach(race: Race): Reaction {
    const player = race.riders[0];
    if (!player) return NOTHING;
    const popups: Popup[] = [];
    const coop = race.cooperation;
    if (coop && race.phase === 'racing' && race.time - cooperationAt >= 12) {
      const line = tacticsLine(race);
      const cue =
        (coop.opportunities[0] ?? 0) - (coop.recent[0] ?? 0) >= 6
          ? 2
          : line?.working === 4
            ? 1
            : line?.kind === 'hesitating' && coop.groups.some((g) => g.stalled >= 6)
              ? 0
              : -1;
      if (cue >= 0 && !cooperationSaid.has(cue)) {
        cooperationSaid.add(cue);
        cooperationAt = race.time;
        const words = [
          "They're looking at each other",
          'Four taking turns behind',
          "You've missed your turn",
        ];
        popups.push(say('cooperation', 'coach', undefined, words[cue]!, 'cool'));
      }
    }
    const overLine = player.d < TUNING.centerline.overLineD;
    if (overLine && !wasOverLine && race.time - lineWarnedAt > 3 && !isHeld(player.penalty)) {
      lineWarnedAt = race.time;
      popups.push(say('yellowLine', 'coach', 0, POPUPS.yellowLine, 'warn'));
    }
    wasOverLine = overLine;
    // Said on leaving the tarmac, and not again until the player has been back on it a while.
    if (offRoadContact.step(player.offRoad, race.time))
      popups.push(say('offRoad', 'coach', 0, POPUPS.offRoad, 'warn'));
    // "Clean line" only for a player who rode the whole sweep on the legal side of the line.
    if (sweep.step(player.s, { overLine, offRoad: player.offRoad }) === true)
      popups.push(say('cleanLine', 'coach', 0, POPUPS.cleanLine));
    // The first time the player's ally holds the front for the player's own move: said once a race.
    const ally = allyBlockSaid ? null : allyBlocksFor(race);
    if (ally !== null) {
      allyBlockSaid = true;
      popups.push(
        say('allyBlock', 'coach', ally, allyBlockPopup(nameOf(race, ally, 'Your ally')), 'cool'),
      );
    }
    // The cups turn to ghosts the moment the rule in force keeps them from the player (leading
    // the race and clear of the field, as shipped): the first time in a race, say why.
    if (!cupLeftSaid && cupsKeptFrom(race, track, 0)) {
      cupLeftSaid = true;
      popups.push(say('cupLeft', 'coach', 0, POPUPS.cupLeft, 'cool'));
    }
    return popups.length > 0 ? { effects: [], popups } : NOTHING;
  }

  function coachPress(race: Race, pressed: boolean): Reaction {
    const me = race.riders[0];
    if (!me) return NOTHING;
    const nag = emptyNag.step(
      {
        pressed,
        matches: me.effort.matches,
        burning: me.effort.attackTimeLeft > 0,
        held: isHeld(me.penalty),
        racing: race.phase === 'racing',
      },
      race.time,
    );
    return nag
      ? { effects: [], popups: [say('noBoosts', 'coach', 0, POPUPS.noBoosts, 'warn')] }
      : NOTHING;
  }

  return {
    react,
    coach,
    coachPress,
    reset() {
      sweep = createSweepJudge(komAt);
      wasOverLine = false;
      // `lineWarnedAt` is deliberately left alone, as in the code this was lifted from: it is
      // a race clock that restarts at zero, so a replay stays quiet about the line until it
      // passes the previous race's last warning. That reads as a bug; fixing it is a behavior
      // change this refactor doesn't make.
      baleContact.reset();
      offRoadContact.reset();
      emptyNag.reset();
      allyBlockSaid = false;
      cupLeftSaid = false;
      cooperationSaid.clear();
      cooperationAt = -Infinity;
    },
  };
}
