/**
 * Which tune plays. Pure: the engine asks a `Tune` for its loop and tempos,
 * and the Tone backend picks synth patches by id.
 */
import { HURRY_BPM, LOOP_STEPS, expandLoop, targetBpm, type ScoreEvent } from './score';
import { LOOP_STEPS_C, expandLoopC, hurryBpmC, targetBpmC } from './scoreC';
import { LOOP_STEPS_B, expandLoopB, hurryBpmB, targetBpmB } from './scoreB';

export type TuneId = 'a' | 'b' | 'c';

export interface Tune {
  id: TuneId;
  expandLoop(): ScoreEvent[];
  /** Length of the loop in sixteenths. */
  loopSteps: number;
  targetBpm(grade: number): number;
  hurryBpm: number;
}

export const TUNES: Record<TuneId, Tune> = {
  a: { id: 'a', expandLoop, loopSteps: LOOP_STEPS, targetBpm, hurryBpm: HURRY_BPM },
  b: {
    id: 'b',
    expandLoop: expandLoopB,
    loopSteps: LOOP_STEPS_B,
    targetBpm: targetBpmB,
    hurryBpm: hurryBpmB(),
  },
  c: {
    id: 'c',
    expandLoop: expandLoopC,
    loopSteps: LOOP_STEPS_C,
    targetBpm: targetBpmC,
    hurryBpm: hurryBpmC(),
  },
};

/** `?tune=a|b|c` (any build) picks the tune; anything else (or nothing) is tune a. */
export function parseTune(params: URLSearchParams): TuneId {
  const asked = (params.get('tune') ?? '').toLowerCase();
  return asked === 'b' || asked === 'c' ? asked : 'a';
}

/** Every tune, in the order the music choice lists them. */
export const TUNE_IDS: readonly TuneId[] = ['a', 'b', 'c'];

/** `?tune=a|b|c` asked for a tune: it wins over the course's and the player's pick. Null when it is absent. */
export function askedTune(params: URLSearchParams): TuneId | null {
  const asked = (params.get('tune') ?? '').toLowerCase();
  return asked === 'a' || asked === 'b' || asked === 'c' ? asked : null;
}
