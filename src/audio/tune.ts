/**
 * Which tune plays. Pure: the engine asks a `Tune` for its loop and tempos,
 * and the Tone backend picks synth patches by id.
 */
import { HURRY_BPM, LOOP_STEPS, expandLoop, targetBpm, type ScoreEvent } from './score';
import { LOOP_STEPS_B, expandLoopB, hurryBpmB, targetBpmB } from './scoreB';

export type TuneId = 'a' | 'b';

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
};

/** `?tune=a|b` (any build) picks the tune; anything else (or nothing) is tune a. */
export function parseTune(params: URLSearchParams): TuneId {
  return (params.get('tune') ?? '').toLowerCase() === 'b' ? 'b' : 'a';
}
