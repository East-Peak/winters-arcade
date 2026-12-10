import {
  Box3,
  BoxGeometry,
  MeshBasicMaterial,
  Color,
  DirectionalLight,
  GridHelper,
  HemisphereLight,
  Mesh,
  MeshLambertMaterial,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  Vector3,
  WebGLRenderer,
  type Group,
} from 'three';
import {
  arrangeSheetModel,
  buildRaceSheet,
  buildSheetModel,
  faceSheetCamera,
  measureModel,
} from './modelSheetModels';
import {
  frameModel,
  raceSheetCamera,
  MODEL_CAMERAS,
  MODEL_ENTRIES,
  viewsFor,
  type ModelEntry,
} from './modelSheetPlan';
import { ACTOR_SCALE } from './actors';
import { BIKE, ROUND_SCALE, rigFor } from './riderRound';
import { DEFAULT_STYLE } from './look';

/** A frozen inspection scene. No race, audio, HUD, title, RAF loop, or model geometry edits. */
export function startModelSheet(): void {
  document.body.replaceChildren();
  document.body.style.cssText = 'margin:0;overflow:hidden;background:#888';
  const renderer = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(1400, 1000);
  renderer.domElement.style.cssText = 'display:block;width:1400px;height:1000px';
  document.body.append(renderer.domElement);
  const label = document.createElement('div');
  label.style.cssText =
    'position:fixed;top:18px;left:22px;font:20px monospace;color:#111;background:#ddd;padding:8px';
  document.body.append(label);
  const ruler = document.createElement('div');
  ruler.style.cssText =
    'position:fixed;left:32px;bottom:28px;border-bottom:5px solid #111;height:28px;color:#111;font:18px monospace;white-space:nowrap';
  ruler.textContent = '1.0 m (camera-plane scale)';
  document.body.append(ruler);
  const scene = new Scene();
  scene.background = new Color(0x888888);
  scene.add(new HemisphereLight(0xffffff, 0xbcbcbc, 2));
  for (const [x, z] of [
    [3, 4],
    [-3, -4],
  ]) {
    const light = new DirectionalLight(0xffffff, 1.1);
    light.position.set(x!, 5, z!);
    scene.add(light);
  }
  const floor = new Mesh(new PlaneGeometry(200, 200), new MeshLambertMaterial({ color: 0x888888 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.001;
  scene.add(floor);
  const grid = new GridHelper(20, 200, 0x555555, 0x737373);
  grid.position.y = 0.001;
  scene.add(grid);
  const camera = new OrthographicCamera();
  // A labeled overhead reference inset keeps a ground grid and a true ground-plane 1 m bar
  // visible even when a closeup's main camera cannot see the ground below the part.
  const reference = new Scene();
  reference.background = new Color(0xaaaaaa);
  reference.add(new GridHelper(1.4, 14, 0x555555, 0x777777));
  const bar = new Mesh(new BoxGeometry(1, 0.01, 0.025), new MeshBasicMaterial({ color: 0x111111 }));
  bar.position.set(0, 0.01, 0.35);
  reference.add(bar);
  const overhead = new OrthographicCamera(-0.7, 0.7, 0.5, -0.5, 0.1, 10);
  overhead.position.set(0, 3, 0);
  overhead.up.set(0, 0, -1);
  overhead.lookAt(0, 0, 0);
  const referenceLabel = document.createElement('div');
  referenceLabel.style.cssText =
    'position:fixed;right:20px;bottom:20px;width:280px;font:14px monospace;color:#111;background:#aaa;text-align:center';
  referenceLabel.textContent = '1.0 m • grid 0.1 m — reference inset';
  document.body.append(referenceLabel);
  let model: Group | undefined;
  let current: ModelEntry | undefined;
  let currentRace = false;
  let bounds = new Box3();
  const rig = rigFor(DEFAULT_STYLE);
  const bikeScale = ACTOR_SCALE * ROUND_SCALE * rig.grow * rig.bike;
  const close = (id: string) => {
    const points: Record<
      string,
      { center: number[]; size: number[]; direction: [number, number, number] }
    > = {
      'hip-profile': { center: [0, 1.18, 0.14], size: [0.55, 0.65, 0.75], direction: [1, 0.04, 0] },
      'hands-left': { center: [0, 0.9, -0.43], size: [0.48, 0.28, 0.34], direction: [-1, 0.5, -1] },
      'hands-right': { center: [0, 0.9, -0.43], size: [0.48, 0.28, 0.34], direction: [1, 0.5, -1] },
      drivetrain: { center: [0.05, 0.28, 0.28], size: [0.35, 0.46, 0.75], direction: [1, 0.12, 0] },
      cockpit: {
        center: [0, BIKE.hood[0], BIKE.hood[1]],
        size: [0.65, 0.5, 0.5],
        direction: [0.8, 0.6, -1],
      },
      'fork-head-tube': {
        center: [0, 0.74, -0.35],
        size: [0.4, 0.42, 0.45],
        direction: [1, 0.15, -0.65],
      },
      'saddle-hips-low': {
        center: [0, 1.01, 0.29],
        size: [0.65, 0.45, 0.5],
        direction: [0.9, -1.15, 2.6],
      },
    };
    const p = points[id];
    if (!p) return null;
    return {
      box: new Box3().setFromCenterAndSize(
        new Vector3(...p.center).multiplyScalar(bikeScale),
        new Vector3(...p.size).multiplyScalar(bikeScale),
      ),
      direction: p.direction,
    };
  };
  const show = (id: string, view: string) => {
    const entry = MODEL_ENTRIES.find((m) => m.id === id);
    if (!entry) throw new Error(`Unknown model ${id}`);
    if (!viewsFor(entry).includes(view)) throw new Error(`Unknown view ${view}`);
    const race = view === 'race-camera';
    if (current !== entry || currentRace !== race) {
      if (model) {
        scene.remove(model);
        model.traverse((node) => {
          if (node instanceof Mesh) node.geometry.dispose();
        });
      }
      model = race ? buildRaceSheet(entry) : buildSheetModel(entry);
      scene.add(model);
      bounds = measureModel(model).bounds;
      current = entry;
      currentRace = race;
    }
    if (!race) arrangeSheetModel(model!, entry, view);
    bounds = measureModel(model!).bounds;
    const detail = close(view);
    const base = MODEL_CAMERAS.find((c) => c.id === view);
    const fit = frameModel(
      detail?.box ?? bounds,
      detail?.direction ?? base?.direction ?? [0, 1, 1],
      1100 / 850,
    );
    camera.position.copy(fit.position);
    camera.up.copy(fit.up);
    camera.lookAt(fit.target);
    camera.left = -fit.halfHeight * (1100 / 850);
    camera.right = fit.halfHeight * (1100 / 850);
    camera.top = fit.halfHeight;
    camera.bottom = -fit.halfHeight;
    camera.near = 0.01;
    camera.far = fit.far;
    camera.updateProjectionMatrix();
    label.textContent = `${entry.id} / ${view} — world meters${entry.part === 'concreteBridge' ? ' (parapets; contextual slab)' : ''}`;
    // Orthographic: a camera-parallel 1 m segment has this exact projected length at every depth.
    const unit = fit.halfHeight < 0.5 ? 0.1 : 1;
    ruler.textContent = `${unit.toFixed(1)} m (camera-plane scale)`;
    ruler.style.width = `${(unit * 850) / (2 * fit.halfHeight)}px`;
    renderer.setScissorTest(false);
    renderer.setClearColor(0x888888);
    renderer.clear();
    // Reserve a sidebar and footer so labels and the reference never cover the model.
    renderer.setViewport(0, 100, 1100, 850);
    renderer.setScissor(0, 100, 1100, 850);
    renderer.setScissorTest(true);
    const shownCamera = race ? raceSheetCamera(1100 / 850) : camera;
    if (race) {
      label.textContent = `${entry.id} / race-camera — 5, 15, 30 m ahead of player; 50° FOV`;
      ruler.textContent = 'Perspective • production world scale';
      ruler.style.width = 'auto';
    }
    faceSheetCamera(model!, shownCamera);
    renderer.render(scene, shownCamera);
    renderer.setScissor(1100, 48, 280, 200);
    renderer.setViewport(1100, 48, 280, 200);
    renderer.setScissorTest(true);
    renderer.render(reference, overhead);
    renderer.setScissorTest(false);
    return { ...measureModel(model!), bounds: undefined };
  };
  Object.assign(window, {
    __modelSheet: { entries: MODEL_ENTRIES.map((m) => ({ id: m.id, views: viewsFor(m) })), show },
  });
  show(MODEL_ENTRIES[0]!.id, viewsFor(MODEL_ENTRIES[0]!)[0]!);
}
