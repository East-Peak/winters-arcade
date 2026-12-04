import {
  Color,
  CircleGeometry,
  DirectionalLight,
  HemisphereLight,
  Material,
  Mesh,
  MeshLambertMaterial,
  OrthographicCamera,
  PerspectiveCamera,
  Vector3,
  Scene,
  WebGLRenderer,
  type Object3D,
} from 'three';
import { createRider, type MotoActor, type RiderActor } from '../render/actors';
import { createRoundMoto } from '../render/motoRound';
import { BIKE } from '../render/riderRound';
import { PALETTE as PAL } from '../render/palette';
import { PALETTE, KITS } from '../render/palette';
import { poseRider } from '../render/riderPose';
import {
  advanceCrank,
  clampOrbit,
  frameHeightPx,
  nextKit,
  orbitPosition,
  parseLab,
  POSES,
  riderView,
  stepCrank,
  STYLE_PRESETS,
  raceView,
  type FrameHeight,
  type LabModel,
  type LabState,
} from './labState';

/** The rider design viewer: one rider on its bike, large, to orbit, scrub and pose. Dev-only (?riderlab). */

const SPIN_SPEED = 0.5;

declare global {
  interface Window {
    __riderlab?: {
      state: LabState;
      set: (patch: Partial<LabState>) => void;
      frames: number;
      project?: (x: number, y: number, z: number) => { x: number; y: number };
      dims?: () => Record<string, unknown> | null;
    };
  }
}

function dispose(root: Object3D): void {
  root.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    node.geometry.dispose();
    const materials: Material[] = Array.isArray(node.material) ? node.material : [node.material];
    for (const m of materials) {
      (m as MeshLambertMaterial).map?.dispose();
      m.dispose();
    }
  });
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

export function startRiderLab(): void {
  if (new URLSearchParams(location.search).has('cast')) {
    void import('./cast').then((m) => m.startCastLab());
    return;
  }
  if (new URLSearchParams(location.search).has('people')) {
    void import('./people').then((m) => m.startPeopleLab());
    return;
  }
  const state = parseLab(new URLSearchParams(location.search));
  const stage = document.getElementById('stage');
  if (stage) stage.hidden = true;
  document.body.style.cssText = 'margin:0;background:#15141a;overflow:hidden;height:100vh';

  const canvas = el('canvas');
  canvas.style.cssText =
    'position:fixed;inset:0;width:100%;height:100%;image-rendering:pixelated;touch-action:none;cursor:grab';
  document.body.append(canvas);

  const renderer = new WebGLRenderer({ canvas, antialias: false });
  const scene = new Scene();
  scene.background = new Color(PALETTE.skyHorizon);
  scene.add(new HemisphereLight(0xfff4d6, 0xa67c3c, 1.5));
  const sun = new DirectionalLight(PALETTE.sun, 2.1);
  sun.position.set(0.45, 1, 0.35);
  scene.add(sun);
  const field = new Mesh(
    new CircleGeometry(60, 24),
    new MeshLambertMaterial({ color: PALETTE.grassGold }),
  );
  field.rotation.x = -Math.PI / 2;
  const road = new Mesh(
    new CircleGeometry(3.2, 32),
    new MeshLambertMaterial({ color: PALETTE.asphalt }),
  );
  road.rotation.x = -Math.PI / 2;
  road.position.y = 0.01;
  scene.add(field, road);
  const camera = new PerspectiveCamera(38, 1, 0.05, 200);
  const orthoCamera = new OrthographicCamera(-1, 1, 1, -1, 0.05, 200);

  let actor: RiderActor | null = null;
  let moto: MotoActor | null = null;
  let builtFor = '';
  const rebuild = (): void => {
    const key = `${state.model}/${state.kit}/${state.style}`;
    if (key === builtFor) return;
    builtFor = key;
    for (const old of [actor?.root, moto?.root]) {
      if (!old) continue;
      scene.remove(old);
      dispose(old);
    }
    actor = null;
    moto = null;
    if (state.model === 'moto') {
      moto = createRoundMoto(state.style);
      scene.add(moto.root);
    } else {
      actor = createRider(state.kit, false, state.model, state.style);
      scene.add(actor.root);
    }
  };

  const resize = (): void => {
    const h = frameHeightPx(state.height, canvas.clientHeight);
    const aspect = canvas.clientWidth / Math.max(1, canvas.clientHeight);
    renderer.setPixelRatio(1);
    renderer.setSize(Math.round(h * aspect), h, false);
    camera.aspect = aspect;
    camera.fov = state.fov;
    camera.updateProjectionMatrix();
    const half = (state.ortho || 2) / 2;
    orthoCamera.left = -half * aspect;
    orthoCamera.right = half * aspect;
    orthoCamera.top = half;
    orthoCamera.bottom = -half;
    orthoCamera.updateProjectionMatrix();
  };
  window.addEventListener('resize', resize);

  // --- the panel
  const panel = el('div');
  panel.style.cssText =
    'position:fixed;top:8px;left:8px;max-width:calc(100vw - 16px);padding:8px 10px;background:rgba(21,20,26,.86);color:#f4efe4;font:12px/1.4 system-ui,sans-serif;border-radius:6px;display:flex;flex-direction:column;gap:6px;max-height:calc(100vh - 16px);overflow:auto';
  const buttons = new Map<string, HTMLButtonElement>();
  const group = (label: string, items: { id: string; text: string; on: () => void }[]): void => {
    const row = el('div');
    row.style.cssText = 'display:flex;flex-wrap:wrap;gap:4px;align-items:center';
    row.append(el('span', { textContent: label }));
    row.lastElementChild!.setAttribute('style', 'min-width:52px;opacity:.7');
    for (const item of items) {
      const b = el('button', { textContent: item.text, type: 'button' });
      b.style.cssText =
        'font:inherit;padding:3px 7px;border-radius:4px;border:1px solid #666;background:#2b2a33;color:inherit;cursor:pointer';
      b.addEventListener('click', () => {
        item.on();
        refresh();
      });
      buttons.set(item.id, b);
      row.append(b);
    }
    panel.append(row);
  };
  const models: [LabModel, string][] = [
    ['default', 'default'],
    ['fine', 'fine'],
    ['round', 'round'],
    ['moto', 'Moto ref'],
  ];
  group(
    'Model',
    models.map(([m, text]) => ({ id: `model:${m}`, text, on: () => (state.model = m) })),
  );
  group('Style', [
    ...STYLE_PRESETS.map((p) => ({
      id: `style:${p.style}`,
      text: `${p.label} ${p.style}`,
      on: () => {
        state.style = p.style;
        styleSlider.input.value = String(p.style);
      },
    })),
    {
      id: 'raceview',
      text: 'race view',
      on: () => {
        Object.assign(state, raceView(), { height: '540' as FrameHeight });
        resize();
      },
    },
  ]);
  const heights: [FrameHeight, string][] = [
    ['default', 'old (360)'],
    ['540', '540'],
    ['720', '720'],
    ['full', 'full'],
  ];
  group(
    'Frame',
    heights.map(([h, text]) => ({
      id: `height:${h}`,
      text,
      on: () => {
        state.height = h;
        resize();
      },
    })),
  );
  group(
    'Pose',
    POSES.map((p) => ({
      id: `pose:${p.id}`,
      text: p.label,
      on: () => {
        state.pose = p.id;
        if (p.crank !== undefined) {
          state.playing = false;
          state.crank = p.crank;
        }
      },
    })),
  );
  group('Kit', [
    { id: 'kit', text: 'next kit', on: () => (state.kit = nextKit(state.kit)) },
    { id: 'wake', text: 'wake', on: () => (state.wake = !state.wake) },
    { id: 'spin', text: 'spin', on: () => (state.spin = !state.spin) },
  ]);
  group('Pedal', [
    { id: 'play', text: 'play', on: () => (state.playing = !state.playing) },
    {
      id: 'back',
      text: '-15°',
      on: () => ((state.playing = false), (state.crank = stepCrank(state.crank, -15))),
    },
    {
      id: 'fwd',
      text: '+15°',
      on: () => ((state.playing = false), (state.crank = stepCrank(state.crank, 15))),
    },
  ]);
  const slider = (
    label: string,
    min: number,
    max: number,
    step: number,
    get: () => number,
    set: (v: number) => void,
  ) => {
    const input = el('input', {
      type: 'range',
      min: String(min),
      max: String(max),
      step: String(step),
    });
    input.style.cssText = 'width:150px';
    input.addEventListener('input', () => {
      set(Number(input.value));
      refresh(input);
    });
    const text = el('span');
    const row = el('div', {}, el('span', { textContent: label }), input, text);
    row.style.cssText = 'display:flex;gap:6px;align-items:center';
    (row.firstElementChild as HTMLElement).style.cssText = 'min-width:52px;opacity:.7';
    panel.append(row);
    return { input, text, get };
  };
  const crankSlider = slider(
    'Crank',
    0,
    359,
    1,
    () => (state.crank * 180) / Math.PI,
    (v) => {
      state.playing = false;
      state.crank = stepCrank(0, v);
    },
  );
  const cadenceSlider = slider(
    'Cadence',
    0,
    3,
    0.1,
    () => state.cadence,
    (v) => (state.cadence = v),
  );
  const styleSlider = slider(
    'Style',
    0,
    1,
    0.05,
    () => state.style,
    (v) => {
      state.style = v;
    },
  );
  const note = el('div', { textContent: 'drag: orbit  wheel/pinch: zoom' });
  note.style.opacity = '.55';
  panel.append(note);
  // A collapse button: the panel is a corner header until it is wanted.
  const fold = el('button', { textContent: 'hide controls', type: 'button' });
  fold.style.cssText =
    'font:inherit;padding:3px 7px;border-radius:4px;border:1px solid #666;background:#2b2a33;color:inherit;cursor:pointer;align-self:flex-start';
  fold.addEventListener('click', () => {
    const hidden = panel.dataset.folded !== 'true';
    panel.dataset.folded = String(hidden);
    for (const child of Array.from(panel.children)) {
      if (child !== fold) (child as HTMLElement).hidden = hidden;
    }
    fold.textContent = hidden ? 'controls' : 'hide controls';
  });
  panel.prepend(fold);
  document.body.append(panel);

  const refresh = (except?: HTMLElement): void => {
    for (const [id, b] of buttons) {
      const [kind, value] = id.split(':');
      const on =
        (kind === 'model' && state.model === value) ||
        (kind === 'style' && Math.abs(state.style - Number(value)) < 1e-6) ||
        (kind === 'height' && state.height === value) ||
        (kind === 'pose' && state.pose === value) ||
        (id === 'play' && state.playing) ||
        (id === 'spin' && state.spin) ||
        (id === 'wake' && state.wake);
      b.style.background = on ? '#f7c81e' : '#2b2a33';
      b.style.color = on ? '#1d1b22' : 'inherit';
    }
    buttons.get('kit')!.textContent = `kit ${state.kit + 1}/${KITS.length}`;
    if (except !== crankSlider.input)
      crankSlider.input.value = String(Math.round(crankSlider.get()));
    crankSlider.text.textContent = `${Math.round(crankSlider.get())}°`;
    cadenceSlider.input.value = String(state.cadence);
    cadenceSlider.text.textContent = `${state.cadence.toFixed(1)} rev/s`;
    styleSlider.input.value = String(state.style);
    styleSlider.text.textContent = state.style.toFixed(2);
    rebuild();
  };

  // --- orbit: drag, wheel, pinch
  const pointers = new Map<number, { x: number; y: number }>();
  let pinch = 0;
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    canvas.style.cursor = 'grabbing';
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinch = Math.hypot(a!.x - b!.x, a!.y - b!.y);
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    const was = pointers.get(e.pointerId);
    if (!was) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) {
      Object.assign(
        state,
        clampOrbit({
          yaw: state.yaw - (e.clientX - was.x) * 0.008,
          pitch: state.pitch + (e.clientY - was.y) * 0.006,
          distance: state.distance,
        }),
      );
    } else if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a!.x - b!.x, a!.y - b!.y);
      if (pinch > 0) {
        Object.assign(
          state,
          clampOrbit({
            yaw: state.yaw,
            pitch: state.pitch,
            distance: (state.distance * pinch) / d,
          }),
        );
      }
      pinch = d;
    }
  });
  const release = (e: PointerEvent): void => {
    pointers.delete(e.pointerId);
    if (pointers.size === 0) canvas.style.cursor = 'grab';
    pinch = 0;
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      Object.assign(
        state,
        clampOrbit({
          yaw: state.yaw,
          pitch: state.pitch,
          distance: state.distance * Math.exp(e.deltaY * 0.001),
        }),
      );
    },
    { passive: false },
  );

  const api = {
    state,
    frames: 0,
    set: (patch: Partial<LabState>): void => {
      Object.assign(state, patch);
      Object.assign(state, clampOrbit(state));
      resize();
      refresh();
    },
  };
  // For the annotated drawings: where a point lands on screen, and the pose's joints in lean space.
  Object.assign(api, {
    project: (x: number, y: number, z: number): { x: number; y: number } => {
      const active = state.ortho > 0 ? orthoCamera : camera;
      active.updateMatrixWorld(true);
      const v = new Vector3(x, y, z).project(active);
      return {
        x: ((v.x + 1) / 2) * canvas.clientWidth,
        y: ((1 - v.y) / 2) * canvas.clientHeight,
      };
    },
    dims: () => {
      if (!actor?.joints || !actor.rig) return null;
      actor.root.updateMatrixWorld(true);
      const lean = actor.lean;
      const at = (o: Object3D): number[] => {
        const w = lean.worldToLocal(o.getWorldPosition(new Vector3()));
        return [w.y, w.z];
      };
      const links = actor.joints.links();
      const shoulder = links.find((l) => l.name === 'right shoulder')!.a;
      return {
        scale: lean.scale.x,
        hip: at(actor.legs[1].parent!),
        knee: at(actor.joints.knees[1]),
        ankle: at(actor.joints.ankles[1]),
        shoulder: [shoulder.y, shoulder.z],
        elbow: at(actor.joints.hands[1].parent!),
        hand: at(actor.joints.hands[1]),
        head: at(actor.torso.getObjectByName('head')!.parent!),
        thigh: actor.rig.thigh,
        shin: actor.rig.shin,
        bike: {
          wheelRadius: BIKE.wheelRadius,
          rearAxle: [...BIKE.rearAxle],
          frontAxle: [...BIKE.frontAxle],
          bottomBracket: [...BIKE.bottomBracket],
          seatTubeTop: [...BIKE.seatTubeTop],
          headTubeTop: [...BIKE.headTubeTop],
          headTubeBottom: [...BIKE.headTubeBottom],
          steererTop: [...BIKE.steererTop],
          barClamp: [...BIKE.barClamp],
          saddleTop: [...BIKE.saddleTop],
          hood: [...BIKE.hood],
          dropGrip: [...BIKE.dropGrip],
        },
      };
    },
  });
  window.__riderlab = api as typeof api & NonNullable<Window['__riderlab']>;

  resize();
  refresh();
  let last = performance.now();
  let time = 0;
  const frame = (now: number): void => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    time += dt;
    if (state.spin) state.yaw += SPIN_SPEED * dt;
    if (state.playing) {
      state.crank = advanceCrank(state.crank, state.cadence, dt);
      crankSlider.input.value = String(Math.round(crankSlider.get()));
      crankSlider.text.textContent = `${Math.round(crankSlider.get())}°`;
    }
    rebuild();
    if (actor) {
      poseRider(actor, riderView(state), time, 0);
      for (const part of actor.joints?.riderParts ?? []) part.visible = !state.bare;
      actor.faceCamera?.(state.ortho > 0 ? orthoCamera : camera);
    }
    if (moto) {
      // The ref turns to glare and the beacon flashes, as in the race.
      moto.ref.rotation.y = Math.sin(time * 0.8) * 1.2;
      const flash = Math.floor(time * 6) % 2 === 0;
      moto.beacon.color.setHex(flash ? 0xffffff : PAL.beacon);
    }
    const p = orbitPosition(state, state.target);
    const active = state.ortho > 0 ? orthoCamera : camera;
    active.position.set(p[0], p[1], p[2]);
    active.lookAt(state.target[0], state.target[1], state.target[2]);
    renderer.render(scene, active);
    api.frames++;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
