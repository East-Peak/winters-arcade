import type { RiderAppearance } from './riderAppearance';
import {
  AdditiveBlending,
  BoxGeometry,
  BufferGeometry,
  type Camera,
  CircleGeometry,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  SphereGeometry,
  TorusGeometry,
  type Material,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { NO_SHELTER, type Shelter } from '../sim';
import type { CupLook } from './cupGhost';
import type { Kit } from './kits';
import type { RiderModel } from './look';
import type { Posture } from './view';
import { KITS, PALETTE } from './palette';
import {
  buildRoundBody,
  ROUND_SCALE,
  type RoundJoints,
  type RoundRig,
  type RacerStyle,
} from './riderRound';
import { wakeGlow, wakeVertices } from './wakePlan';

/** Riders are drawn a little larger than life so silhouettes survive the high camera. */
export const ACTOR_SCALE = 1.3;

const lambert = (color: number): MeshLambertMaterial =>
  new MeshLambertMaterial({ color, flatShading: true });

function part(
  w: number,
  h: number,
  d: number,
  material: Material,
  x: number,
  y: number,
  z: number,
): Mesh {
  const mesh = new Mesh(new BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  return mesh;
}

function wheel(radius: number, width: number, z: number): Mesh {
  const mesh = new Mesh(new CylinderGeometry(radius, radius, width, 10), lambert(PALETTE.tire));
  mesh.rotation.z = Math.PI / 2;
  mesh.position.set(0, radius, z);
  return mesh;
}

/** The soft dark of a blob shadow: one material per shadow (the far riders' shadows share one, `riderFar.ts`). */
export const shadowMaterial = (): MeshBasicMaterial =>
  new MeshBasicMaterial({
    color: PALETTE.shadow,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
  });

export function blobShadow(radiusX: number, radiusZ: number): Mesh {
  const mesh = new Mesh(new CircleGeometry(1, 10), shadowMaterial());
  mesh.rotation.x = -Math.PI / 2;
  mesh.scale.set(radiusX, radiusZ, 1);
  mesh.position.y = 0.05;
  return mesh;
}

/**
 * The draft wake: a trail of chevrons on the road behind a rider, pointing up the road
 * at the wheel to follow, big and bright close in and fading out by 8 m: the shape of the
 * rule. In the wind it leans downwind and stretches or shortens, as the rule does (see
 * `wakePlan`, which both are drawn from). This is the thing the player steers for, so it is
 * drawn, not implied.
 */
function wakeStrip(): Mesh {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(wakeVertices(NO_SHELTER), 3));
  geometry.setAttribute('color', new Float32BufferAttribute(wakeGlow(), 3));
  const material = new MeshBasicMaterial({
    color: PALETTE.wake,
    vertexColors: true,
    transparent: true,
    opacity: 0.5,
    blending: AdditiveBlending,
    side: DoubleSide,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
  const mesh = new Mesh(geometry, material);
  mesh.position.y = 0.07;
  return mesh;
}

/** Lay a rider's wake along the shelter it casts now. Only touches the geometry when the shelter moved. */
export function shapeWake(actor: RiderActor, shelter: Shelter): void {
  const shape = actor.wakeShape;
  if (shape.shear === shelter.shear && shape.length === shelter.length) return;
  shape.shear = shelter.shear;
  shape.length = shelter.length;
  const position = actor.wake.geometry.getAttribute('position');
  position.array.set(wakeVertices(shelter));
  position.needsUpdate = true;
  // The cached bounding sphere belongs to the old shape: frustum culling must see the new one.
  actor.wake.geometry.computeBoundingSphere();
}

export interface RiderActor {
  root: Group;
  /** Head and shoulders: lifts and nods with effort. */
  torso: Group;
  /** Rolls with the bike into corners. */
  lean: Group;
  legs: readonly [Mesh, Mesh];
  /** The blob shadow on the road under the rider. */
  shadow: Mesh;
  wake: Mesh;
  wakeMaterial: MeshBasicMaterial;
  /** The shelter the wake is laid along now (so it is only redrawn when it moves). */
  wakeShape: { shear: number; length: number };
  /**
   * Models that pose their own legs (the round one): called each frame with the crank angle, in
   * place of swinging the hip pivots. The joints are exposed for the tests and the rider lab.
   */
  pedal?: (angle: number, posture?: Posture) => void;
  /** Called each frame with the camera, by models that hide parts that look wrong edge-on. */
  faceCamera?: (camera: Camera) => void;
  joints?: RoundJoints;
  /** How hard the rider shows now (0 to 1) and the clock it was set at, for easing the lean (riderPose). */
  exertion?: { value: number; time: number };
  /** Smoothed push/climb and continuous extra crank phase; never fed back to the race. */
  digging?: { push: number; climb: number; crank: number; pedal: number };
  /** The round model's dimensions at its style (the lab and the tests read them). */
  rig?: RoundRig;
  /** The round model's kit as it is worn (bolder with the style): the far model is dressed from it. */
  dressed?: Kit;
}

/** The kit a rider wears: the one given, or the palette's kit of a place in the six. */
const kitOf = (wears: number | Kit): Kit =>
  typeof wears === 'number'
    ? (KITS[wears % KITS.length] ?? { jersey: 0xffffff, shorts: 0x222222, helmet: 0xffffff })
    : wears;

/**
 * Model space: forward is −Z, up is +Y, origin on the road under the bottom bracket. `wears` is a
 * kit, or a place in the six for that place's kit.
 */
export function createRider(
  wears: number | Kit,
  isPlayer: boolean,
  model: RiderModel = 'default',
  style: RacerStyle = 0,
  appearance?: RiderAppearance,
): RiderActor {
  if (model === 'fine') return createFineRider(wears, isPlayer);
  if (model === 'round') return createRoundRider(wears, isPlayer, style, appearance);
  const kit = kitOf(wears);
  const root = new Group();
  const lean = new Group();
  lean.scale.setScalar(ACTOR_SCALE);
  root.add(lean);

  const frame = lambert(PALETTE.bike);
  lean.add(wheel(0.35, 0.07, 0.52), wheel(0.35, 0.07, -0.52));
  lean.add(part(0.07, 0.07, 1.0, frame, 0, 0.62, 0));
  lean.add(part(0.07, 0.5, 0.07, frame, 0, 0.8, 0.2));
  lean.add(part(0.46, 0.06, 0.06, frame, 0, 1.0, -0.46));
  lean.add(part(0.07, 0.42, 0.07, frame, 0, 0.82, -0.46));

  const shorts = lambert(kit.shorts);
  const legs: [Mesh, Mesh] = [
    part(0.15, 0.56, 0.17, shorts, -0.13, -0.26, 0),
    part(0.15, 0.56, 0.17, shorts, 0.13, -0.26, 0),
  ];
  for (const leg of legs) {
    // Each leg hangs from a hip pivot so pedaling is one rotation.
    const hip = new Group();
    hip.position.set(0, 1.02, 0.22);
    hip.add(leg);
    lean.add(hip);
  }

  const torso = new Group();
  torso.position.set(0, 1.04, 0.24);
  torso.rotation.x = -0.95;
  torso.add(part(0.44, 0.7, 0.3, lambert(kit.jersey), 0, 0.35, 0));
  torso.add(part(0.3, 0.3, 0.3, lambert(PALETTE.skin), 0, 0.86, 0.02));
  torso.add(part(0.36, 0.2, 0.42, lambert(kit.helmet), 0, 1.04, 0.0));
  torso.add(part(0.5, 0.12, 0.12, lambert(PALETTE.skin), 0, 0.5, -0.24));
  lean.add(torso);

  if (isPlayer) {
    // A bobbing marker: you can always find yourself in the bunch.
    const marker = new Mesh(
      new ConeGeometry(0.22, 0.42, 4),
      new MeshBasicMaterial({ color: PALETTE.yellowLine }),
    );
    marker.rotation.x = Math.PI;
    marker.position.set(0, 2.5, 0);
    marker.name = 'marker';
    lean.add(marker);
  }

  const shadow = blobShadow(0.55, 1.1);
  root.add(shadow);
  const wake = wakeStrip();
  wake.visible = !isPlayer;
  root.add(wake);
  return {
    root,
    torso,
    lean,
    legs,
    shadow,
    wake,
    wakeMaterial: wake.material as MeshBasicMaterial,
    wakeShape: { shear: 0, length: 1 },
  };
}

/** The smooth-shaded rider and bike (see riderRound.ts), dressed with the same marker, shadow and wake. */
function createRoundRider(
  wears: number | Kit,
  isPlayer: boolean,
  style: RacerStyle,
  appearance?: RiderAppearance,
): RiderActor {
  const kit = kitOf(wears);
  const body = buildRoundBody(kit, style, appearance);
  const root = new Group();
  body.lean.scale.setScalar(ACTOR_SCALE * ROUND_SCALE * body.rig.grow);
  root.add(body.lean);
  if (isPlayer) {
    const marker = new Mesh(
      new ConeGeometry(0.22, 0.42, 4),
      new MeshBasicMaterial({ color: PALETTE.yellowLine }),
    );
    marker.rotation.x = Math.PI;
    marker.position.set(0, 2.5, 0);
    // The marker is not part of the figure: it does not grow with the style.
    marker.scale.setScalar(1 / body.rig.grow);
    marker.name = 'marker';
    body.lean.add(marker);
  }
  const shadow = blobShadow(0.55 * body.rig.grow, 1.1 * body.rig.grow);
  root.add(shadow);
  const wake = wakeStrip();
  wake.visible = !isPlayer;
  root.add(wake);
  return {
    root,
    torso: body.torso,
    lean: body.lean,
    legs: body.legs,
    shadow,
    wake,
    wakeMaterial: wake.material as MeshBasicMaterial,
    wakeShape: { shear: 0, length: 1 },
    pedal: body.pedal,
    rig: body.rig,
    dressed: body.kit,
    faceCamera: body.faceCamera,
    joints: body.joints,
  };
}

/** A box between two points in `lean` space (for tubes and limbs that are not axis-aligned). */
function strut(
  from: readonly [number, number, number],
  to: readonly [number, number, number],
  thickness: number,
  material: Material,
): Mesh {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const dz = to[2] - from[2];
  const mesh = new Mesh(new BoxGeometry(thickness, thickness, Math.hypot(dx, dy, dz)), material);
  mesh.position.set((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2);
  mesh.rotation.order = 'YXZ';
  mesh.rotation.y = Math.atan2(dx, dz);
  mesh.rotation.x = -Math.atan2(dy, Math.hypot(dx, dz));
  return mesh;
}

/** A wheel with a round tire, a rim ring, crossed spokes and a hub. */
function fineWheel(z: number, rim: Material): Group {
  const group = new Group();
  const tire = new Mesh(new TorusGeometry(0.32, 0.04, 3, 12), lambert(PALETTE.tire));
  tire.rotation.y = Math.PI / 2;
  group.add(tire);
  const spokeA = part(0.025, 0.58, 0.025, rim, 0, 0, 0);
  const spokeB = part(0.025, 0.025, 0.58, rim, 0, 0, 0);
  const hub = new Mesh(new CylinderGeometry(0.05, 0.05, 0.1, 5), rim);
  hub.rotation.z = Math.PI / 2;
  group.add(spokeA, spokeB, hub);
  group.position.set(0, 0.35, z);
  return group;
}

/**
 * The detailed rider and bike: the same silhouette, hip pivots, torso pivot and kit colors as
 * the default, built from more (still flat-shaded) pieces: a rounded helmet with a visor,
 * jointed arms to the hands on drop bars, thigh, shin and shoe, a real frame, round wheels.
 */
function createFineRider(wears: number | Kit, isPlayer: boolean): RiderActor {
  const kit = kitOf(wears);
  const root = new Group();
  const lean = new Group();
  lean.scale.setScalar(ACTOR_SCALE);
  root.add(lean);

  const frame = lambert(PALETTE.bike);
  const rim = lambert(PALETTE.post);
  lean.add(fineWheel(0.52, rim), fineWheel(-0.52, rim));
  // Frame: top tube, down tube, seat tube, seat stays, chain stays, fork.
  const headTop: [number, number, number] = [0, 0.98, -0.42];
  const seatTop: [number, number, number] = [0, 1.0, 0.2];
  const bracket: [number, number, number] = [0, 0.4, 0.02];
  lean.add(
    strut(seatTop, headTop, 0.06, frame),
    strut(bracket, [0, 0.88, -0.44], 0.07, frame),
    strut(bracket, seatTop, 0.06, frame),
    strut(seatTop, [0, 0.36, 0.52], 0.04, frame),
    strut(bracket, [0, 0.36, 0.52], 0.045, frame),
    strut([0, 0.92, -0.44], [0, 0.36, -0.52], 0.05, frame),
  );
  lean.add(part(0.14, 0.05, 0.26, frame, 0, 1.05, 0.2));
  // Drop bars: a stem, the tops, and a drop curling forward and down on each side.
  lean.add(strut([0, 0.98, -0.42], [0, 1.02, -0.5], 0.05, frame));
  lean.add(part(0.4, 0.04, 0.04, frame, 0, 1.02, -0.5));
  for (const x of [-0.2, 0.2]) {
    lean.add(strut([x, 1.02, -0.5], [x, 0.93, -0.58], 0.04, frame));
  }

  const shorts = lambert(kit.shorts);
  const skin = lambert(PALETTE.skin);
  const shoe = lambert(PALETTE.tire);
  const legs: [Mesh, Mesh] = [
    part(0.15, 0.28, 0.17, shorts, -0.13, -0.14, 0),
    part(0.15, 0.28, 0.17, shorts, 0.13, -0.14, 0),
  ];
  for (const leg of legs) {
    const hip = new Group();
    hip.position.set(0, 1.02, 0.22);
    hip.add(leg);
    const x = leg.position.x;
    hip.add(part(0.1, 0.27, 0.11, skin, x, -0.41, 0));
    hip.add(part(0.11, 0.07, 0.24, shoe, x, -0.54, -0.05));
    lean.add(hip);
  }

  const torso = new Group();
  torso.position.set(0, 1.04, 0.24);
  torso.rotation.x = -0.95;
  const jersey = lambert(kit.jersey);
  const trim = lambert(kit.helmet);
  torso.add(part(0.4, 0.4, 0.28, jersey, 0, 0.2, 0));
  torso.add(part(0.46, 0.3, 0.3, jersey, 0, 0.55, 0));
  torso.add(part(0.47, 0.05, 0.31, trim, 0, 0.36, 0));
  torso.add(part(0.1, 0.1, 0.1, skin, 0, 0.74, 0));
  const head = new Mesh(new SphereGeometry(0.15, 6, 4), skin);
  head.position.set(0, 0.88, 0.02);
  torso.add(head);
  const helmet = new Mesh(
    new SphereGeometry(0.2, 8, 3, 0, Math.PI * 2, 0, Math.PI / 2),
    lambert(kit.helmet),
  );
  helmet.position.set(0, 0.92, 0.02);
  helmet.scale.set(1, 0.95, 1.3);
  torso.add(helmet);
  torso.add(part(0.24, 0.04, 0.06, lambert(PALETTE.bike), 0, 0.96, -0.2));
  for (const x of [-0.22, 0.22]) {
    // Sleeve, bare forearm, glove on the bar: shoulder to hands.
    torso.add(part(0.11, 0.11, 0.2, jersey, x, 0.6, -0.1));
    torso.add(part(0.09, 0.09, 0.22, skin, x, 0.56, -0.3));
    torso.add(part(0.1, 0.1, 0.08, shoe, x, 0.54, -0.44));
  }
  lean.add(torso);

  if (isPlayer) {
    const marker = new Mesh(
      new ConeGeometry(0.22, 0.42, 4),
      new MeshBasicMaterial({ color: PALETTE.yellowLine }),
    );
    marker.rotation.x = Math.PI;
    marker.position.set(0, 2.5, 0);
    marker.name = 'marker';
    lean.add(marker);
  }

  const shadow = blobShadow(0.55, 1.1);
  root.add(shadow);
  const wake = wakeStrip();
  wake.visible = !isPlayer;
  root.add(wake);
  return {
    root,
    torso,
    lean,
    legs,
    shadow,
    wake,
    wakeMaterial: wake.material as MeshBasicMaterial,
    wakeShape: { shear: 0, length: 1 },
  };
}

export interface MotoActor {
  root: Group;
  lean: Group;
  /** The ref's head and shoulders: turns to glare. */
  ref: Group;
  beacon: MeshBasicMaterial;
}

/** The referee's moto. Striped shirt so "that's the ref" needs no caption. */
export function createMoto(): MotoActor {
  const root = new Group();
  const lean = new Group();
  lean.scale.setScalar(ACTOR_SCALE);
  root.add(lean);

  lean.add(wheel(0.38, 0.16, 0.75), wheel(0.38, 0.16, -0.75));
  lean.add(part(0.5, 0.5, 1.5, lambert(PALETTE.motoBody), 0, 0.72, 0));
  lean.add(part(0.56, 0.3, 0.5, lambert(PALETTE.motoTrim), 0, 0.95, -0.55));
  lean.add(part(0.7, 0.06, 0.06, lambert(PALETTE.motoTrim), 0, 1.2, -0.6));
  lean.add(part(0.62, 0.4, 0.5, lambert(PALETTE.motoBody), 0, 0.8, 0.85));

  const ref = new Group();
  ref.position.set(0, 1.0, 0.25);
  const stripes = [PALETTE.motoTrim, PALETTE.tentWhite, PALETTE.motoTrim, PALETTE.tentWhite];
  stripes.forEach((color, i) =>
    ref.add(part(0.5, 0.17, 0.32, lambert(color), 0, 0.09 + i * 0.17, 0)),
  );
  ref.add(part(0.32, 0.3, 0.32, lambert(PALETTE.skin), 0, 0.85, 0));
  ref.add(part(0.4, 0.22, 0.42, lambert(PALETTE.tentWhite), 0, 1.04, 0));
  lean.add(ref);

  const beacon = new MeshBasicMaterial({ color: PALETTE.beacon });
  lean.add(part(0.2, 0.2, 0.2, beacon, 0, 1.15, 0.95));
  root.add(blobShadow(0.7, 1.5));
  return { root, lean, ref, beacon };
}

/** A matchbook on the road and the parts of it that change with how it is shown (`cupLook`). */
export interface PickupActor {
  readonly root: Group;
  /** The matchbook itself, which bobs. */
  readonly cup: Group;
  /** Its body: all that is drawn, as an outline, while the cup is away. */
  readonly body: Mesh<BufferGeometry, MeshLambertMaterial>;
  /** The striker and the five matches. */
  readonly rest: readonly Mesh<BufferGeometry, MeshLambertMaterial>[];
  readonly ring: Mesh<CircleGeometry, MeshBasicMaterial>;
}

const CUP_HEIGHT = 1.15;
const CUP_BOB = 0.12;

/**
 * A match waiting on the road: an oversized open matchbook, floating at chest
 * height over a gold ring on the tarmac. Ride through it. Its materials are its own and can fade,
 * so it can be shown as a ghost or coming back with the same few meshes.
 */
export function createPickup(): PickupActor {
  const root = new Group();
  const cup = new Group();
  const fades = (color: number): MeshLambertMaterial => {
    const material = lambert(color);
    material.transparent = true;
    return material;
  };
  // One batched cover: tall back, folded front lip, and the bottom crease.
  const covers = [
    new BoxGeometry(1.8, 1.5, 0.16).translate(0, 0, -0.2),
    new BoxGeometry(1.8, 0.58, 0.16).rotateX(-0.12).translate(0, -0.46, 0.25),
    new BoxGeometry(1.8, 0.16, 0.6).translate(0, -0.71, 0),
  ];
  const body = new Mesh(mergeGeometries(covers), fades(0xff3d6e));
  for (const geometry of covers) geometry.dispose();
  const striker = new Mesh(new BoxGeometry(1.64, 0.2, 0.04), fades(PALETTE.trunk));
  striker.position.set(0, -0.48, 0.37);
  // Batch each material: four meshes plus the existing road ring, independent of head count.
  const shafts: BoxGeometry[] = [];
  const heads: BoxGeometry[] = [];
  for (const x of [-0.64, -0.32, 0, 0.32, 0.64]) {
    shafts.push(new BoxGeometry(0.09, 0.85, 0.12).rotateZ(-0.18).translate(x, 0.12, 0.02));
    heads.push(
      new BoxGeometry(0.19, 0.23, 0.2)
        .rotateZ(-0.18)
        .translate(x + Math.sin(0.18) * 0.425, 0.12 + Math.cos(0.18) * 0.425, 0.02),
    );
  }
  const shaft = new Mesh(mergeGeometries(shafts), fades(0xedc58b));
  const head = new Mesh(mergeGeometries(heads), fades(0xd8432e));
  shaft.name = 'match-shafts';
  head.name = 'match-heads';
  for (const geometry of [...shafts, ...heads]) geometry.dispose();
  const rest = [striker, shaft, head];
  cup.add(body, ...rest);
  cup.position.y = CUP_HEIGHT;
  cup.scale.setScalar(ACTOR_SCALE);
  const ring = new Mesh(
    new CircleGeometry(0.85, 12),
    new MeshBasicMaterial({
      color: PALETTE.yellowLine,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.06;
  root.add(cup, ring);
  return { root, cup, body, rest, ring };
}

/**
 * Shows a cup as `look` says, turned to `turn` radians and at `bob` (−1…1) of its bob. Away, only
 * the outline of its body is drawn; a ghost keeps every part, see-through.
 */
export function showPickup(actor: PickupActor, look: CupLook, turn: number, bob: number): void {
  actor.root.rotation.y = turn;
  actor.cup.position.y = CUP_HEIGHT + bob * CUP_BOB * look.motion;
  actor.body.material.opacity = look.opacity;
  actor.body.material.wireframe = look.outline;
  for (const part of actor.rest) {
    part.visible = !look.outline;
    part.material.opacity = look.opacity;
  }
  actor.ring.material.opacity = look.ring;
  actor.ring.scale.setScalar(look.ringScale);
}
