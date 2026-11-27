import {
  AdditiveBlending,
  BoxGeometry,
  BufferGeometry,
  CircleGeometry,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  type Material,
} from 'three';
import { NO_SHELTER, type Shelter } from '../sim';
import { KITS, PALETTE } from './palette';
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

function blobShadow(radiusX: number, radiusZ: number): Mesh {
  const mesh = new Mesh(
    new CircleGeometry(1, 10),
    new MeshBasicMaterial({
      color: PALETTE.shadow,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    }),
  );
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
  wake: Mesh;
  wakeMaterial: MeshBasicMaterial;
  /** The shelter the wake is laid along now (so it is only redrawn when it moves). */
  wakeShape: { shear: number; length: number };
}

/** Model space: forward is −Z, up is +Y, origin on the road under the bottom bracket. */
export function createRider(kitIndex: number, isPlayer: boolean): RiderActor {
  const kit = KITS[kitIndex % KITS.length] ?? {
    jersey: 0xffffff,
    shorts: 0x222222,
    helmet: 0xffffff,
  };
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

  root.add(blobShadow(0.55, 1.1));
  const wake = wakeStrip();
  wake.visible = !isPlayer;
  root.add(wake);
  return {
    root,
    torso,
    lean,
    legs,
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

/**
 * A boost waiting on the road: an espresso cup the size of a helmet, floating at chest
 * height over a gold ring on the tarmac. Ride through it.
 */
export function createPickup(): Group {
  const root = new Group();
  const cup = new Group();
  const body = new Mesh(new CylinderGeometry(0.42, 0.3, 0.6, 8), lambert(PALETTE.tentWhite));
  const coffee = new Mesh(new CylinderGeometry(0.36, 0.36, 0.06, 8), lambert(PALETTE.trunk));
  coffee.position.y = 0.3;
  const handle = part(0.12, 0.3, 0.26, lambert(PALETTE.tentWhite), 0.5, 0, 0);
  const saucer = new Mesh(new CylinderGeometry(0.62, 0.62, 0.06, 8), lambert(PALETTE.yellowLine));
  saucer.position.y = -0.36;
  cup.add(body, coffee, handle, saucer);
  cup.position.y = 1.15;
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
  return root;
}
