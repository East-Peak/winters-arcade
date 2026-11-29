import { NO_SHELTER } from '../sim';
import type { EffortState } from '../game/readout';
import { parseResolution, type RiderModel } from '../render/look';
import { KITS } from '../render/palette';
import { LANDSCAPE_RIG } from '../render/camera';
import type { RiderView } from '../render/view';

export type FrameHeight = 'default' | '540' | '720' | 'full';
export type PoseId =
  | 'seated'
  | 'working'
  | 'rivet'
  | 'windup'
  | 'lean-left'
  | 'lean-right'
  | 'drops'
  | 'corner-left'
  | 'corner-right';

export interface PoseDef {
  id: PoseId;
  label: string;
  effort: EffortState;
  windUp: boolean;
  lean: number;
  grip?: 'drops';
  /** The crank angle the pose is shown at, when the pose is about a pedal position. */
  crank?: number;
}

/** The poses the race can put a rider in (body language by effort, the attack wind-up, and the corner lean). */
export const POSES: readonly PoseDef[] = [
  { id: 'seated', label: 'Seated', effort: 'cruising', windUp: false, lean: 0 },
  { id: 'working', label: 'Working', effort: 'working', windUp: false, lean: 0 },
  { id: 'rivet', label: 'On the rivet', effort: 'rivet', windUp: false, lean: 0 },
  { id: 'windup', label: 'Out of the saddle', effort: 'rivet', windUp: true, lean: 0 },
  { id: 'lean-left', label: 'Lean left', effort: 'cruising', windUp: false, lean: -0.3 },
  { id: 'lean-right', label: 'Lean right', effort: 'cruising', windUp: false, lean: 0.3 },
  { id: 'drops', label: 'In the drops', effort: 'rivet', windUp: false, lean: 0, grip: 'drops' },
  {
    id: 'corner-left',
    label: 'Cornering left',
    effort: 'working',
    windUp: false,
    lean: -0.3,
    grip: 'drops',
    crank: 0,
  },
  {
    id: 'corner-right',
    label: 'Cornering right',
    effort: 'working',
    windUp: false,
    lean: 0.3,
    grip: 'drops',
    crank: Math.PI,
  },
];

/** What the lab can show: the three rider models, and the referee's moto. */
export type LabModel = RiderModel | 'moto';

export interface LabState {
  model: LabModel;
  /** The round riders' caricature: 0 life proportions, 1 the arcade toy. */
  style: number;
  /** Vertical field of view of the lab camera, degrees. */
  fov: number;
  height: FrameHeight;
  kit: number;
  pose: PoseId;
  /** Crank angle, radians, 0 with the right pedal straight up. */
  crank: number;
  playing: boolean;
  /** Pedal revolutions per second while playing. */
  cadence: number;
  /** Slow turntable. */
  spin: boolean;
  /** Light the draft wake (how it looks when the player sits in it). */
  wake: boolean;
  yaw: number;
  pitch: number;
  distance: number;
  /** What the orbit camera looks at (lean space, metres): move it for a close-up. */
  target: [number, number, number];
  /** Hide the rider and show the bike alone. */
  bare: boolean;
  /** An orthographic camera showing this many meters of height (0 for the perspective camera). */
  ortho: number;
}

export function labDefaults(): LabState {
  return {
    model: 'round',
    style: 0,
    fov: 38,
    height: 'default',
    kit: 1,
    pose: 'seated',
    crank: 0,
    playing: false,
    cadence: 1.4,
    spin: false,
    wake: false,
    yaw: (150 * Math.PI) / 180,
    pitch: (12 * Math.PI) / 180,
    distance: 4.2,
    target: [0, 1, -0.05],
    bare: false,
    ortho: 0,
  };
}

const DEG = Math.PI / 180;
const HEIGHTS: readonly FrameHeight[] = ['default', '540', '720', 'full'];

/** The lab's starting state from its address: `?riderlab&riders=round&res=540&kit=2&pose=windup&crank=90&yaw=0&pitch=15&dist=3&play&spin`. */
export function parseLab(params: URLSearchParams): LabState {
  const s = labDefaults();
  const asked = params.get('riders');
  if (asked === 'default' || asked === 'fine' || asked === 'round' || asked === 'moto')
    s.model = asked;
  const style = Number(params.get('style'));
  if (params.has('style') && Number.isFinite(style) && params.get('style') !== '') {
    s.style = Math.min(1, Math.max(0, style));
  }
  const res = parseResolution(params, true);
  if (params.get('res') === 'full') s.height = 'full';
  else if (res === 540) s.height = '540';
  else if (res === 720) s.height = '720';
  else if (res === 360) s.height = 'default';
  const kit = Number(params.get('kit'));
  if (params.has('kit') && Number.isInteger(kit) && kit >= 0 && kit < KITS.length) s.kit = kit;
  const pose = params.get('pose');
  if (POSES.some((p) => p.id === pose)) s.pose = pose as PoseId;
  const num = (name: string): number | null => {
    const raw = params.get(name);
    if (raw === null || raw.trim() === '') return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  };
  const crank = num('crank');
  if (crank !== null) s.crank = stepCrank(0, crank);
  const yaw = num('yaw');
  if (yaw !== null) s.yaw = yaw * DEG;
  const pitch = num('pitch');
  if (pitch !== null) s.pitch = pitch * DEG;
  const dist = num('dist');
  if (dist !== null) s.distance = dist;
  for (const [i, name] of (['tx', 'ty', 'tz'] as const).entries()) {
    const v = num(name);
    if (v !== null) s.target[i] = v;
  }
  s.bare = params.has('bare');
  const ortho = num('ortho');
  if (ortho !== null && ortho > 0) s.ortho = ortho;
  if (params.get('cam') === 'race') Object.assign(s, raceView(), { height: '540' as FrameHeight });
  Object.assign(s, clampOrbit(s));
  s.playing = params.has('play');
  s.spin = params.has('spin');
  s.wake = params.has('wake');
  return s;
}

const TAU = Math.PI * 2;
const wrap = (a: number): number => ((a % TAU) + TAU) % TAU;

/** Step the crank by `degrees` (either way), wrapped into 0..2pi. */
export function stepCrank(angle: number, degrees: number): number {
  return wrap(angle + degrees * DEG);
}

/** The crank after `dt` seconds at `cadence` revolutions per second. */
export function advanceCrank(angle: number, cadence: number, dt: number): number {
  return wrap(angle + cadence * TAU * dt);
}

export const nextKit = (kit: number): number => (kit + 1) % KITS.length;

export const nextHeight = (h: FrameHeight): FrameHeight =>
  HEIGHTS[(HEIGHTS.indexOf(h) + 1) % HEIGHTS.length] ?? 'default';

/** The internal frame height in pixels for a choice, given the canvas's own height. */
export function frameHeightPx(h: FrameHeight, canvasHeight: number): number {
  if (h === 'full') return canvasHeight;
  const px = h === 'default' ? 360 : Number(h);
  return Math.min(px, canvasHeight);
}

/** What the race scene would hand a rider for this pose, crank and wake. */
export function riderView(s: LabState): RiderView {
  const pose = POSES.find((p) => p.id === s.pose) ?? POSES[0]!;
  return {
    s: 0,
    d: 0,
    lean: pose.lean,
    pedal: s.crank,
    effort: pose.effort,
    windUp: pose.windUp,
    ...(pose.grip ? { grip: pose.grip } : {}),
    wakeHeat: s.wake ? 1 : 0,
    shelter: NO_SHELTER,
  };
}

export interface Orbit {
  yaw: number;
  pitch: number;
  distance: number;
}

const MIN_PITCH = -0.35;
const MAX_PITCH = Math.PI / 2 - 0.02;

export function clampOrbit(o: Orbit): Orbit {
  return {
    yaw: o.yaw,
    pitch: Math.min(MAX_PITCH, Math.max(MIN_PITCH, o.pitch)),
    distance: Math.min(40, Math.max(0.3, o.distance)),
  };
}

/** Where the orbit camera sits: yaw 0 is behind the rider (+z), pi in front; pitch lifts it. */
export function orbitPosition(
  o: Orbit,
  target: readonly [number, number, number],
): [number, number, number] {
  const horizontal = Math.cos(o.pitch) * o.distance;
  return [
    target[0] + Math.sin(o.yaw) * horizontal,
    target[1] + Math.sin(o.pitch) * o.distance,
    target[2] + Math.cos(o.yaw) * horizontal,
  ];
}

/** The style presets the lab offers. */
export const STYLE_PRESETS: readonly { label: string; style: number }[] = [
  { label: 'Life', style: 0 },
  { label: 'Arcade', style: 0.5 },
  { label: 'Toy', style: 1 },
];

/**
 * The game's chase camera as an orbit: the same height, distance behind and look-ahead as the
 * landscape rig, the same field of view, with the rider at the origin, so a style is judged from
 * where the game is played.
 */
export function raceView(): Orbit & { target: [number, number, number]; fov: number } {
  const rig = LANDSCAPE_RIG;
  const target: [number, number, number] = [0, 1, -rig.lookAhead];
  const dy = rig.height - target[1];
  const dz = rig.back - target[2];
  return {
    yaw: 0,
    pitch: Math.atan2(dy, dz),
    distance: Math.hypot(dy, dz),
    target,
    fov: rig.fov,
  };
}
