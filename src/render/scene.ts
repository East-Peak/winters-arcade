import { buildTutorialCones, createTutorialSight } from './tutorialCones';
import { centerLine } from '../tutorial/centerLine';
import type { Footprint } from './roadside';
import { projectSpotlight } from './spotlight';
import { roadDrop } from './widthPlacement';
import { PlayerRider } from './playerRider';
import { currentRacer } from './playerAppearance';
import { registeredLook } from './defaultLook';
import { styleAmount, type RacerStyle } from './riderRound';
import type { RiderAppearance } from './riderAppearance';
import { createRefPaint, refBeacon } from './refPaint';
import {
  Color,
  DirectionalLight,
  Frustum,
  InstancedMesh,
  Matrix4,
  Sphere,
  Fog,
  HemisphereLight,
  Mesh,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
  Group,
  Material,
  Vector3,
  Texture,
  type Object3D,
} from 'three';
import { catchWindow } from '../sim';
import { podiumArt } from './podiumArt';
import { rosterFor } from '../track/courses/sponsors';
import { sponsorAtlas } from './sponsorMesh';
import { surpriseLine } from './sponsorPlan';
import { finishLine, pieces } from '../track/course';
import { onFinalLap, sampleAt, toWorld } from '../track/query';
import { type Track } from '../track/types';
import {
  createMoto,
  createPickup,
  createRider,
  showPickup,
  type MotoActor,
  type PickupActor,
  type RiderActor,
} from './actors';
import { cupLook, easeGhost } from './cupGhost';
import type { Kit } from './kits';
import { poseRider, setCinematic } from './riderPose';
import { rigForAspect } from './camera';
import { lookBackPose } from './lookBack';
import { backdropGeometry, buildBackdrop } from './backdrop';
import { PALETTE } from './palette';
import { buildBanner, buildProps, type BaleLook } from './props';
import { HEMISPHERE, SUN } from './lighting';
import { atmosphereAt } from './pescaderoLook';
import type { Traffic } from './traffic';
import { buildPrimeBand, buildRoad } from './roadMesh';
import { createTerrainField } from './terrainField';
import { sceneryFor } from './sceneryRecipes';
import { hillsShare, type SceneryTable } from './sceneryZones';
import { buildTerrainMesh } from './terrainMesh';
import { beyondReach, FOG_FAR, fogHides } from './cull';
import type { Moments } from './moments';
import { enableMotion, setMotion } from './motionMaterial';
import { chooseCrowd, type PersonLod, type ProbeItem } from './personLod';
import { Bakery, bakesThisFrame, type BakeJob } from './bakery';
import {
  buildPodiumSet,
  moodFor,
  podiumCamera,
  podiumFraming,
  poseOnPodium,
  screenSpan,
  smooth,
  standUp,
  WHOLE,
  type Framing,
  type PodiumSet,
} from './podiumStage';

/** Before the first frame the near models are made within this far of the start, metres; the rest are baked after. */
const NEAR_AT_START = 150;
/** The ground is built before the first frame within this many metres of the start (the fog ends at 560 m). */
const TERRAIN_EAGER = 560;
/** A slice of baking after each frame, milliseconds. */
const BAKE_SLICE_MS = 8;
/** A tile this near the camera counts as near: its near model must be ready before a frame is measured, metres. */
export const BAKE_NEAR_RANGE = 130;
import { mergeStatic } from './mergeStatic';
import { colorSky, skyDome } from './skyDome';
import { withRunOut } from './runout';
import {
  DEFAULT_RIDER_MODEL,
  DEFAULT_STYLE,
  internalHeights,
  type RiderLodMode,
  type RiderModel,
} from './look';
import { FarPack } from './riderFar';
import { lodScore, nearCap, nextNear, sightRadius } from './riderLod';
import { material as riderMaterial } from './riderRound';
import { bunchOf, createFlybyDirector } from './flyby';
import { flyTarget, locate, type FlyPose } from './fly';
import { pictureSize, type Picture } from './picture';
import { createRoundMoto, MOTO } from './motoRound';
import { testCameraPose, type TestCamera } from './testCameras';
import type { FrameView } from './view';

/** The frame is rendered this many pixels tall and scaled up: the late-90s console look, and cheap on phones. */

export interface SceneOptions {
  riderCount: number;
  riderAppearances?: readonly RiderAppearance[];
  /** What each rider wears, in roster order; without it, the six kits of the palette by place. */
  kits?: readonly Kit[];
  /** Build the bunch and the ref right after the first frame is presented, not before it. */
  deferActors?: boolean;
  bales: BaleLook;
  /** CSS font-family for banner lettering. */
  font: string;
  /** Look options (dev aids): `res` overrides the landscape internal height, `riders` picks the model. */
  look?: {
    res: number | null;
    riders: RiderModel;
    /** Dev aid: every rider as the near model, or as the far one (the game goes by distance). */
    lod?: RiderLodMode;
    cam?: TestCamera | null;
    /** The round riders' caricature, 0 (life) to 1 (toy). */
    style?: RacerStyle;
    /** The picture experiment (`?picture=`): resolution, scaling and edge smoothing. Picture a when absent (the labs); the game passes d. */
    picture?: Picture;
    /** A phone's pixel ceiling (`?pixels=`); the default ceiling when absent. */
    phonePixels?: number;
  };
}

/** Places an actor on the road: position, yaw with the road, pitch with the grade. */
function seat(object: Object3D, track: Track, s: number, d: number): void {
  const p = toWorld(track, s, d);
  // The shoulder falls away from the tarmac: riders on the dirt sit a little lower.
  const drop = roadDrop(track, s, d);
  object.position.set(p.x, p.y - drop, p.z);
  object.rotation.order = 'YXZ';
  object.rotation.y = -p.heading;
  object.rotation.x = Math.atan(sampleAt(track, s).grade);
}

/** Lets go of the GPU memory of everything under `root` (geometry, instance buffers, materials, board textures). */
export function disposeTree(root: Object3D): void {
  const materials = new Set<Material>();
  root.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    node.geometry.dispose();
    // An instanced mesh holds buffers of its own (one matrix, perhaps one color, per instance).
    if (node instanceof InstancedMesh) node.dispose();
    for (const m of Array.isArray(node.material) ? node.material : [node.material]) {
      materials.add(m);
    }
  });
  for (const m of materials) {
    // The sponsor atlas is shared by everything that letters a name: it outlives any one banner.
    if (m.userData.shared === true) continue;
    const { map } = m as Material & { map?: Texture | null };
    map?.dispose();
    m.dispose();
  }
}

/** The fly camera's lens, degrees: a little wider than the chase camera, to take in a scene. */
const FLY_FOV = 58;
/** How far past the gantry the podium stands, metres: the camera, down the road from it, never sees the lettering. */
const PODIUM_BEYOND_LINE = 30;

/** What is baked around the podium before it is shown: how far, metres, and for how long at most, ms. */
const PODIUM_BAKE_RANGE = 220;
const PODIUM_BAKE_MS = 900;

export interface PodiumEntry {
  /** Index of the rider in the race (the actor that stands there). */
  readonly rider: number;
  readonly place: 1 | 2 | 3;
}

/** Where the podium's labels are on screen, 0 to 1 from the top left, one per entry given to `showPodium`. */
export type LabelSink = (points: readonly { place: number; x: number; y: number }[]) => void;

interface ActivePodium {
  set: PodiumSet;
  entries: readonly PodiumEntry[];
  undo: (() => void)[];
  hidden: { object: Object3D; visible: boolean }[];
  startedAt: number | null;
  /** The framing now, and where it is easing from and to. */
  framing: Framing;
  from: Framing;
  to: Framing;
  easeFrom: number | null;
  sink: LabelSink | null;
  lastLabels: string;
}

const lerpFraming = (a: Framing, b: Framing, t: number): Framing => ({
  centre: {
    x: a.centre.x + (b.centre.x - a.centre.x) * t,
    y: a.centre.y + (b.centre.y - a.centre.y) * t,
  },
  width: a.width + (b.width - a.width) * t,
  height: a.height + (b.height - a.height) * t,
});

export class GameScene {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(52, 1, 0.5, 1200);
  private readonly sky = skyDome();
  /** The far ridges and clouds: beyond the fog, carried with the camera like the sky. */
  private readonly backdrop = buildBackdrop();
  private readonly sun = new DirectionalLight(SUN.color, SUN.intensity);
  /** The blend of valley and hills the backdrop is drawn at, in sixteenths. */
  private backdropStep = '';
  private zones: SceneryTable;
  private readonly riders: RiderActor[] = [];
  /** Which riders are drawn in full (`riderLod.ts`); the rest are in the far pack. */
  private riderNear: boolean[] = [];
  /** Every far rider in one mesh: made when the first rider goes far. */
  private farPack: FarPack | null = null;
  private readonly riderSight = new Sphere();
  /** The ref's moto; absent for the first frames when `deferActors` is on. */
  private moto: MotoActor | null = null;
  private readonly refPaint = createRefPaint();
  /** Built right after the first frame is presented, when `deferActors` is on. */
  private afterFirstFrame: (() => void) | null = null;
  /** How far the moto rider's helmet turns to glare: a real neck's 80 degrees on the round model. */
  private motoTurn = 1.9;
  private lost = false;
  private pickups: PickupActor[] = [];
  /** The cups between solid (0) and ghost (1), eased; each cup's own turn; the clock they were last drawn at. */
  private cupGhost = 0;
  private cupTurns: number[] = [];
  private cupClock = 0;
  /** The surprise prime's line and banner, up from its bell until the race or the course changes. */
  private surprise: { at: number; group: Group } | null = null;
  /** Everything bound to the course: the ground, the road, the scenery, the cups. */
  private courseRoot: Group | null = null;
  private track: Track;
  private runOutTrack: Track | null = null;
  /** What stands on the final lap only (the kilometre kite). */
  private finalLapOnly: Object3D[] = [];
  private podium: ActivePodium | null = null;
  private built: { course: string; ms: number } | null = null;
  /** The tiles of ground, road and trees that are left out once they are in the fog's far side. */
  private tiles: { mesh: Mesh; reach: number | undefined }[] = [];
  private readonly tileCentre = new Vector3();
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
  /** When the last frame was drawn, and how many frames in a row have gone without a bake slice. */
  private lastDrawnAt = 0;
  private bakeSkipped = 0;
  /** The longest bake unit seen, kept once the bakery is gone. */
  private bakeLongest = 0;
  private bakeLongestWas = '';
  private playerRider?: PlayerRider;
  /** Scenery that turns with the frame clock (the vultures' circle). */
  private spinners: Object3D[] = [];
  /** The windmill's wheel and the dog: they move with the frame clock and the player's place. */
  private moments: Moments | null = null;
  private traffic: Traffic | null = null;
  private tutorialSight: ReturnType<typeof createTutorialSight> | null = null;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    track: Track,
    private readonly options: SceneOptions,
  ) {
    this.track = track;
    this.zones = sceneryFor(track.course);
    this.renderer = new WebGLRenderer({
      canvas,
      antialias: options.look?.picture?.aa ?? false,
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
    this.scene.add(this.sky, this.backdrop, this.refPaint.mesh);

    this.scene.add(new HemisphereLight(HEMISPHERE.sky, HEMISPHERE.ground, HEMISPHERE.intensity));
    this.sun.position.set(...SUN.direction);
    this.scene.add(this.sun);

    this.loadCourse(track);

    const model = options.look?.riders ?? DEFAULT_RIDER_MODEL;
    const style = options.look?.style ?? 'toy';
    this.playerRider = new PlayerRider(model, style);
    const addRider = (i: number): void => {
      const rider =
        i === 0
          ? this.playerRider!.update(currentRacer(), this.track.course.id)
          : createRider(
              options.kits?.[i] ?? i,
              i === 0,
              model,
              style,
              options.riderAppearances?.[i],
            );
      if (i !== 0) mergeStatic(rider.root);
      if (this.shownCinematic) setCinematic(rider, true);
      this.riders.push(rider);
      this.scene.add(rider.root);
    };
    const addMoto = (): void => {
      const round = model === 'round';
      this.moto = round ? createRoundMoto(styleAmount(style)) : createMoto();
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
    // The same road over another number of laps: the world stands as it is.
    if (this.courseRoot && this.track.course.id === track.course.id) {
      this.track = track;
      return;
    }
    const look = registeredLook(track.course.id);
    const haze = look?.sky.haze ?? 0;
    const skyPalette = {
      skyTop: new Color(PALETTE.skyTop).lerp(new Color(0x9baeb8), haze).getHex(),
      skyWash: new Color(PALETTE.skyWash).lerp(new Color(0xb5c9cb), haze).getHex(),
      skyHorizon: new Color(PALETTE.skyHorizon).lerp(new Color(0xb5c9cb), haze).getHex(),
    };
    colorSky(this.sky, look ? skyPalette : PALETTE);
    (this.scene.background as Color).setHex(look ? skyPalette.skyHorizon : PALETTE.skyHorizon);
    if (look?.sky.elevationDeg != null && look.sky.azimuthDeg != null) {
      const elevation = (Math.max(10, look.sky.elevationDeg) * Math.PI) / 180;
      const azimuth = (look.sky.azimuthDeg * Math.PI) / 180;
      this.sun.position.set(
        Math.sin(azimuth) * Math.cos(elevation),
        Math.sin(elevation),
        -Math.cos(azimuth) * Math.cos(elevation),
      );
    } else this.sun.position.set(...SUN.direction);
    const started = performance.now();
    const root = new Group();
    root.name = 'course';
    // The world is drawn on the lap and 300 m of road beyond its end, so the road carries on past the line.
    const shown = withRunOut(track);
    this.runOutTrack = shown;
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
    this.tutorialSight = centerLine(track) ? createTutorialSight(track) : null;
    if (this.tutorialSight)
      root.add(
        buildTutorialCones(track, props.userData.footprints as readonly Footprint[]),
        this.tutorialSight.mesh,
      );
    const pickups: PickupActor[] = [];
    for (const cup of pieces(track.course, 'cup')) {
      const pickup = createPickup();
      const p = toWorld(track, cup.at, cup.d);
      pickup.root.position.set(p.x, p.y, p.z);
      pickups.push(pickup);
      root.add(pickup.root);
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
      // A mesh the bakery has yet to fill carries the sphere it will fill; each frame reads the geometry's current one,
      // so a mesh that is baked is culled by its own tight bound from then on.
      if (!node.geometry.boundingSphere) node.geometry.computeBoundingSphere();
      if (node.geometry.boundingSphere) {
        const reach = node.userData.reach as number | undefined;
        tiles.push({ mesh: node, reach });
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
    this.finalLapOnly = [];
    root.traverse((node) => {
      if (node.userData.finalLapOnly === true) this.finalLapOnly.push(node);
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
    this.cupGhost = 0;
    this.cupTurns = pickups.map((_, i) => i);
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
    const roster = rosterFor(this.track.course.id);
    const row = roster ? surpriseLine(roster, at) : null;
    group.add(
      buildPrimeBand(this.track, at),
      buildBanner(
        this.track,
        at,
        'PRIME',
        PALETTE.bannerPrime,
        this.options.font,
        roster && row ? { row, atlas: sponsorAtlas(roster, this.options.font) } : undefined,
      ),
    );
    this.scene.add(group);
    this.surprise = { at, group };
  }

  /**
   * Where the near models stand: tiles still to bake, how many are done, and how many of the pending
   * are within the near range of the camera (a check waits for that to be 0 before it counts triangles).
   */
  get bakeState(): {
    pending: number;
    done: number;
    pendingNear: number;
    longestUnitMs: number;
    longestWas: string;
  } {
    const pending = this.bakery?.pending ?? 0;
    return {
      pending,
      done: this.bakeTotal - pending,
      pendingNear: this.bakery ? this.bakeNear : 0,
      longestUnitMs: this.bakery?.longestUnitMs ?? this.bakeLongest,
      longestWas: this.bakery?.longestWas ?? this.bakeLongestWas,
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
      if (obj === this.farPack?.mesh) {
        add('riders far', this.farPack.triangles);
        return;
      }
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
    // The riders: the near model, or the far one in the pack.
    const models = this.riderModels;
    // (Not on the podium: they are on a stage then, not on the road.)
    (this.podium ? [] : this.riders).forEach((actor, i) => {
      const p = actor.root.position;
      add(
        { id: `rider ${i}`, kind: 'riders', x: p.x, y: p.y, z: p.z, width: 1.2, height: 2.4 },
        models[i] as string,
      );
    });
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

  /**
   * Draws the scene once more exactly as the last frame left it: nothing moves, nothing is baked,
   * no label is sent. A screenshot calls it so the canvas can be copied in the same call.
   */
  renderNow(): void {
    if (!this.lost) this.renderer.render(this.scene, this.camera);
  }

  /** Fetches the podium's artwork now (it is small, and not needed before a race is run). Safe to call again. */
  warmPodium(): void {
    void podiumArt.load();
  }

  /**
   * Stands the riders of `entries` on a podium past the finish and points the camera at it; every
   * other rider and the ref are put away. Built when asked for, never before the first frame.
   */
  showPodium(entries: readonly PodiumEntry[], sink: LabelSink | null = null): void {
    this.hidePodium();
    const track = this.runOutTrack;
    if (!track) return;
    const roster = rosterFor(this.track.course.id);
    const set = buildPodiumSet(this.options.font, roster, this.camera.aspect, podiumArt.ready());
    // The wall's artwork is fetched once, after the first frame; if it is not here yet, the wall
    // stands with lettered tiles and is painted again the moment it arrives.
    if (roster && !podiumArt.ready()) {
      void podiumArt.load().then((art) => {
        if (art && this.podium?.set === set) set.paintWall(art);
      });
    }
    const line = finishLine(this.track.course).at;
    const one = { ...track, course: { ...track.course, laps: 1 } };
    // On a circuit the road goes on past the line (5540 on the full lap, the school and the orchard, then town): the podium stands 30 m on.
    const at = track.course.loop
      ? (pieces(track.course, 'finish')[0]?.at ?? track.length) + PODIUM_BEYOND_LINE
      : Math.min(
          one.length - 5,
          (this.track.course.laps === 1 ? this.track.length : line) + PODIUM_BEYOND_LINE,
        );
    const p = toWorld(one, at, 0);
    set.group.position.set(p.x, p.y, p.z);
    set.group.rotation.y = -p.heading + Math.PI;
    this.scene.add(set.group);
    set.group.updateMatrixWorld(true);
    this.bakeAround(set.group.position, PODIUM_BAKE_RANGE);
    const hidden: ActivePodium['hidden'] = [];
    const stoodUp = new Set(entries.map((e) => e.rider));
    this.riders.forEach((actor, i) => {
      if (stoodUp.has(i)) return;
      hidden.push({ object: actor.root, visible: actor.root.visible });
      actor.root.visible = false;
    });
    if (this.moto) {
      hidden.push({ object: this.moto.root, visible: this.moto.root.visible });
      this.moto.root.visible = false;
    }
    const undo: (() => void)[] = [];
    for (const entry of entries) {
      const actor = this.riders[entry.rider];
      const stand = set.stand.get(entry.place);
      if (!actor || !stand) continue;
      undo.push(standUp(actor));
      const world = set.group.localToWorld(stand.clone());
      actor.root.position.copy(world);
      actor.root.rotation.set(0, set.group.rotation.y, 0);
      actor.lean.rotation.z = 0;
    }
    this.podium = {
      set,
      entries,
      undo,
      hidden,
      startedAt: null,
      framing: WHOLE,
      from: WHOLE,
      to: WHOLE,
      easeFrom: null,
      sink,
      lastLabels: '',
    };
  }

  /**
   * The ground and scenery the bakery has not yet reached around `at` are made now, for a bounded
   * time, so the podium is never shown in front of bare ground (a seek, or a lap ridden at speed).
   */
  private bakeAround(at: Vector3, range: number): void {
    const started = performance.now();
    while (this.bakery && this.bakery.pendingWithin(at, range) > 0) {
      if (performance.now() - started > PODIUM_BAKE_MS) break;
      this.bakery.step(25, at);
    }
  }

  /** The podium gives way to the prize card: the picture eases over to the part of the screen left clear. */
  framePodium(beside: boolean): void {
    const podium = this.podium;
    if (!podium) return;
    podium.from = podium.framing;
    podium.to = beside ? podiumFraming(this.camera.aspect) : WHOLE;
    podium.easeFrom = null;
  }

  /** Back to the race: riders sit on their bikes again, the ref is back, the camera follows the player. */
  hidePodium(): void {
    const podium = this.podium;
    if (!podium) return;
    this.podium = null;
    for (const undo of podium.undo) undo();
    for (const { object, visible } of podium.hidden) object.visible = visible;
    this.scene.remove(podium.set.group);
    podium.set.dispose();
    this.camera.clearViewOffset();
  }

  /** One frame of the podium: the riders' poses, the camera, and where the labels fall on screen. */
  private renderPodium(time: number): void {
    const podium = this.podium as ActivePodium;
    const track = this.runOutTrack as Track;
    podium.startedAt ??= time;
    const t = time - podium.startedAt;
    if (podium.to !== podium.from) {
      podium.easeFrom ??= time;
      const k = smooth((time - podium.easeFrom) / 0.7);
      podium.framing = lerpFraming(podium.from, podium.to, k);
      if (k >= 1) podium.from = podium.to;
    }
    podium.entries.forEach((entry, i) => {
      const actor = this.riders[entry.rider];
      if (actor) poseOnPodium(actor, moodFor(entry.place), t, i * 1.9, entry.place === 2 ? 1 : -1);
    });
    const group = podium.set.group;
    const behind = group.position;
    const cam = podiumCamera(this.camera.aspect, t);
    // Down the road from the podium: its own heading is the way the rider models face.
    const heading = -(group.rotation.y - Math.PI);
    const back = new Vector3(Math.sin(heading), 0, -Math.cos(heading));
    const ground = this.roadHeightNear(track, behind, back, cam.distance);
    this.camera.position.set(
      behind.x - back.x * cam.distance,
      ground + cam.height,
      behind.z - back.z * cam.distance,
    );
    this.camera.lookAt(behind.x, behind.y + cam.lookAt, behind.z);
    if (Math.abs(this.camera.fov - cam.fov) > 0.05) this.camera.fov = cam.fov;
    const w = Math.max(1, this.renderer.domElement.width);
    const h = Math.max(1, this.renderer.domElement.height);
    this.camera.setViewOffset(
      w,
      h,
      -(podium.framing.centre.x - 0.5) * w,
      -(podium.framing.centre.y - 0.5) * h,
      w,
      h,
    );
    this.sky.position.copy(this.camera.position);
    this.setBackdrop(0);
    this.backdrop.position.set(
      this.camera.position.x,
      this.camera.position.y * 0.7,
      this.camera.position.z,
    );
  }

  /** The road's height where the camera stands, so it is a person's height above the tarmac. */
  private roadHeightNear(track: Track, podiumAt: Vector3, back: Vector3, distance: number): number {
    const one = { ...track, course: { ...track.course, laps: 1 } };
    let best = podiumAt.y;
    let near = Infinity;
    const x = podiumAt.x - back.x * distance;
    const z = podiumAt.z - back.z * distance;
    for (const sample of one.samples) {
      const d = Math.hypot(sample.x - x, sample.z - z);
      if (d < near) {
        near = d;
        best = sample.y;
      }
    }
    return best;
  }

  /** Project a teaching point on the road through the current camera. */
  projectRoad(s: number, d = 0) {
    const p = toWorld(this.track, s, d);
    this.camera.updateMatrixWorld();
    return projectSpotlight(
      this.camera,
      new Vector3(p.x, p.y + 0.05, p.z),
      this.canvas.getBoundingClientRect(),
    );
  }

  /**
   * A check aid: how big the podium stands on the screen now, in CSS pixels. A rider is measured
   * as a 1.8 m person on the box; `tile` is the shortest partner tile's height, when the wall has any.
   */
  podiumMetrics(): { riders: { place: number; px: number }[]; tile: number | null } | null {
    const podium = this.podium;
    if (!podium) return null;
    this.camera.updateMatrixWorld(true);
    const height = this.canvas.clientHeight;
    const group = podium.set.group;
    const riders = podium.entries.map((entry) => {
      const stand = podium.set.stand.get(entry.place) ?? new Vector3();
      const feet = group.localToWorld(stand.clone());
      const head = group.localToWorld(stand.clone().add(new Vector3(0, 1.8, 0)));
      return { place: entry.place, px: screenSpan(this.camera, feet, head, height) };
    });
    const tiles = (podium.set.tiles ?? []).map((tile) => {
      const low = group.localToWorld(tile.at.clone().add(new Vector3(0, -tile.height / 2, 0)));
      const high = group.localToWorld(tile.at.clone().add(new Vector3(0, tile.height / 2, 0)));
      return screenSpan(this.camera, low, high, height);
    });
    return { riders, tile: tiles.length > 0 ? Math.min(...tiles) : null };
  }

  /** Where each label's point on the ground falls on screen, after the frame is drawn. */
  private sendLabels(): void {
    const podium = this.podium;
    if (!podium?.sink) return;
    const points = podium.entries.map((entry) => {
      const stand = podium.set.stand.get(entry.place) ?? new Vector3();
      const world = podium.set.group.localToWorld(new Vector3(stand.x, 0, -1.3));
      world.project(this.camera);
      return { place: entry.place, x: (world.x + 1) / 2, y: (1 - world.y) / 2 };
    });
    const key = points.map((p) => `${p.x.toFixed(3)},${p.y.toFixed(3)}`).join('|');
    if (key === podium.lastLabels) return;
    podium.lastLabels = key;
    podium.sink(points);
  }

  /** Call when the canvas's CSS size changes. */
  resize(): void {
    const width = Math.max(1, this.canvas.clientWidth);
    const height = Math.max(1, this.canvas.clientHeight);
    const aspect = width / height;
    const heights = internalHeights(this.options.look?.res ?? null);
    const internalHeight = Math.min(height, aspect < 1 ? heights.portrait : heights.landscape);
    this.renderer.setPixelRatio(1);
    const picture = this.options.look?.picture;
    // The picture experiment: smooth scaling in place of hard pixels, and the screen's own pixels.
    this.canvas.style.imageRendering = picture?.smooth ? 'auto' : '';
    if (picture?.high) {
      const size = pictureSize(
        width,
        height,
        window.devicePixelRatio || 1,
        this.options.look?.phonePixels,
      );
      this.renderer.setSize(size.width, size.height, false);
    } else this.renderer.setSize(Math.round(internalHeight * aspect), internalHeight, false);
    this.camera.aspect = aspect;
    this.viewHeight = height;
    this.camera.updateProjectionMatrix();
  }

  /** The canvas's height in CSS px: a short landscape view is a phone on its side, with a rig of its own. */
  private viewHeight = Infinity;

  /**
   * Cinematic cameras: no player marker, no wake chevrons (the page hides the HUD itself). Set by
   * the page; the `?cam=` test cameras and the title flyby turn it on.
   */
  cinematic = false;
  /** The title flyby: a director picks the camera each frame from the bunch's own positions. */
  flyby = false;
  /** The fly camera (`?fly`): when set, the picture is taken from this pose and not from behind the player. */
  fly: FlyPose | null = null;
  /**
   * How far the camera has turned to look back down the course, 0 (the chase view) to 1. Set by the
   * page, which owns the key and the easing; the cinematic cameras ignore it.
   */
  lookBack = 0;
  private readonly flybyDirector = createFlybyDirector();
  private shownCinematic = false;

  render(view: FrameView): void {
    if (this.lost) return;
    const { track } = this;
    if (!this.podium && this.riders[0] && this.playerRider) {
      const player = this.playerRider.update(currentRacer(), track.course.id);
      if (player !== this.riders[0]) {
        this.riders[0] = player;
        this.scene.add(player.root);
        setCinematic(player, this.shownCinematic);
      }
    }
    const cinematic = this.cinematic || !!this.options.look?.cam;
    if (cinematic !== this.shownCinematic) {
      this.shownCinematic = cinematic;
      for (const actor of this.riders) setCinematic(actor, cinematic);
    }
    if (!this.podium)
      this.riders.forEach((actor, i) => {
        actor.root.visible = i < view.riders.length;
      });
    view.riders.forEach((r, i) => {
      const actor = this.riders[i];
      if (!actor || this.podium) return;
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
        // The cloth and the crowd take the road's direction from the camera: turned round, it points back down the road.
        const road = this.lookBack > 0.5 ? -1 : 1;
        setMotion(
          view.time,
          root.position.x,
          root.position.y,
          root.position.z,
          this.forward.x * road,
          this.forward.z * road,
        );
      }
    }
    if (lead) this.moments?.update(view.time, lead.s, this.camera);
    // The kilometre kite is put up for the last lap.
    const finalLap = !lead || onFinalLap(track, lead.s);
    for (const thing of this.finalLapOnly) thing.visible = finalLap;
    // Scenery that circles: a turn of the whole mesh, from the clock the pickups already use.
    for (const m of this.spinners) m.rotation.y = view.time * (m.userData.spin as number);

    this.showSurprise(view.surprise);

    // The cups: solid, ghosts while the cup rule keeps them from the player, an outline while away.
    const cupDt = Math.min(0.1, Math.max(0, view.time - this.cupClock));
    this.cupClock = view.time;
    // With every cup away there is nothing to say either way: the blend holds.
    const onRoad = view.cups.find((cup) => cup.kind !== 'respawning');
    if (onRoad) this.cupGhost = easeGhost(this.cupGhost, onRoad.kind === 'ghost', cupDt);
    this.pickups.forEach((pickup, i) => {
      const look = cupLook(view.cups[i] ?? { kind: 'solid', back: Infinity }, this.cupGhost);
      // A slow spin and a bob, so it reads as something to ride through.
      const turn = (this.cupTurns[i] ?? i) + cupDt * 2.4 * look.motion;
      this.cupTurns[i] = turn;
      showPickup(pickup, look, turn, Math.sin(view.time * 3 + i));
    });

    this.tutorialSight?.update(view.moto);
    if (this.moto && !this.podium) {
      seat(this.moto.root, track, view.moto.s, view.moto.d);
      this.moto.ref.rotation.y = view.moto.glare * this.motoTurn;
      const flash = view.moto.watching && Math.floor(view.time * 6) % 2 === 0;
      this.moto.beacon.color.setHex(
        view.ref
          ? refBeacon(view.ref.state)
          : flash
            ? 0xffffff
            : view.moto.watching
              ? PALETTE.beacon
              : 0x6b5a2a,
      );
    }

    const player = view.riders[0];
    this.refPaint.update(
      track,
      player?.s ?? 0,
      !!player && !this.podium && view.ref?.danger === true,
    );
    if (this.podium) this.renderPodium(view.time);
    else if (this.fly) {
      // The fly camera goes where it is put: the sky and the ridges still ride along with it.
      const look = flyTarget(this.fly);
      this.camera.position.set(this.fly.x, this.fly.y, this.fly.z);
      this.camera.lookAt(look.x, look.y, look.z);
      if (Math.abs(this.camera.fov - FLY_FOV) > 0.05) {
        this.camera.fov = FLY_FOV;
        this.camera.updateProjectionMatrix();
      }
      this.sky.position.copy(this.camera.position);
      this.setAtmosphere(track, locate(track, this.fly.x, this.fly.z).s);
      this.backdrop.position.set(this.fly.x, this.fly.y * 0.7, this.fly.z);
    } else if (player) {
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
          : lookBackPose(
              track,
              player.s,
              player.d,
              rigForAspect(this.camera.aspect, this.viewHeight),
              this.lookBack,
            );
      this.camera.position.set(pose.position.x, pose.position.y, pose.position.z);
      this.camera.lookAt(pose.target.x, pose.target.y, pose.target.z);
      // Speed opens the lens a little: the descent should feel faster than the climb.
      const fov = pose.fov + Math.min(9, Math.max(0, (view.speed - 18) * 0.6));
      if (Math.abs(this.camera.fov - fov) > 0.05) {
        this.camera.fov = fov;
        this.camera.updateProjectionMatrix();
      }
      this.sky.position.copy(this.camera.position);
      this.setAtmosphere(track, player.s);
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
      const sphere = tile.mesh.geometry.boundingSphere;
      if (!sphere) continue;
      // A mesh that has been moved (the vultures' ring) is culled where it stands, not at the origin.
      const centre = this.tileCentre.copy(sphere.center).add(tile.mesh.position);
      tile.mesh.visible =
        !fogHides(this.camera.position, this.forward, centre, sphere.radius) &&
        !(
          tile.reach !== undefined &&
          beyondReach(this.camera.position, centre, sphere.radius, tile.reach)
        );
    }
    this.camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(
      this.projView.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse),
    );
    this.chooseRiderModels();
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
    this.sendLabels();
    // Once a frame is on screen, a few milliseconds a frame go to the near models still to bake.
    if (this.framesDrawn === 1) enableMotion();
    const drawnAt = performance.now();
    const gap = this.lastDrawnAt === 0 ? 0 : drawnAt - this.lastDrawnAt;
    this.lastDrawnAt = drawnAt;
    if (this.framesDrawn++ > 0 && this.bakery) {
      if (bakesThisFrame(gap, this.bakeSkipped)) {
        this.bakeSkipped = 0;
        this.bakery.step(BAKE_SLICE_MS, this.camera.position, this.forward);
      } else this.bakeSkipped++;
      if (this.bakery.pending === 0) {
        this.bakeLongest = this.bakery.longestUnitMs;
        this.bakeLongestWas = this.bakery.longestWas;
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

  /**
   * Settles, for this frame's camera, which riders are drawn in full and which as far riders
   * (`riderLod.ts`). A far rider keeps its own draft chevrons on the road: only its body and bike
   * and its shadow move to the far pack. Only the round model has a far version. On the podium
   * everyone is drawn in full.
   */
  private chooseRiderModels(): void {
    const riders = this.riders;
    if (riders.length === 0 || !riders[0]?.dressed) return;
    const eye = this.camera.position;
    const distance = riders.map((a) => a.root.position.distanceTo(eye));
    const mode = this.podium ? 'near' : (this.options.look?.lod ?? 'auto');
    this.riderNear =
      mode === 'auto'
        ? nextNear(
            this.riderNear,
            riders.map((a, i) => {
              this.riderSight.set(a.root.position, sightRadius(this.riderNear[i] === true));
              this.riderSight.center.y += 1.2;
              return lodScore(
                a.root.visible ? (distance[i] as number) : Infinity,
                this.frustum.intersectsSphere(this.riderSight),
                i === 0,
              );
            }),
            nearCap(riders.length),
          )
        : riders.map(() => mode === 'near');
    const far: RiderActor[] = [];
    riders.forEach((actor, i) => {
      const near = this.riderNear[i] !== false;
      actor.lean.visible = near;
      if (!near && actor.root.visible) far.push(actor);
    });
    // With a far pack the shadows of all the riders are drawn in its one call; without, each near rider's own.
    const packed = far.length > 0 || this.farPack !== null;
    riders.forEach((actor, i) => (actor.shadow.visible = !packed && this.riderNear[i] !== false));
    if (!packed) return;
    if (!this.farPack) {
      this.farPack = new FarPack(
        riders.length,
        riderMaterial(styleAmount(this.options.look?.style ?? DEFAULT_STYLE)),
      );
      this.scene.add(this.farPack.mesh, this.farPack.shadows);
    }
    this.farPack.draw(far);
    this.farPack.shade(riders.filter((actor) => actor.root.visible));
  }

  /** Which model each rider was drawn with last frame, in roster order (the probe reads it). */
  get riderModels(): ('near' | 'far' | 'hidden')[] {
    return this.riders.map((actor, i) =>
      !actor.root.visible ? 'hidden' : this.riderNear[i] === false ? 'far' : 'near',
    );
  }

  /** The same atmosphere follows either the rider or the inspection camera. */
  private setAtmosphere(track: Track, s: number): void {
    const air = atmosphereAt(track.course, s);
    const fog = this.scene.fog as Fog;
    fog.color.setHex(air.color);
    fog.near = air.near;
    fog.far = air.far;
    this.sun.intensity = SUN.intensity * air.sun;
    this.setBackdrop(
      hillsShare(this.zones, s),
      air.coast,
      track.course.id === 'pescadero' ? toWorld(track, 2500, 0).heading - Math.PI / 2 : undefined,
    );
  }

  /** Cache the horizon in small steps; only the seaward half lowers into a flat blue horizon. */
  private setBackdrop(share: number, sea = 0, bearing?: number): void {
    const step = Math.round(share * 16);
    const coast = Math.round(sea * 32);
    const key = `${step}|${coast}|${bearing ?? ''}`;
    if (key === this.backdropStep) return;
    this.backdropStep = key;
    const mesh = this.backdrop.children[0] as Mesh;
    mesh.geometry.dispose();
    mesh.geometry = backdropGeometry(
      step / 16,
      bearing === undefined ? undefined : { amount: coast / 32, bearing },
    );
  }

  dispose(): void {
    this.playerRider?.dispose();
    this.refPaint.dispose();
    this.renderer.dispose();
  }
}
