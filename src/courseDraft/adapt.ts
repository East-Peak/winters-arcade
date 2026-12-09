import type { Lake, Landmark, SetPiece } from '../track/course';
import type { SectorConfig } from '../track/types';
import type { Draft } from './compile';
import { OSM_CREDIT } from './review';

/**
 * What the game needs of a draft to run it as a course: the road's sectors and set pieces as the
 * engine reads them, and the words about the race. What the draft cannot say (the start, the
 * winds, how long a race takes) stays with whoever puts the course in the game.
 */
export interface GameCourseData {
  /** Pass to readouts with the road points; absent keeps the existing closed outline. */
  readonly outlineClosed?: false;
  readonly kind?: Draft['kind'];
  readonly shape?: Draft['shape'];
  readonly corners?: Draft['corners'];
  readonly geometry?: Draft['geometry'];
  readonly generator: string;
  readonly inputs: Draft['inputs'];
  readonly id: string;
  /** Who puts the race on, and where the real one is: the screens name all of it. */
  readonly about: {
    readonly event: string;
    readonly promoter: string;
    /** Defaults to "the"; an empty string omits the article. */
    readonly promoterArticle?: string;
    readonly place: string;
    readonly since: string;
    readonly link: string;
    /** The credit the road data's license asks for. */
    readonly credit: string;
  };
  readonly stage: string;
  /** One sentence under the stage; `{riders}` is the size of the field. */
  readonly blurb: string;
  readonly card: { readonly name: string; readonly facts: string; readonly dedication?: string };
  readonly sectors: readonly SectorConfig[];
  readonly pieces: readonly SetPiece[];
  /** Reservoirs and lakes beside the road, game metres. */
  readonly water: readonly Lake[];
  /**
   * The place the computer riders' decisive attacks are placed against: the finish when it stands
   * on a summit, else the KOM; null when the course has neither.
   */
  readonly decisive: Landmark | null;
}

/** How near a summit the finish counts as standing on it, real metres (the report's own rule). */
const SUMMIT_REACH_M = 100;

/** The real metre of a game metre of the lap, read along the sectors. */
function realAt(sectors: readonly SectorConfig[], gameM: number): number {
  const s =
    sectors.find((x) => gameM >= x.gameStart && gameM <= x.gameEnd) ?? sectors[sectors.length - 1];
  if (!s) return 0;
  const t = (gameM - s.gameStart) / (s.gameEnd - s.gameStart);
  return s.realStartM + t * (s.realEndM - s.realStartM);
}

const oneDecimal = (v: number): string => String(Math.round(v * 10) / 10);

/** Turns a draft into the data the game builds its course from. Pure: the same draft, the same bytes. */
export function adaptDraft(draft: Draft): GameCourseData {
  const { event } = draft;
  const kom = draft.pieces.find((p) => p.kind === 'kom');
  const onFinish = draft.climbs.find(
    (c) => Math.abs(c.summitM - draft.finish.realM) <= SUMMIT_REACH_M,
  );
  const komReal = kom ? realAt(draft.sectors, kom.at) : null;
  const onKom =
    komReal === null
      ? undefined
      : draft.climbs.find(
          (c) => komReal >= c.footM - SUMMIT_REACH_M && komReal <= c.summitM + SUMMIT_REACH_M,
        );
  const climb = onFinish ?? onKom;
  const miles = climb ? oneDecimal((climb.summitM - climb.footM) / draft.metresPerMile) : '';
  const tail = onFinish || !kom ? 'FINISH' : 'KOM';
  const decisive: Landmark | null = onFinish ? { piece: 'finish' } : kom ? { piece: kom.id } : null;
  return {
    generator: draft.generator,
    ...(draft.kind && { kind: draft.kind }),
    ...(draft.shape && { shape: draft.shape }),
    ...(draft.geometry && { geometry: draft.geometry, corners: draft.corners }),
    ...(draft.outlineClosed === false && { outlineClosed: false as const }),
    inputs: draft.inputs,
    id: draft.id,
    about: {
      event: event.name,
      promoter: event.promoter,
      ...(event.promoterArticle !== undefined && { promoterArticle: event.promoterArticle }),
      place: event.place,
      since: event.since,
      link: event.link,
      credit: OSM_CREDIT,
    },
    stage: `${event.name} · ${event.place}`,
    blurb: `${onFinish ? `${onFinish.name} to the line. ` : ''}Put on by ${[event.promoterArticle ?? 'the', event.promoter].filter(Boolean).join(' ')}, ${[event.place, event.since].filter(Boolean).join(', ')}. {riders} riders. One referee.`,
    card: {
      ...(climb
        ? { name: climb.name.toUpperCase(), facts: `${miles} MI · ${tail}` }
        : { name: event.name.toUpperCase(), facts: tail }),
      ...(event.dedication !== undefined && { dedication: event.dedication }),
    },
    sectors: draft.sectors,
    pieces: draft.pieces,
    water: draft.water,
    decisive,
  };
}
