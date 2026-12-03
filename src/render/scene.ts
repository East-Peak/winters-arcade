import {
  BackSide,
  Color,
  DirectionalLight,
  Frustum,
  InstancedMesh,
  Matrix4,
  Sphere,
  Fog,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Scene,
  SphereGeometry,
  Float32BufferAttribute,
  WebGLRenderer,
  Group,
  Material,
  Vector3,
  Texture,
  type Object3D,
} from 'three';
import { catchWindow } from '../sim';
import { pieces } from '../track/course';
import { sampleAt, toWorld } from '../track/query';
import { type Track } from '../track/types';
import { createMoto, createPickup, createRider, type MotoActor, type RiderActor } from './actors';
import { poseRider, setCinematic } from './riderPose';
import { cameraPose, rigForAspect } from './camera';
import { backdropGeometry, buildBackdrop } from './backdrop';
import { PALETTE } from './palette';
import { buildBanner, buildProps, type BaleLook } from './props';
import { HEMISPHERE, SUN } from './lighting';
import type { Traffic } from './traffic';
import { buildPrimeBand, buildRoad } from './roadMesh';
import { createTerrainField } from './terrainField';
import { sceneryFor } from './sceneryRecipes';
import { hillsShare, type SceneryTable } from './sceneryZones';
import { buildTerrainMesh } from './terrainMesh';
import { FOG_FAR, fogHides } from './cull';
import type { Moments } from './moments';
import { enableMotion, setMotion } from './motionMaterial';
import { chooseCrowd, type PersonLod, type ProbeItem } from './personLod';
import { Bakery, type BakeJob } from './bakery';

/** Before the first frame the near models are made within this far of the start, metres; the rest are baked after. */
const NEAR_AT_START = 150;
/** The ground is built before the first frame within this many metres of the start (the fog ends at 560 m). */
const TERRAIN_EAGER = 560;
/** A slice of baking after each frame, milliseconds. */
const BAKE_SLICE_MS = 8;
/** A tile this near the camera counts as near: its near model must be ready before a frame is measured, metres. */
export const BAKE_NEAR_RANGE = 130;
import { mergeStatic } from './mergeStatic';
import { withRunOut } from './runout';
import { DEFAULT_RIDER_MODEL, DEFAULT_STYLE, internalHeights, type RiderModel } from './look';
import { bunchOf, createFlybyDirector } from './flyby';
import { createRoundMoto, MOTO } from './motoRound';
import { testCameraPose, type TestCamera } from './testCameras';
import type { FrameView } from './view';

/** The frame is rendered this many pixels tall and scaled up: the late-90s console look, and cheap on phones. */

export interface SceneOptions {
  riderCount: number;
  /** Build the bunch and the ref right after the first frame is presented, not before it. */
  deferActors?: boolean;
  bales: BaleLook;
  /** CSS font-family for banner lettering. */
  font: string;
  /** Look options (dev aids): `res` overrides the landscape internal height, `riders` picks the model. */
  look?: {
    res: number | null;
    riders: RiderModel;
    cam?: TestCamera | null;
    /** The round riders' caricature, 0 (life) to 1 (toy). */
    style?: number;
  };
}

function skyDome(): Mesh {
  const geometry = new SphereGeometry(900, 16, 8);
  const top = new Color(PALETTE.skyTop);
  const horizon = new Color(PALETTE.skyHorizon);
  const wash = new Color(PALETTE.skyWash);
  const position = geometry.getAttribute('position');
  const colors: number[] = [];
  const c = new Color();
  for (let i = 0; i < position.count; i++) {
    const height = Math.max(0, position.getY(i) / 900);
    // Cream haze at the horizon, through a pale wash, to hot blue overhead.
    if (height < 0.1) c.copy(horizon).lerp(wash, height / 0.1);
    else c.copy(wash).lerp(top, Math.min(1, (height - 0.1) / 0.3));
    colors.push(c.r, c.g, c.b);
  }
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  const mesh = new Mesh(
    geometry,
    new MeshBasicMaterial({ vertexColors: true, side: BackSide, fog: false, depthWrite: false }),
  );
  mesh.renderOrder = -1;
  return mesh;
}

/** Places an actor on the road: position, yaw with the road, pitch with the grade. */
function seat(object: Object3D, track: Track, s: number, d: number): void {
  const p = toWorld(track, s, d);
  // The shoulder falls away from the tarmac: riders on the dirt sit a little lower.
  const drop = Math.max(0, Math.abs(d) - track.roadWidth / 2) * 0.18;
  object.position.set(p.x, p.y - drop, p.z);
  object.rotation.order = 'YXZ';
  object.rotation.y = -p.heading;
  object.rotation.x = Math.atan(sampleAt(track, s).grade);
}

/** Lets go of the GPU memory of everything under `root` (geometry, materials, board textures). */
function disposeTree(root: Object3D): void {
  const materials = new Set<Material>();
  root.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    node.geometry.dispose();
    for (const m of Array.isArray(node.material) ? node.material : [node.material]) {
      materials.add(m);
    }
  });
  for (const m of materials) {
    const { map } = m as Material & { map?: Texture | null };
    map?.dispose();
    m.dispose();
  }
}

export class GameScene {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(52, 1, 0.5, 1200);
  private readonly sky = skyDome();
  /** The far ridges and clouds: beyond the fog, carried with the camera like the sky. */
  private readonly backdrop = buildBackdrop();
  /** The blend of valley and hills the backdrop is drawn at, in sixteenths. */
  private backdropStep = 0;
  private zones: SceneryTable;
  private readonly riders: RiderActor[] = [];
  /** The ref's moto; absent for the first frames when `deferActors` is on. */
  private moto: MotoActor | null = null;
  /** Built right after the first frame is presented, when `deferActors` is on. */
  private afterFirstFrame: (() => void) | null = null;
  /** How far the moto rider's helmet turns to glare: a real neck's 80 degrees on the round model. */
  private motoTurn = 1.9;
  private lost = false;
  private pickups: Object3D[] = [];
  /** The surprise prime's line and banner, up from its bell until the race or the course changes. */
  private surprise: { at: number; group: Group } | null = null;
  /** Everything bound to the course: the ground, the road, the scenery, the cups. */
  private courseRoot: Group | null = null;
  private track: Track;
  private built: { course: string; ms: number } | null = null;
  /** The tiles of ground, road and trees that are left out once they are in the fog's far side. */
  private tiles: { mesh: Object3D; centre: Vector3; r: number }[] = [];
  /** The crowds, each in a near and a far version: the distance picks one. */
  private crowds: PersonLod[] = [];
  /** The flat roadside things the pop-out probe follows, each with the tile mesh that draws it. */
  private flatProbe: { mesh: Object3D; item: ProbeItem }[] = [];
  private readonly forward = new Vector3();
  /** The near models of the crowds and things far from the start, baked in slices after the first frame. */
  private bakery: Bakery | null = null;
  private framesDrawn = 0;
  private bakeTotal = 0;
  private readonly frustum = new Frustum();
  private readonly projView = new Matrix4();
  private bakeNear = 0;
  /** Scenery that turns with the frame clock (the vultures' circle). */
  private spinners: Object3D[] = [];
  /** The windmill's wheel and the dog: they move with the frame clock and the player's place. */
  private moments: Moments | null = null;
  private traffic: Traffic | null = null;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    track: Track,
    private readonly options: SceneOptions,
  ) {
    this.track = track;
    this.zones = sceneryFor(track.course);
    this.renderer = new WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: 'high-performance',
    });
    // Phones reclaim the GPU from background tabs. Ask for it back and say so meanwhile.
    canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      this.lost = true;
    });
    canvas.addEventListener('webglcontextrestored', () => {
      this.lost = false;
      this.resize();
    });
    this.scene.background = new Color(PALETTE.skyHorizon);
    this.scene.fog = new Fog(PALETTE.fog, 90, FOG_FAR);
    this.scene.add(this.sky, this.backdrop);

    this.scene.add(new HemisphereLight(HEMISPHERE.sky, HEMISPHERE.ground, HEMISPHERE.intensity));
    const sun = new DirectionalLight(SUN.color, SUN.intensity);
    sun.position.set(...SUN.direction);
    this.scene.add(sun);

    this.loadCourse(track);

    const model = options.look?.riders ?? DEFAULT_RIDER_MODEL;
    const style = options.look?.style ?? DEFAULT_STYLE;
    const addRider = (i: number): void => {
      const rider = createRider(i, i === 0, model, style);
      mergeStatic(rider.root);
      if (this.shownCinematic) setCinematic(rider, true);
      this.riders.push(rider);
      this.scene.add(rider.root);
    };
    const addMoto = (): void => {
      const round = model === 'round';
      this.moto = round ? createRoundMoto(style) : createMoto();
      mergeStatic(this.moto.root);
      this.motoTurn = round ? MOTO.glareTurn : 1.9;
      this.scene.add(this.moto.root);
    };
    // With `deferActors` the bunch and the ref are built right after the first frame is presented: a
    // phone's first paint does not wait on compiling their materials. The render loop copes with them
    // being absent.
    const addActors = (): void => {
      for (let i = 0; i < options.riderCount; i++) addRider(i);
      addMoto();
    };
    if (options.deferActors) this.afterFirstFrame = addActors;
    else addActors();
    this.resize();
  }

  /**
   * Builds the world of a course (ground, road, scenery, cups) and puts it where the last
   * course's was, which is let go. The riders, the ref, the light and the sky stay.
   */
  loadCourse(track: Track): void {
    const started = performance.now();
    const root = new Group();
    root.name = 'course';
    // The world is drawn on the lap and 300 m of road beyond its end, so the road carries on past the line.
    const shown = withRunOut(track);
    const field = createTerrainField(shown);
    this.zones = sceneryFor(track.course);
    // The props first: they know where the roads that join the race road leave its edge line broken.
    const props = buildProps(shown, field, {
      font: this.options.font,
      bales: this.options.bales,
      nearAround: NEAR_AT_START,
    });
    this.bakery = (props.userData.bakery as Bakery | undefined) ?? null;
    // The ground within sight of the start is built now; the rest of the lap's ground waits for the bakery.
    const startAt = toWorld(shown, 0, 0);
    const terrain = buildTerrainMesh(field, this.zones, {
      x: startAt.x,
      z: startAt.z,
      radius: TERRAIN_EAGER,
    });
    const terrainJobs = terrain.userData.jobs as BakeJob[];
    if (terrainJobs.length > 0) {
      if (this.bakery) this.bakery.add(terrainJobs);
      else this.bakery = new Bakery(terrainJobs);
    }
    this.bakeTotal = this.bakery?.total ?? 0;
    root.add(
      terrain,
      buildRoad(
        shown,
        pieces(track.course, 'feed').map((feed) => catchWindow(feed.handUp)),
        props.userData.roadGaps as { side: -1 | 1; from: number; to: number }[],
      ),
      props,
    );
    const pickups: Object3D[] = [];
    for (const cup of pieces(track.course, 'cup')) {
      const pickup = createPickup();
      const p = toWorld(track, cup.at, cup.d);
      pickup.position.set(p.x, p.y, p.z);
      pickups.push(pickup);
      root.add(pickup);
    }
    if (this.courseRoot) {
      this.scene.remove(this.courseRoot);
      disposeTree(this.courseRoot);
    }
    this.showSurprise(null);
    // Each tile knows where it is, so a frame can skip those the fog has already swallowed.
    const tiles: GameScene['tiles'] = [];
    root.traverse((node) => {
      if (!(node instanceof Mesh) || node.userData.far !== true) return;
      // A mesh the bakery has yet to fill carries the sphere it will fill: that one stands.
      if (!node.geometry.boundingSphere) node.geometry.computeBoundingSphere();
      const sphere = node.geometry.boundingSphere;
      // A mesh that has been moved (the vultures' ring) is culled where it stands, not at the origin.
      if (sphere) {
        tiles.push({
          mesh: node,
          centre: sphere.center.clone().add(node.position),
          r: sphere.radius,
        });
      }
    });
    this.tiles = tiles;
    this.crowds = [];
    this.flatProbe = [];
    root.traverse((node) => {
      const found = node.userData.flatProbe as GameScene['flatProbe'] | undefined;
      if (found) this.flatProbe.push(...found);
    });
    root.traverse((node) => {
      if (node.userData.personLod) this.crowds.push(node.userData.personLod as PersonLod);
    });
    this.moments = null;
    root.traverse((node) => {
      if (node.userData.moments) this.moments = node.userData.moments as Moments;
    });
    this.traffic = null;
    root.traverse((node) => {
      if (node.userData.traffic) this.traffic = node.userData.traffic as Traffic;
    });
    this.spinners = tiles.map((t) => t.mesh).filter((m) => typeof m.userData.spin === 'number');
    this.scene.add(root);
    this.courseRoot = root;
    this.pickups = pickups;
    this.track = track;
    this.built = { course: track.course.id, ms: performance.now() - started };
  }

  /**
   * Puts the surprise prime's painted line and banner on the road at `at`, or takes them down
   * (null). The frame only carries a place once the bell has rung, so until then there is nothing
   * to show and nothing here that knows where it stands.
   */
  private showSurprise(at: number | null): void {
    if (this.surprise?.at === at) return;
    if (this.surprise) {
      this.scene.remove(this.surprise.group);
      disposeTree(this.surprise.group);
      this.surprise = null;
    }
    if (at === null) return;
    const group = new Group();
    group.name = 'surprise-prime';
    group.add(
      buildPrimeBand(this.track, at),
      buildBanner(this.track, at, 'PRIME', PALETTE.bannerPrime, this.options.font),
    );
    this.scene.add(group);
    this.surprise = { at, group };
  }

  /**
   * Where the near models stand: tiles still to bake, how many are done, and how many of the pending
   * are within the near range of the camera (a check waits for that to be 0 before it counts triangles).
   */
  get bakeState(): { pending: number; done: number; pendingNear: number } {
    const pending = this.bakery?.pending ?? 0;
    return {
      pending,
      done: this.bakeTotal - pending,
      pendingNear: this.bakery ? this.bakeNear : 0,
    };
  }

  /**
   * Where the triangles of the last frame are, by kind: the crowds' and things' near and far models by tag
   * (`trees near`, `barriers far`...), and the terrain, the road, the flat props, the traffic, the riders. Only
   * what is visible and inside the camera's frustum is counted. Read by the probe, so a check can say where a
   * frame's triangles went.
   */
  breakdown(): Record<string, number> {
    const out: Record<string, number> = {};
    const add = (key: string, n: number): void => {
      if (n > 0) out[key] = (out[key] ?? 0) + n;
    };
    this.camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(
      this.projView.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse),
    );
    const crowdMeshes = new Set<Object3D>();
    for (const crowd of this.crowds) {
      crowdMeshes.add(crowd.near);
      crowdMeshes.add(crowd.far);
      if (crowd.distant) crowdMeshes.add(crowd.distant);
      const which = crowd.near.visible
        ? 'near'
        : crowd.far.visible
          ? 'far'
          : crowd.distant?.visible
            ? 'distant'
            : null;
      if (!which) continue;
      for (const [tag, n] of Object.entries(crowd.counts?.[which] ?? {})) add(`${tag} ${which}`, n);
    }
    const sphere = new Sphere();
    this.scene.traverseVisible((obj) => {
      if (!(obj instanceof Mesh) || crowdMeshes.has(obj)) return;
      const g = obj.geometry;
      if (!g.boundingSphere) g.computeBoundingSphere();
      sphere.copy(g.boundingSphere!).applyMatrix4(obj.matrixWorld);
      if (!(obj instanceof InstancedMesh) && !this.frustum.intersectsSphere(sphere)) return;
      let n = (g.getIndex()?.count ?? g.getAttribute('position').count) / 3;
      if (obj instanceof InstancedMesh) n *= obj.count;
      let kind = 'other';
      for (let p: Object3D | null = obj; p; p = p.parent) {
        if (['terrain', 'road', 'props', 'traffic', 'backdrop'].includes(p.name)) {
          kind = p.name === 'props' ? 'flat props' : p.name;
          break;
        }
        if (this.riders.some((a) => a.root === p)) {
          kind = 'riders';
          break;
        }
      }
      add(kind, Math.round(n));
    });
    return out;
  }

  /**
   * The things the pop-out check follows that are near the camera, as the last frame drew them: each one's stable
   * id and kind, which model of it is on screen (`near`, `far`, `distant`, or `hidden` when its crowd is not drawn),
   * and its projected screen box in pixels of the canvas (null when it is behind the camera). Read by the probe.
   */
  probeObjects(radius = 260): {
    id: string;
    kind: string;
    model: string;
    box: [number, number, number, number] | null;
  }[] {
    this.camera.updateMatrixWorld();
    const out: {
      id: string;
      kind: string;
      model: string;
      box: [number, number, number, number] | null;
    }[] = [];
    const [w, h] = [this.renderer.domElement.width, this.renderer.domElement.height];
    const p = new Vector3();
    const eye = this.camera.position;
    const add = (item: ProbeItem, model: string): void => {
      if (Math.hypot(item.x - eye.x, item.z - eye.z) > radius) return;
      let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
      for (let k = 0; k < 8; k++) {
        p.set(
          item.x + (k & 1 ? 1 : -1) * item.width * 0.5,
          item.y + (k & 2 ? item.height : 0),
          item.z + (k & 4 ? 1 : -1) * item.width * 0.5,
        ).project(this.camera);
        // Behind the eye (or on its plane) projects to nonsense: the whole box is skipped.
        if (p.z > 1 || p.z < -1) {
          out.push({ id: item.id, kind: item.kind, model, box: null });
          return;
        }
        const [sx, sy] = [((p.x + 1) / 2) * w, ((1 - p.y) / 2) * h];
        x0 = Math.min(x0, sx);
        y0 = Math.min(y0, sy);
        x1 = Math.max(x1, sx);
        y1 = Math.max(y1, sy);
      }
      out.push({ id: item.id, kind: item.kind, model, box: [x0, y0, x1, y1] });
    };
    for (const crowd of this.crowds) {
      if (!crowd.items) continue;
      const model = crowd.near.visible
        ? 'near'
        : crowd.far.visible
          ? 'far'
          : crowd.distant?.visible
            ? 'distant'
            : 'hidden';
      for (const item of crowd.items) add(item, model);
    }
    // The flat things have one model, drawn with their tile: `near` while the tile is, `hidden` when the scene culls it.
    for (const { mesh, item } of this.flatProbe) add(item, mesh.visible ? 'near' : 'hidden');
    return out;
  }

  /** What the last frame cost the GPU: triangles and draw calls (a check reads it from the probe). */
  get lastFrame(): { triangles: number; calls: number } {
    const { triangles, calls } = this.renderer.info.render;
    return { triangles, calls };
  }

  /** Which course's world is in the scene, and how long it took to build (ms): null before the first. */
  get courseBuild(): { course: string; ms: number } | null {
    return this.built;
  }

  /** True while the browser has taken the WebGL context away. */
  get contextLost(): boolean {
    return this.lost;
  }

  /** Call when the canvas's CSS size changes. */
  resize(): void {
    const width = Math.max(1, this.canvas.clientWidth);
    const height = Math.max(1, this.canvas.clientHeight);
    const aspect = width / height;
    const heights = internalHeights(this.options.look?.res ?? null);
    const internalHeight = Math.min(height, aspect < 1 ? heights.portrait : heights.landscape);
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(Math.round(internalHeight * aspect), internalHeight, false);
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  /**
   * Cinematic cameras: no player marker, no wake chevrons (the page hides the HUD itself). Set by
   * the page; the `?cam=` test cameras and the title flyby turn it on.
   */
  cinematic = false;
  /** The title flyby: a director picks the camera each frame from the bunch's own positions. */
  flyby = false;
  private readonly flybyDirector = createFlybyDirector();
  private shownCinematic = false;

  render(view: FrameView): void {
    if (this.lost) return;
    const { track } = this;
    const cinematic = this.cinematic || !!this.options.look?.cam;
    if (cinematic !== this.shownCinematic) {
      this.shownCinematic = cinematic;
      for (const actor of this.riders) setCinematic(actor, cinematic);
    }
    view.riders.forEach((r, i) => {
      const actor = this.riders[i];
      if (!actor) return;
      seat(actor.root, track, r.s, r.d);
      poseRider(actor, r, view.time, i * 1.7);
    });

    for (const actor of this.riders) actor.faceCamera?.(this.camera);

    // The things that react to the player (spectators, handlers) and the cloth that sways: one set of
    // uniforms from the frame clock, the player's place and the road's direction (no allocation).
    const lead = view.riders[0];
    if (lead) {
      const root = this.riders[0]?.root;
      if (root) {
        this.camera.getWorldDirection(this.forward);
        setMotion(
          view.time,
          root.position.x,
          root.position.y,
          root.position.z,
          this.forward.x,
          this.forward.z,
        );
      }
    }
    if (lead) this.moments?.update(view.time, lead.s, this.camera);
    // Scenery that circles: a turn of the whole mesh, from the clock the pickups already use.
    for (const m of this.spinners) m.rotation.y = view.time * (m.userData.spin as number);

    this.showSurprise(view.surprise);

    this.pickups.forEach((pickup, i) => {
      pickup.visible = view.pickupsTaken[i] !== true;
      // A slow spin and a bob, so it reads as something to ride through.
      pickup.rotation.y = view.time * 2.4 + i;
      const cup = pickup.children[0];
      if (cup) cup.position.y = 1.15 + Math.sin(view.time * 3 + i) * 0.12;
    });

    if (this.moto) {
      seat(this.moto.root, track, view.moto.s, view.moto.d);
      this.moto.ref.rotation.y = view.moto.glare * this.motoTurn;
      const flash = view.moto.watching && Math.floor(view.time * 6) % 2 === 0;
      this.moto.beacon.color.setHex(
        flash ? 0xffffff : view.moto.watching ? PALETTE.beacon : 0x6b5a2a,
      );
    }

    const player = view.riders[0];
    if (player) {
      const cam = this.options.look?.cam;
      const pose = this.flyby
        ? this.flybyDirector.pose(
            track,
            view.time,
            bunchOf(
              view.riders.map((r) => ({ s: r.s, d: r.d })),
              view.speed,
              { s: view.moto.s, d: view.moto.d },
            ),
            this.camera.aspect,
          )
        : cam
          ? testCameraPose(track, cam, player.s, player.d)
          : cameraPose(track, player.s, player.d, rigForAspect(this.camera.aspect));
      this.camera.position.set(pose.position.x, pose.position.y, pose.position.z);
      this.camera.lookAt(pose.target.x, pose.target.y, pose.target.z);
      // Speed opens the lens a little: the descent should feel faster than the climb.
      const fov = pose.fov + Math.min(9, Math.max(0, (view.speed - 18) * 0.6));
      if (Math.abs(this.camera.fov - fov) > 0.05) {
        this.camera.fov = fov;
        this.camera.updateProjectionMatrix();
      }
      this.sky.position.copy(this.camera.position);
      this.setBackdrop(hillsShare(this.zones, player.s));
      // The ridges keep their distance but not all the camera's height: climbing still shows the world fall away.
      this.backdrop.position.set(
        this.camera.position.x,
        this.camera.position.y * 0.7,
        this.camera.position.z,
      );
    }
    // Only the cars this frame's camera can see are placed and sent.
    this.camera.updateMatrixWorld();
    this.traffic?.update(view.time, this.camera);
    // The fog is solid at FOG_FAR of depth: a tile wholly deeper than that is not drawn.
    this.camera.getWorldDirection(this.forward);
    for (const tile of this.tiles) {
      tile.mesh.visible = !fogHides(this.camera.position, this.forward, tile.centre, tile.r);
    }
    this.camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(
      this.projView.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse),
    );
    const sphere = new Sphere();
    for (const crowd of this.crowds) {
      const shown = chooseCrowd(
        crowd,
        Math.max(0, this.camera.position.distanceTo(crowd.centre) - (crowd.edge ?? 0)),
      );
      // Hidden when the fog has it, or when it is wholly outside the camera's frustum (nothing of it
      // is drawn, so neither version is).
      sphere.set(crowd.centre, crowd.radius);
      const hidden =
        fogHides(this.camera.position, this.forward, crowd.centre, crowd.radius) ||
        !this.frustum.intersectsSphere(sphere);
      crowd.near.visible = !hidden && shown === crowd.near;
      crowd.far.visible = !hidden && shown === crowd.far;
      if (crowd.distant) crowd.distant.visible = !hidden && shown === crowd.distant;
    }
    this.renderer.render(this.scene, this.camera);
    // Once a frame is on screen, a few milliseconds a frame go to the near models still to bake.
    if (this.framesDrawn === 1) enableMotion();
    if (this.framesDrawn++ > 0 && this.bakery) {
      this.bakery.step(BAKE_SLICE_MS, this.camera.position, this.forward);
      if (this.bakery.pending === 0) {
        this.bakeNear = 0;
        this.bakery = null;
      } else {
        this.bakeNear = this.bakery.pendingWithin(this.camera.position, BAKE_NEAR_RANGE);
      }
    }
    if (this.afterFirstFrame) {
      const build = this.afterFirstFrame;
      this.afterFirstFrame = null;
      // After the next frame has begun, so the first one is already on screen.
      requestAnimationFrame(() => setTimeout(build, 0));
    }
  }

  /** Swaps the far country's shape when the road has moved a sixteenth of the way from valley to hills. */
  private setBackdrop(share: number): void {
    const step = Math.round(share * 16);
    if (step === this.backdropStep) return;
    this.backdropStep = step;
    const mesh = this.backdrop.children[0] as Mesh;
    mesh.geometry.dispose();
    mesh.geometry = backdropGeometry(step / 16);
  }

  dispose(): void {
    this.renderer.dispose();
  }
}
