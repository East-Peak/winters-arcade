import {
  Box3,
  CircleGeometry,
  Color,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshLambertMaterial,
  type Object3D,
  PerspectiveCamera,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three';
import { brokenBikeRider } from '../render/brokenBike';
import { LANDSCAPE_RIG } from '../render/camera';
import { HEMISPHERE, SUN } from '../render/lighting';
import { DEFAULT_STYLE } from '../render/look';
import { motionMaterial, setMotion } from '../render/motionMaterial';
import { PALETTE } from '../render/palette';
import {
  BUILDS,
  HEIGHTS,
  LEGS,
  PERSON_SCALE,
  personFigure,
  type PersonPose,
} from '../render/personBody';
import { photoMaterial } from '../render/photoMaterial';
import { tractorWagonLump } from '../render/props/farmKit';
import { standDriver } from '../render/props/smoothProps';
import { CROWD_BARRIER_TOP } from '../render/props/person';
import { cheering, reaching } from '../render/props/motionKit';
import { PropBuilder } from '../render/props/propKit';
import { CHEER, CLAP_RATE, REACH, type ReactionWindow } from '../render/reaction';
import { material } from '../render/riderRound';

/*
 * Dev-only (?riderlab&cast&who=...): one roadside person, alone, for the cast sheet
 * (scripts/cast-sheet.mjs). The page draws nothing on its own; the sheet calls `__cast.shot(view, w)`
 * for each cell: a view (front, three-quarter, side, back, face) and how far into its reaction the
 * person is (0 at rest, 1 the arms fully up or out), and gets the frame back as a PNG data URL.
 *
 * who: spectator:<pose>:<shirt> | handler:<shirt> | far:<pose>:<shirt> | lineup:<pose> | broken | driver
 */

/** The views of a cell: the camera's turn around the figure (0 is in front of him) and its height. */
export const CAST_VIEWS = {
  front: { yaw: 0, pitch: 6 },
  'front 3/4': { yaw: 38, pitch: 10 },
  side: { yaw: 90, pitch: 4 },
  back: { yaw: 180, pitch: 8 },
  'back 3/4': { yaw: 225, pitch: 14 },
  face: { yaw: 25, pitch: 4 },
} as const;
export type CastView = keyof typeof CAST_VIEWS;

/** Where along the road the rider must be for a reaction window to show weight `w` (0 to 1). */
export function aheadFor(w: number, win: ReactionWindow): number {
  const smooth = (x: number): number => x * x * (3 - 2 * x);
  let [lo, hi] = [0, 1];
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (smooth(mid) < w) lo = mid;
    else hi = mid;
  }
  // Past the full point (and short of the hold) the weight is 1; before `from` it is 0.
  if (w >= 1) return (win.full + Math.max(win.hold, 0)) / 2;
  if (w <= 0) return win.from + 5;
  return win.from - lo * (win.from - win.full);
}

interface Subject {
  readonly root: Object3D[];
  /** What the framing holds (a box in the world), and where the face is. */
  readonly frame: Box3;
  readonly face: Vector3;
  readonly window: ReactionWindow;
  /** 1 when he faces +z (placed as the world places him), -1 for a bare figure facing -z. */
  readonly facing?: 1 | -1;
}

function subject(who: string): Subject {
  const [kind, a, b] = who.split(':');
  const toon = material(DEFAULT_STYLE);
  const top = CROWD_BARRIER_TOP / PERSON_SCALE;
  const scaled = (geometry: Mesh['geometry'], moving: boolean): Mesh => {
    const m = new Mesh(geometry, moving ? motionMaterial() : toon);
    m.scale.setScalar(PERSON_SCALE);
    return m;
  };
  const headOf = (pose: PersonPose, shirt: number, far = false): Vector3 =>
    personFigure(pose, shirt, shirt, top, far).joints.head.clone().multiplyScalar(PERSON_SCALE);
  if (kind === 'spectator' || kind === 'far') {
    const pose = a as PersonPose;
    const shirt = Number(b ?? 0);
    const far = kind === 'far';
    const g = far
      ? personFigure(pose, shirt, shirt, top, true).geometry
      : cheering(pose, shirt, shirt, top);
    const m = scaled(g, !far);
    return {
      root: [m],
      frame: new Box3().setFromObject(m),
      face: headOf(pose, shirt, far),
      window: CHEER,
    };
  }
  if (kind === 'lineup') {
    // The same pose across the builds and heights: each build short and tall, the legs varied, side by side.
    const pose = a as PersonPose;
    const meshes: Mesh[] = [];
    BUILDS.forEach((build, i) => {
      [HEIGHTS[0], HEIGHTS[HEIGHTS.length - 1]!].forEach((height, j) => {
        const legs = LEGS[(i + j * 2) % LEGS.length]!;
        const physique = { ...build, name: `${build.name}-${legs}`, legs };
        const own = pose === 'leaning' ? height : 1;
        const m = new Mesh(
          cheering(pose, (i * 2 + j) % 6, 0, top, physique, own),
          motionMaterial(),
        );
        m.scale.setScalar(PERSON_SCALE * height);
        m.position.x = (i * 2 + j - 3.5) * 1.25;
        meshes.push(m);
      });
    });
    const frame = new Box3();
    for (const m of meshes) frame.union(new Box3().setFromObject(m));
    return { root: meshes, frame, face: new Vector3(0, frame.max.y - 0.3, 0), window: CHEER };
  }
  if (kind === 'handler') {
    const shirt = Number(a ?? 0);
    const m = scaled(reaching(shirt, shirt, top), true);
    return {
      root: [m],
      frame: new Box3().setFromObject(m),
      face: headOf('offering', shirt),
      window: REACH,
    };
  }
  if (kind === 'broken') {
    const builder = new PropBuilder();
    brokenBikeRider(builder);
    const flat = new Mesh(
      builder.buildBase(),
      new MeshLambertMaterial({ vertexColors: true, flatShading: true }),
    );
    const smooth = builder.bakeFigures()!;
    const fig = new Mesh(
      smooth,
      smooth.hasAttribute('photoPos') ? photoMaterial() : material(DEFAULT_STYLE),
    );
    const frame = new Box3().setFromObject(fig).union(new Box3().setFromObject(flat));
    return {
      root: [flat, fig],
      frame,
      face: new Vector3(0, frame.max.y - 0.3, 0),
      window: CHEER,
      facing: 1,
    };
  }
  // The tractor driver on his seat, on the tractor he drives, as the world places them.
  const tractor = new PropBuilder();
  tractor.placeObject(tractorWagonLump(true).build(), PERSON_SCALE);
  standDriver(tractor);
  const driverOnly = new PropBuilder();
  standDriver(driverOnly);
  const fig = new Mesh(tractor.bakeFigures(a === 'far')!, toon);
  const frame = new Box3().setFromObject(new Mesh(driverOnly.bakeFigures(a === 'far')!));
  return {
    root: [fig],
    frame,
    face: new Vector3(0, frame.max.y - 0.28, frame.getCenter(new Vector3()).z),
    window: CHEER,
    facing: 1,
  };
}

export function startCastLab(): void {
  const q = new URLSearchParams(location.search);
  const stage = document.getElementById('stage');
  if (stage) stage.hidden = true;
  document.body.style.cssText = 'margin:0;background:#15141a;overflow:hidden';
  const width = Number(q.get('w') ?? 400);
  const height = Number(q.get('h') ?? 540);
  const canvas = document.createElement('canvas');
  canvas.style.cssText = `width:${width}px;height:${height}px;image-rendering:pixelated`;
  document.body.append(canvas);
  const renderer = new WebGLRenderer({ canvas, antialias: false });
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  const scene = new Scene();
  scene.background = new Color(PALETTE.skyHorizon);
  scene.add(new HemisphereLight(HEMISPHERE.sky, HEMISPHERE.ground, HEMISPHERE.intensity));
  const sun = new DirectionalLight(SUN.color, SUN.intensity);
  sun.position.set(...SUN.direction);
  scene.add(sun);
  const ground = new Mesh(
    new CircleGeometry(40, 24),
    new MeshLambertMaterial({ color: PALETTE.grassGold }),
  );
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  const s = subject(q.get('who') ?? 'spectator:standing:0');
  scene.add(...s.root);
  // The game's own lens: the chase camera's field of view.
  const camera = new PerspectiveCamera(LANDSCAPE_RIG.fov, width / height, 0.05, 200);
  const size = s.frame.getSize(new Vector3());
  const centre = s.frame.getCenter(new Vector3());
  // Room for the arms going up: the frame holds the figure and a fifth more above it.
  const tall = size.y * 1.15;
  const wide = Math.max(size.x, size.z) * 1.08;
  const half = (LANDSCAPE_RIG.fov * Math.PI) / 360;
  const fit = Math.max(tall / 2 / Math.tan(half), wide / 2 / Math.tan(half) / camera.aspect);
  const body = new Vector3(centre.x, s.frame.min.y + tall / 2, centre.z);

  const shot = (view: CastView, w: number): string => {
    const v = CAST_VIEWS[view];
    const yaw = ((v.yaw + (s.facing === 1 ? 180 : 0)) * Math.PI) / 180;
    const pitch = (v.pitch * Math.PI) / 180;
    // The figures face -z: the front camera stands at -z.
    const target = view === 'face' ? s.face : body;
    const dist = view === 'face' ? 1.6 : fit;
    camera.position.set(
      target.x - Math.sin(yaw) * Math.cos(pitch) * dist,
      target.y + Math.sin(pitch) * dist,
      target.z - Math.cos(yaw) * Math.cos(pitch) * dist,
    );
    camera.lookAt(target);
    // The rider comes along the road (toward -z here) to where the reaction is `w`; the clock stands where a
    // clapper's hands are apart.
    setMotion(Math.PI / CLAP_RATE, 0, 0, aheadFor(w, s.window), 0, -1);
    renderer.render(scene, camera);
    return canvas.toDataURL('image/png');
  };
  (window as unknown as { __cast: unknown }).__cast = { shot, ready: true };
}
