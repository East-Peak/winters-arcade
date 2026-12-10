import { refDisplay } from './refDisplay';
import { gambleVelocity } from '../game/refGamble';
import type { AudioPort } from '../audioPort';
import { raceReadout } from '../game/readout';
import { livePlace } from '../game/race';
import { rungSurprise } from '../game/racePrimes';
import { windAt } from '../game/shelters';
import { raceSituation } from '../game/situation';
import type { Race } from '../game/types';
import type { TouchControls } from '../input';
import { canPush, TUNING, windWord } from '../sim';
import { occurrences, sampleAt, sectorAt } from '../track';
import type { Track } from '../track/types';
import { NO_BOOST, readBoost } from '../ui/readouts/boostLeft';
import { buttonAction } from '../ui/buttonAction';
import type { Hud } from '../ui/hud';
import type { Readouts } from '../ui/readouts';
import { tacticsLine } from '../game/tacticsLine';
import { tacticsText } from '../ui/copy';
import { courseMarks, primeCall, surpriseMark, type StripMark } from '../ui/readouts/marks';
import { raceMode, type ScreenState } from './screenFlow';

export interface HudPaintDeps {
  track: Track;
  hud: Pick<Hud, 'update'>;
  touch: Pick<TouchControls, 'setAction'>;
  readouts: Pick<Readouts, 'update' | 'showClimbCard'>;
  audio: Pick<AudioPort, 'setTerrain' | 'setSection'>;
  /** Play time, ms: the radar's hold times count in it, so a pause does not use them up. */
  now(): number;
}

export interface HudPainter {
  /** Every frame the race is not held. */
  paint(view: {
    race: Race;
    screen: ScreenState;
    /** The player is easing off right now. */
    easing: boolean;
    /** The ref has the player: the one button argues. */
    canArgue: boolean;
  }): void;
  /** A new race: the climb card may show again. */
  reset(): void;
}

/** Puts the race's state on the HUD, the thumb button, the radar and the sound. */
export function createHudPainter(deps: HudPaintDeps): HudPainter {
  const { track } = deps;
  /** The climb card follows the first feed zone; no feed or KOM means no card. */
  const firstFeedEnd = occurrences(track.course, 'kom').length
    ? occurrences(track.course, 'feed')[0]?.end
    : undefined;
  let climbCardShown = false;
  let boostClock = NO_BOOST;
  // The pads and primes the strip and the minimap draw. The surprise prime joins this list at its
  // bell (`rungSurprise`) and not before, so until then nothing handed on carries its place.
  const base = courseMarks(track.course);
  let withSurprise: { at: number; marks: StripMark[] } | null = null;
  const marksFor = (surprise: number | null): StripMark[] => {
    if (surprise === null) return base;
    if (withSurprise?.at !== surprise) {
      withSurprise = { at: surprise, marks: [...base, surpriseMark(surprise)] };
    }
    return withSurprise.marks;
  };

  /** The line about a live move, in words, or null. */
  const tacticOf = (race: Race): { kind: string; text: string } | null => {
    const line = tacticsLine(race);
    return line ? { kind: line.kind, text: tacticsText(line) } : null;
  };
  return {
    reset() {
      climbCardShown = false;
      boostClock = NO_BOOST;
    },
    paint({ race, screen, easing, canArgue }) {
      const player = race.riders[0];
      const mode = raceMode(screen);
      if (!player || mode === 'title') return;
      const action = buttonAction(mode, canArgue, race.action);
      const { effort } = player;
      const legsState = easing
        ? 'easing'
        : player.pushing
          ? 'pushing'
          : !canPush(effort)
            ? 'empty'
            : player.draft > 0
              ? 'drafting'
              : 'cruising';
      const situation = raceSituation(race, track);
      const boost = readBoost(boostClock, effort.attackTimeLeft);
      boostClock = boost.clock;
      deps.hud.update(
        {
          place: livePlace(race),
          riders: race.riders.length,
          penaltySeconds: player.penalty.penaltySeconds,
          legs: effort.legs,
          ...(race.effortMode === 'sit-in' &&
            mode === 'racing' &&
            player.effortFlow && { effortFlow: player.effortFlow }),
          legsState: mode === 'racing' ? legsState : 'cruising',
          windWord: windWord(windAt(race, track, player.s)),
          boosts: effort.matches,
          boostSlots: TUNING.effort.maxMatches,
          stack: effort.stack,
          boostLeft: boost.fraction,
          boostEnding: boost.ending,
          action,
          situation,
        },
        deps.now(),
      );
      // While the ref has you, the one button argues — on the phone's button too.
      deps.touch.setAction(action === 'argue' ? 'ARGUE' : action === 'attack' ? 'BOOST' : null);
      const marks = marksFor(rungSurprise(race));
      deps.readouts.update({
        ...(race.refRule === 'gamble' && {
          refStatus: {
            ...refDisplay(
              race.refRule,
              race.moto.offset,
              gambleVelocity(race),
              player.d,
              player.s,
            )!,
            over: player.d < 0,
            busted: player.penalty.holdTimeLeft > 0 || player.penalty.disqualified,
          },
        }),
        readout: raceReadout(race, track),
        situation,
        time: player.finishTime ?? race.time,
        marks,
        primeCall: primeCall(marks, {
          s: player.s,
          lead: race.riders.reduce((m, r) => Math.max(m, r.s), -Infinity),
          won: race.primesWon.map((w) => w.occurrence),
        }),
        boosts: effort.matches,
        tactic: tacticOf(race),
      });
      if (
        firstFeedEnd !== undefined &&
        !climbCardShown &&
        mode === 'racing' &&
        player.s >= firstFeedEnd
      ) {
        climbCardShown = true;
        deps.readouts.showClimbCard();
      }
      deps.audio.setTerrain(sampleAt(track, player.s).grade);
      deps.audio.setSection(sectorAt(track, player.s).musicLift);
    },
  };
}
