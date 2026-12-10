import type { OfficialRole } from './props/officials';
import { LANDSCAPE_RIG } from './camera';
import type { RacerStyle } from './riderRound';
import { Box3, Vector3, PerspectiveCamera } from 'three';
import { PERSON_POSES, BUILDS, LEGS, HEIGHTS } from './personBody';

export const modelsEnabled = (params: URLSearchParams, dev: boolean): boolean =>
  params.has('models') && (dev || params.has('probe'));

type Direction = readonly [number, number, number];
export const MODEL_CAMERAS: readonly { id: string; direction: Direction }[] = [
  { id: 'front', direction: [0, 0.12, -1] },
  { id: 'rear', direction: [0, 0.12, 1] },
  { id: 'left', direction: [-1, 0.12, 0] },
  { id: 'right', direction: [1, 0.12, 0] },
  { id: 'front-three-quarter', direction: [1, 0.35, -1] },
  { id: 'rear-three-quarter', direction: [-1, 0.35, 1] },
  { id: 'top', direction: [0, 1, 0] },
];
export interface ModelEntry {
  id: string;
  kind:
    | 'variety'
    | 'faces'
    | 'racer'
    | 'pack'
    | 'part'
    | 'person'
    | 'cone'
    | 'moto'
    | 'podium'
    | 'broken'
    | 'tractor'
    | 'parked'
    | 'official'
    | 'scenery'
    | 'vehicle'
    | 'platform';
  style?: RacerStyle;
  far?: boolean;
  barrier?: boolean;
  official?: OfficialRole;
  grip?: 'hoods' | 'drops';
  crank?: number;
  ridingPose?: 'standing' | 'sprint' | 'tuck' | 'push';
  part?: string;
  pose?: (typeof PERSON_POSES)[number];
  shirt?: number;
  build?: number;
  legs?: number;
  height?: number;
  reaction?: number;
  bounce?: boolean;
  waving?: -1 | 1;
  mood?: 'cheer' | 'wave' | 'idle';
}
const entries: ModelEntry[] = [];
for (const far of [false, true])
  for (const grip of ['hoods', 'drops'] as const)
    for (const crank of [0, 120, 240]) {
      entries.push({
        id: `racer-${far ? 'far' : 'near'}-${grip}-${crank}`,
        kind: 'racer',
        far,
        grip,
        crank,
      });
    }
for (const far of [false, true])
  for (const ridingPose of ['standing', 'sprint', 'tuck'] as const)
    entries.push({
      id: `racer-${far ? 'far' : 'near'}-${ridingPose}-120`,
      kind: 'racer',
      far,
      ridingPose,
      crank: 120,
    });
for (const crank of [0, 120, 240])
  entries.push({ id: `racer-near-push-${crank}`, kind: 'racer', ridingPose: 'push', crank });
entries.push({ id: 'racer-pack-12', kind: 'pack' });
for (const entry of [...entries]) entries.push({ ...entry, id: `${entry.id}-pro`, style: 'pro' });
// Frame subcomponents share a single production mesh: preserve their assembly and inspect in context.
export const BIKE_PARTS = [
  'bike',
  'frame',
  'fork-crown',
  'head-tube',
  'bars-levers',
  'saddle-post',
  'crank',
  'chainring',
  'chain',
  'cassette',
  'derailleur-hanger',
  'wheels',
  'tires',
  'brakes',
  'pedals',
] as const;
for (const part of BIKE_PARTS) entries.push({ id: part, kind: 'part', part });
for (const far of [false, true])
  for (const pose of PERSON_POSES)
    for (let shirt = 0; shirt < 6; shirt++) {
      entries.push({
        id: `person-${pose.toLowerCase()}-look-${shirt}-${far ? 'far' : 'near'}`,
        kind: 'person',
        far,
        pose,
        shirt,
      });
    }
// Independent morphology sweep, not a misleading claim to enumerate the full Cartesian product.
for (let build = 0; build < BUILDS.length; build++)
  for (const legs of LEGS)
    for (const height of HEIGHTS) {
      entries.push({
        id: `physique-${BUILDS[build]!.name}-legs-${Math.round(legs * 100)}-height-${Math.round(height * 100)}`,
        kind: 'person',
        pose: 'standing',
        build,
        legs,
        height,
      });
    }
for (const pose of PERSON_POSES)
  for (const reaction of [0, 0.5, 1]) {
    entries.push({
      id: `reaction-${pose.toLowerCase()}-${reaction * 100}`,
      kind: 'person',
      pose,
      reaction,
    });
  }
for (const mood of ['cheer', 'wave', 'idle'] as const)
  for (const reaction of [0, 0.3])
    entries.push({ id: `podium-${mood}-${reaction * 10}`, kind: 'podium', mood, reaction });
for (const reaction of [-1, 0, 1])
  entries.push({
    id: `moto-${reaction < 0 ? 'left' : reaction > 0 ? 'right' : 'forward'}`,
    kind: 'moto',
    reaction,
  });
entries.push({ id: 'roadside-cyclist-generic', kind: 'broken' });
for (const far of [false, true])
  entries.push({ id: `tractor-driver-${far ? 'far' : 'near'}`, kind: 'tractor', far });
entries.push(
  { id: 'parked-town-bike', kind: 'parked', part: 'town' },
  { id: 'parked-wall-bike', kind: 'parked', part: 'wall' },
);
for (const pose of ['standing', 'cheering', 'cheeringBoth', 'leaning'] as const)
  entries.push({
    id: `reaction-${pose.toLowerCase()}-bounce`,
    kind: 'person',
    pose,
    reaction: 1,
    bounce: true,
  });
for (const reaction of [0, 0.3])
  entries.push({
    id: `podium-wave-left-${reaction * 10}`,
    kind: 'podium',
    mood: 'wave',
    reaction,
    waving: -1,
  });
for (const far of [false, true]) {
  for (const official of ['judge', 'marshal', 'referee'] as const) {
    for (const reaction of official === 'marshal' ? [0, 0.5, 1] : [0])
      entries.push({
        id: `official-${official}-${far ? 'far' : 'near'}-${reaction * 100}`,
        kind: 'official',
        official,
        far,
        reaction,
      });
  }
}
// Principal scenery families use the same builders and scales as roadside placement.
export const SHEET_SCENERY = [
  'tractorWagon',
  'haulingTruck',
  'ruralHouse',
  'farmhouse',
  'barn:red',
  'shed',
  'produceStand',
  'brickStorefront',
  'roundedCornerBlock',
  'schoolBuilding',
  'crowdBarrier',
  'lampPost',
  'startGantry',
  'mailboxCluster',
  'standpipe',
  'yardTree',
  'laundryLine',
  'windmill',
  'fenceWire',
  'fenceRail',
  'pipeGate',
  'guardrail',
  'hayBarn',
  'fruitStand',
  'trussBridge:1',
  'concreteBridge',
  'rockOutcrop:0',
] as const;
for (const part of SHEET_SCENERY)
  for (const far of [false, true])
    entries.push({
      id: `scenery-${part
        .replace(/([a-z])([A-Z])/g, '$1-$2')
        .replaceAll(':', '-')
        .toLowerCase()}-${far ? 'far' : 'near'}`,
      kind: 'scenery',
      part,
      far,
    });
for (const part of ['sedan', 'pickup', 'van', 'truck'])
  entries.push({ id: `vehicle-${part}`, kind: 'vehicle', part });
entries.push({ id: 'podium-platform', kind: 'platform' }, { id: 'traffic-cone', kind: 'cone' });
for (const far of [false, true])
  entries.push({
    id: `leaning-with-barrier-${far ? 'far' : 'near'}`,
    kind: 'person',
    pose: 'leaning',
    barrier: true,
    far,
  });

entries.push({ id: 'variety', kind: 'variety' }, { id: 'faces', kind: 'faces' });

export const MODEL_ENTRIES: readonly ModelEntry[] = entries;

/** Orthographic fit of all eight corners; top uses -z as up, avoiding a singular lookAt. */
export function frameModel(box: Box3, direction: Direction, aspect: number) {
  if (
    box.isEmpty() ||
    !Number.isFinite(aspect) ||
    aspect <= 0 ||
    ![...box.min, ...box.max].every(Number.isFinite)
  )
    throw new Error('Invalid model bounds or aspect');
  const target = box.getCenter(new Vector3());
  const back = new Vector3(...direction).normalize();
  if (back.lengthSq() === 0) throw new Error('Empty camera direction');
  const up = Math.abs(back.y) > 0.99 ? new Vector3(0, 0, -1) : new Vector3(0, 1, 0);
  const right = up.clone().cross(back).normalize();
  const vertical = back.clone().cross(right).normalize();
  let halfHeight = 0.1;
  for (const x of [box.min.x, box.max.x])
    for (const y of [box.min.y, box.max.y])
      for (const z of [box.min.z, box.max.z]) {
        const p = new Vector3(x, y, z).sub(target);
        halfHeight = Math.max(
          halfHeight,
          Math.abs(p.dot(right)) / aspect,
          Math.abs(p.dot(vertical)),
        );
      }
  const distance = Math.max(2, box.getSize(new Vector3()).length() * 2);
  return {
    target,
    position: target.clone().addScaledVector(back, distance),
    up,
    halfHeight: halfHeight * 1.18,
    far: distance * 3,
  };
}

/** Isolated parts are already fitted tightly in all seven views; extra crops apply to assemblies. */
export function viewsFor(entry: ModelEntry): string[] {
  const detail: Record<string, string[]> = {
    bike: ['drivetrain', 'cockpit', 'fork-head-tube', 'saddle-hips-low'],
    frame: ['cockpit', 'fork-head-tube', 'saddle-hips-low'],
    'head-tube': ['fork-head-tube'],
    'fork-crown': ['fork-head-tube'],
    'bars-levers': ['cockpit'],
    'saddle-post': ['saddle-hips-low'],
  };
  if (entry.kind === 'faces') return ['front', 'front-three-quarter', 'right'];
  return [
    ...(entry.kind === 'racer' || entry.kind === 'pack' ? ['race-camera'] : []),
    ...MODEL_CAMERAS.map((c) => c.id),
    ...(entry.kind === 'racer'
      ? [...detail.bike!, 'hip-profile', 'hands-left', 'hands-right']
      : entry.kind === 'part'
        ? (detail[entry.part ?? ''] ?? [])
        : []),
  ];
}

/** Distances ahead of the chased player, in road meters (not camera-to-model distance). */
export const RACE_SHEET_DISTANCES = [5, 15, 30] as const;
export function raceSheetCamera(aspect: number): PerspectiveCamera {
  const rig = LANDSCAPE_RIG;
  const camera = new PerspectiveCamera(rig.fov, aspect, 0.1, 200);
  camera.position.set(0, rig.height, rig.back);
  camera.lookAt(0, 1, -rig.lookAhead);
  camera.updateMatrixWorld(true);
  return camera;
}
