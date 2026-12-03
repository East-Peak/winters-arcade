import {
  CircleGeometry,
  Color,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshLambertMaterial,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
} from 'three';
import { createRider } from '../render/actors';
import { brokenBikeRider, type BrokenBikeHead } from '../render/brokenBike';
import { photoMaterial } from '../render/photoMaterial';
import { PropBuilder } from '../render/props/propKit';
import { DEFAULT_STYLE } from '../render/look';
import { PALETTE } from '../render/palette';
import { friendHead } from '../render/friendHead';
import { barrelLump, coolerLump, crateLump, tableLump, tentLump } from '../render/props/feedKit';
import type { Lump } from '../render/lump';
import {
  dogLump,
  laundryLump,
  WINDMILL_HUB,
  windmillTowerLump,
  windmillWheelLump,
} from '../render/props/momentKit';
import {
  haulingTruckLump,
  standpipeLump,
  TRACTOR_SEAT,
  tractorDiscLump,
  tractorDriver,
  tractorWagonLump,
} from '../render/props/farmKit';
import { treeLump } from '../render/props/treeKit';
import { RANGE_PROPS, rangeLab } from './rangeLab';
import { BUILDING_NEAR } from '../render/props/buildingKit';
import { PROP_LIBRARY } from '../render/props/index';
import { flatGeometry } from '../render/props/smoothProps';
import { addLine } from '../render/lineMesh';
import type { Line } from '../render/lines';
import { baleLump, mailboxClusterLump, utilityPoleLump } from '../render/props/roadKit';
import { chevronBoard, diamondSign, stopSign } from '../render/props/signs';
import { crowdBarrierLump, gantryLump, lampPostLump } from '../render/props/streetKit';
import {
  buildFigure,
  lookOf,
  PERSON_POSES,
  PERSON_SCALE,
  personFigure,
  POSES,
} from '../render/personBody';
import { poseRider } from '../render/riderPose';
import { material } from '../render/riderRound';
import { labDefaults, riderView } from './labState';

/**
 * Dev-only (?riderlab&people): a rider and each roadside person pose side by side in the same light,
 * for judging that a person reads as a rider who got off the bike. Params: yaw, pitch, dist (degrees,
 * degrees, meters), focus (0 rider, 1.. the poses; 'all' for the row), shirt (the person's look).
 */
export function startPeopleLab(): void {
  const q = new URLSearchParams(location.search);
  const num = (k: string, d: number): number => (q.has(k) ? Number(q.get(k)) : d);
  const stage = document.getElementById('stage');
  if (stage) stage.hidden = true;
  document.body.style.cssText = 'margin:0;background:#15141a;overflow:hidden;height:100vh';
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;image-rendering:pixelated';
  document.body.append(canvas);
  const renderer = new WebGLRenderer({ canvas, antialias: false });
  const scene = new Scene();
  scene.background = new Color(PALETTE.skyHorizon);
  scene.add(new HemisphereLight(0xfff4d6, 0xa67c3c, 1.5));
  const sun = new DirectionalLight(PALETTE.sun, 2.1);
  sun.position.set(0.45, 1, 0.35);
  scene.add(sun);
  const ground = new Mesh(
    new CircleGeometry(60, 24),
    new MeshLambertMaterial({ color: PALETTE.grassGold }),
  );
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  const feed = q.has('feed');
  if (feed) {
    // The feed zone's things beside a person and a rider, for scale: every object at the riders' scale.
    const colors = [0xe8e4d6, 0x2f8fd8, 0xe0a812];
    const objs = [
      [tableLump(0xc4271f, colors, true), 3.2],
      [coolerLump(0x2f6fb5, true), 6.2],
      [crateLump(0x9a7b4f, colors, true), 8.0],
      [barrelLump(true), 9.8],
      [tentLump(0x2f7fb5, [0, 0, 0, 0], true), 14.5],
    ] as const;
    const standing = new Mesh(personFigure('standing', 1).geometry, material(DEFAULT_STYLE));
    standing.scale.setScalar(PERSON_SCALE);
    standing.position.set(0, 0, 0);
    scene.add(standing);
    for (const [lump, x] of objs) {
      const m = new Mesh(lump.build(), material(DEFAULT_STYLE));
      m.scale.setScalar(PERSON_SCALE);
      m.position.set(x, 0, 0);
      m.rotation.y = Math.PI / 2;
      scene.add(m);
    }
  }
  const buildings = q.has('buildings');
  if (buildings) {
    // The near buildings (and the library's cheap model behind each) beside a person and a rider, at real size.
    const standing = new Mesh(personFigure('standing', 1).geometry, material(DEFAULT_STYLE));
    standing.scale.setScalar(PERSON_SCALE);
    scene.add(standing);
    const ids = [
      'ruralHouse',
      'farmhouse',
      'barn:red',
      'shed',
      'pumpHouse',
      'tankHouse',
      'produceStand',
      'brickStorefront',
      'roundedCornerBlock',
      'schoolBuilding',
    ];
    let x = 10;
    for (const id of ids) {
      const spec = PROP_LIBRARY.find((p) => p.id === id)!;
      const width = spec.size[0] + 4;
      for (const [isNear, z] of [
        [true, 0],
        [false, -22],
      ] as const) {
        const m = new Mesh(
          flatGeometry((b) =>
            isNear ? BUILDING_NEAR[id]!(b, Number(q.get('seed') ?? 0)) : spec.build(b),
          ),
          material(DEFAULT_STYLE),
        );
        m.position.set(x + width / 2, 0, z);
        scene.add(m);
      }
      x += width + 3;
    }
  }
  const farm = q.has('farm');
  if (farm) {
    // The farm machines near and far, at the riders' scale, beside a person.
    const standing = new Mesh(personFigure('standing', 1).geometry, material(DEFAULT_STYLE));
    standing.scale.setScalar(PERSON_SCALE);
    scene.add(standing);
    const models = [tractorDiscLump, tractorWagonLump, haulingTruckLump, standpipeLump] as const;
    let x = 10;
    for (const make of models) {
      let end = x;
      for (const [near, z] of [
        [true, 0],
        [false, -14],
      ] as const) {
        const g = make(near).build();
        g.computeBoundingBox();
        const box = g.boundingBox!;
        const m = new Mesh(g, material(DEFAULT_STYLE));
        m.scale.setScalar(PERSON_SCALE);
        m.rotation.y = Math.PI / 2;
        // Facing +x: the model's z maps to x; its first end sits at `x`.
        m.position.set(x - box.min.z * PERSON_SCALE, 0, z);
        end = x + (box.max.z - box.min.z) * PERSON_SCALE;
        scene.add(m);
        if (make === tractorDiscLump || make === tractorWagonLump) {
          // The driver on his seat, at the rider scale, in the tractor's frame (turned to face +x like it).
          const d = new Mesh(tractorDriver(!near), material(DEFAULT_STYLE));
          d.scale.setScalar(PERSON_SCALE);
          d.rotation.y = -Math.PI / 2;
          d.position.set(m.position.x + TRACTOR_SEAT.x * PERSON_SCALE * 0, 0, z);
          // Tractor x (forward) maps to world +x here: the seat is TRACTOR_SEAT.x behind its origin.
          d.position.set(
            m.position.x + TRACTOR_SEAT.x * PERSON_SCALE,
            TRACTOR_SEAT.footY * PERSON_SCALE,
            z,
          );
          scene.add(d);
        }
      }
      x = end + 5;
    }
  }
  const lod = q.has('lod');
  if (lod) {
    // A rider and the same person near and far side by side (and a few shirts), to judge the far one against it.
    const toon = material(DEFAULT_STYLE);
    [false, true].forEach((far, row) => {
      [1, 2, 4, 6].forEach((shirt, i) => {
        const m = new Mesh(personFigure('standing', shirt, shirt, 0.7, far).geometry, toon);
        m.scale.setScalar(PERSON_SCALE);
        m.position.set(1.4 + i * 1.1 + row * 5.4, 0, 0);
        scene.add(m);
      });
    });
  }
  const range = q.has('range');
  if (range) {
    // The props of the range road beside a person (and the rider), at the world's scale.
    const standing = new Mesh(personFigure('standing', 1).geometry, material(DEFAULT_STYLE));
    standing.scale.setScalar(PERSON_SCALE);
    scene.add(standing);
    rangeLab(
      scene,
      q.get('items')?.split(',') ?? RANGE_PROPS,
      q.has('watch'),
      Number(q.get('turn') ?? 0),
    );
  }
  const life = q.has('life');
  if (life) {
    // The moments of life: the washing, the windmill with its wheel, the dog (both trots and sitting).
    const standing = new Mesh(personFigure('standing', 1).geometry, material(DEFAULT_STYLE));
    standing.scale.setScalar(PERSON_SCALE);
    scene.add(standing);
    const toon = material(DEFAULT_STYLE);
    const laundry = new Mesh(laundryLump(true).build(), toon);
    laundry.position.set(8, 0, 0);
    scene.add(laundry);
    const tower = new Mesh(windmillTowerLump(true).build(), toon);
    tower.position.set(20, 0, 0);
    scene.add(tower);
    const wheel = new Mesh(windmillWheelLump(true).build(), toon);
    wheel.position.set(20 + WINDMILL_HUB[0], WINDMILL_HUB[1], WINDMILL_HUB[2]);
    wheel.rotation.z = 0.2;
    scene.add(wheel);
    // The utility poles: plain, and with a transformer can; and the mailbox flags.
    [false, true].forEach((can, i) => {
      const pole = new Mesh(utilityPoleLump(true, can).build(), toon);
      pole.position.set(32 + i * 5, 0, 0);
      scene.add(pole);
    });
    const boxes = new Mesh(mailboxClusterLump(true).build(), toon);
    boxes.position.set(-2, 0, 3);
    boxes.scale.setScalar(PERSON_SCALE);
    scene.add(boxes);
    (['trotA', 'trotB', 'sit'] as const).forEach((pose, i) => {
      const dog = new Mesh(dogLump(pose).build(), toon);
      dog.scale.setScalar(PERSON_SCALE);
      dog.position.set(3 + i * 1.6, 0, 3);
      dog.rotation.y = Math.PI / 2;
      scene.add(dog);
    });
  }
  const trees = q.has('trees');
  if (trees) {
    // Each kind of tree along the road, near and far, in a row beside a person and a rider.
    const kinds = [
      'valleyOak',
      'foothillOak',
      'orchard',
      'almond',
      'grayPine',
      'riparian',
      'windbreak',
      'silverSnag',
    ] as const;
    const standing = new Mesh(personFigure('standing', 1).geometry, material(DEFAULT_STYLE));
    standing.scale.setScalar(PERSON_SCALE);
    scene.add(standing);
    kinds.forEach((kind, i) => {
      const x = 7 + i * 11;
      for (const [near, z] of [
        [true, 0],
        [false, -14],
      ] as const) {
        const m = new Mesh(treeLump(kind, 0, 1, near).build(), material(DEFAULT_STYLE));
        m.position.set(x, 0, z);
        scene.add(m);
      }
    });
  }
  const roadside = q.has('roadside');
  if (roadside) {
    // Fences, a guardrail, bales, a mailbox cluster and signs, beside a person and a rider, at the riders' scale.
    const b = new PropBuilder();
    const line = (kind: 'wire' | 'rail' | 'guard', z: number): Line => ({
      kind,
      side: 1,
      lateral: 0,
      points: [0, 1, 2, 3].map((i) => ({
        x: 4 + i * (kind === 'guard' ? 3.8 : 4.5),
        y: 0,
        z,
        s: i,
      })),
    });
    addLine(() => b, line('wire', -6));
    addLine(() => b, line('rail', -9));
    addLine(() => b, line('guard', -12));
    const baleN = baleLump(true).build();
    const baleF = baleLump(false).build();
    for (const [x, y] of [
      [0, 0.25],
      [1.02, 0.25],
      [0.5, 0.75],
    ] as const) {
      b.at([x - 6, y, -3], 0, () => {
        b.placeObject(baleN, 1, baleF);
      });
    }
    const mail = mailboxClusterLump(true).build();
    b.at([-2, 0, -3], Math.PI / 2, () => {
      b.placeObject(mail, PERSON_SCALE, mailboxClusterLump(false).build());
    });
    b.at([2, 0, -3], Math.PI / 2, () => stopSign(b), PERSON_SCALE);
    b.at([4.5, 0, -3], Math.PI / 2, () => chevronBoard(b), PERSON_SCALE);
    b.at([7, 0, -3], Math.PI / 2, () => diamondSign(b, 'curveLeft'), PERSON_SCALE);
    scene.add(
      new Mesh(b.buildBase(), new MeshLambertMaterial({ vertexColors: true, flatShading: true })),
    );
    const smooth = b.bakeFigures();
    if (smooth)
      scene.add(
        new Mesh(
          smooth,
          smooth.hasAttribute('photoPos') ? photoMaterial() : material(DEFAULT_STYLE),
        ),
      );
    const standing = new Mesh(personFigure('standing', 1).geometry, material(DEFAULT_STYLE));
    standing.scale.setScalar(PERSON_SCALE);
    standing.position.set(10, 0, -3);
    scene.add(standing);
  }
  const street = q.has('street');
  if (street) {
    // The start's things beside a person and a rider, for scale: a barrier, a lamp post, the gantry.
    const standing = new Mesh(personFigure('leaning', 1).geometry, material(DEFAULT_STYLE));
    standing.scale.setScalar(PERSON_SCALE);
    standing.position.set(0, 0, 0);
    scene.add(standing);
    const parts: [Lump, number, number, number][] = [
      [crowdBarrierLump(true), PERSON_SCALE, 3.5, 0],
      [lampPostLump(true), PERSON_SCALE, 9, 0],
      [
        gantryLump(
          [
            [-14, 6.7, 6],
            [14, 6.7, 6],
            [-14, 6.7, -8],
            [14, 6.7, -8],
          ],
          true,
        ),
        1,
        20,
        0,
      ],
    ];
    for (const [lump, k, x] of parts) {
      const m = new Mesh(lump.build(), material(DEFAULT_STYLE));
      m.scale.setScalar(k);
      m.position.set(x, 0, 0);
      scene.add(m);
    }
  }
  const brokenHead = q.get('broken');
  if (brokenHead) {
    // Just the broken-bike rider, as the world draws him: flat props and smooth figures, his own light.
    const b = new PropBuilder();
    brokenBikeRider(b, brokenHead as BrokenBikeHead);
    scene.add(
      new Mesh(b.buildBase(), new MeshLambertMaterial({ vertexColors: true, flatShading: true })),
    );
    const smooth = b.bakeFigures();
    if (smooth)
      scene.add(
        new Mesh(
          smooth,
          smooth.hasAttribute('photoPos') ? photoMaterial() : material(DEFAULT_STYLE),
        ),
      );
  }
  const spacing = num('spacing', 2.4);
  const shirt = num('shirt', 0);
  const rider = createRider(1, false, 'round', DEFAULT_STYLE);
  if (brokenHead) rider.root.visible = false;
  if (feed || street || roadside || trees || buildings || farm || life || lod || range)
    rider.root.position.set(-2.4, 0, 0);
  poseRider(rider, riderView({ ...labDefaults(), pose: 'seated' }), 0.3, 0);
  rider.root.position.set(0, 0, 0);
  scene.add(rider.root);
  const mat = material(DEFAULT_STYLE);
  PERSON_POSES.forEach((pose, i) => {
    if (
      brokenHead ||
      feed ||
      street ||
      roadside ||
      trees ||
      buildings ||
      farm ||
      life ||
      lod ||
      range
    )
      return;
    const mesh = new Mesh(personFigure(pose, shirt, 0, 0.7).geometry, mat);
    mesh.scale.setScalar(PERSON_SCALE);
    mesh.position.set((i + 1) * spacing, 0, 0);
    scene.add(mesh);
  });

  // The broken-bike rider's friend head on the standing body, one place left of the rider.
  const friend = new Mesh(
    buildFigure(POSES.standing, lookOf(0), { extras: { head: friendHead() } }).geometry,
    mat,
  );
  friend.scale.setScalar(PERSON_SCALE);
  friend.position.set(-spacing, 0, 0);
  friend.visible =
    !brokenHead &&
    !feed &&
    !street &&
    !roadside &&
    !trees &&
    !buildings &&
    !farm &&
    !life &&
    !lod &&
    !range;
  scene.add(friend);
  const focus = q.get('focus') ?? 'all';
  const count = PERSON_POSES.length + 1;
  const targetX =
    focus === 'all' ? ((count - 1) * spacing) / 2 - spacing / 2 : Number(focus) * spacing;
  const yaw = (num('yaw', 180) * Math.PI) / 180;
  const pitch = (num('pitch', 8) * Math.PI) / 180;
  const dist = num('dist', focus === 'all' ? 20 : 5);
  const camera = new PerspectiveCamera(38, 1, 0.05, 200);
  const size = num('size', 1100);
  renderer.setPixelRatio(1);
  renderer.setSize(size, Math.round(size * (focus === 'all' ? 0.42 : 0.8)), false);
  camera.aspect = size / Math.round(size * (focus === 'all' ? 0.42 : 0.8));
  camera.updateProjectionMatrix();
  const target: [number, number, number] = brokenHead
    ? [0, num('ty', 1.6), 0]
    : feed || street || roadside || trees || buildings || farm || life || lod || range
      ? [num('tx', 6), num('ty', 2), 0]
      : [targetX, num('ty', 1.5), 0];
  camera.position.set(
    target[0] + Math.sin(yaw) * Math.cos(pitch) * dist,
    target[1] + Math.sin(pitch) * dist,
    target[2] + Math.cos(yaw) * Math.cos(pitch) * dist,
  );
  camera.lookAt(...target);
  const api = { frames: 0 };
  (window as unknown as { __riderlab: typeof api }).__riderlab = api;
  const tick = (): void => {
    renderer.render(scene, camera);
    api.frames++;
    requestAnimationFrame(tick);
  };
  tick();
}
