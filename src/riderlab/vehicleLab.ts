import {
  CircleGeometry,
  Color,
  Float32BufferAttribute,
  DirectionalLight,
  HemisphereLight,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  PerspectiveCamera,
  Vector3,
  Scene,
  WebGLRenderer,
} from 'three';
import { createRoundMoto } from '../render/motoRound';
import { PALETTE } from '../render/palette';
import { DEFAULT_STYLE } from '../render/look';
import { trafficMaterial } from '../render/trafficMaterial';
import { BODY_COLORS, VEHICLE_SCALE } from '../render/traffic';
import { KINDS, SIZES, vehicleGeometry, vehicleShape, type VehicleKind } from '../render/vehicles';

/**
 * The vehicle viewer (?vehiclelab&who=sedan&yaw=35&pitch=12&dist=9&paint=2): one vehicle, or
 * the referee's moto at its game scale, in the rider lab's light, for the look-development sheets.
 * `who=row` stands the moto and the four vehicles side by side. Dev-only.
 */
declare global {
  interface Window {
    __vlab?: { frames: number };
  }
}

export function startVehicleLab(): void {
  const params = new URLSearchParams(location.search);
  const num = (k: string, d: number): number => (params.has(k) ? Number(params.get(k)) : d);
  const who = params.get('who') ?? 'sedan';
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
  const field = new Mesh(
    new CircleGeometry(80, 24),
    new MeshLambertMaterial({ color: PALETTE.grassGold }),
  );
  field.rotation.x = -Math.PI / 2;
  const road = new Mesh(
    new CircleGeometry(30, 32),
    new MeshLambertMaterial({ color: PALETTE.asphalt }),
  );
  road.rotation.x = -Math.PI / 2;
  road.position.y = 0.01;
  scene.add(field, road);

  const placed: { x: number; h: number; len: number }[] = [];
  const addVehicle = (kind: VehicleKind, x: number, paint: number, loaded: boolean): void => {
    let geometry = vehicleGeometry(kind, loaded);
    const only = params.get('only');
    if (only === 'body' || only === 'detail') {
      const shape = vehicleShape(kind, loaded);
      geometry = (only === 'body' ? shape.body : shape.detail).build();
      const n = geometry.getAttribute('position').count;
      geometry.setAttribute(
        'tint',
        new Float32BufferAttribute(new Array(n).fill(only === 'body' ? 1 : 0), 1),
      );
    }
    const mesh = new InstancedMesh(geometry, trafficMaterial(), 1);
    mesh.setColorAt(0, new Color(BODY_COLORS[paint % BODY_COLORS.length]));
    mesh.setMatrixAt(
      0,
      new Matrix4().makeTranslation(x, 0, 0).scale(new Vector3().setScalar(VEHICLE_SCALE)),
    );
    mesh.frustumCulled = false;
    scene.add(mesh);
    placed.push({
      x,
      h: SIZES[kind].height * VEHICLE_SCALE,
      len: SIZES[kind].length * VEHICLE_SCALE,
    });
  };
  const addMoto = (x: number): void => {
    const moto = createRoundMoto(DEFAULT_STYLE);
    moto.root.rotation.y = -Math.PI / 2;
    moto.root.position.x = x;
    scene.add(moto.root);
    placed.push({ x, h: 2.4, len: 3.9 });
  };
  const paint = num('paint', 2);
  const loaded = params.has('load');
  if (who === 'moto') addMoto(0);
  else if (who === 'row') {
    addMoto(-20);
    [-10, 4, 18, 36].forEach((x, i) => addVehicle(KINDS[i]!, x, paint + i, loaded));
  } else addVehicle(who as VehicleKind, 0, paint, loaded);

  const camera = new PerspectiveCamera(num('fov', 38), 1, 0.05, 400);
  const yaw = (num('yaw', 35) * Math.PI) / 180;
  const pitch = (num('pitch', 12) * Math.PI) / 180;
  // Distances are in metres at life size: a vehicle is drawn VEHICLE_SCALE times that (`abs` for metres as given).
  const fit = params.has('abs') || who === 'moto' ? 1 : VEHICLE_SCALE;
  const dist = num('dist', 9) * fit;
  const first = placed[0]!;
  const tx = num('tx', first.x);
  const ty = params.has('ty') ? Number(params.get('ty')) * fit : first.h * 0.4;
  const render = (): void => {
    const size = Math.min(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(1);
    renderer.setSize(num('res', size), num('res', size), false);
    camera.aspect = 1;
    camera.position.set(
      tx + dist * Math.cos(pitch) * Math.cos(yaw),
      ty + dist * Math.sin(pitch),
      dist * Math.cos(pitch) * Math.sin(yaw),
    );
    camera.lookAt(tx, ty, 0);
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
    window.__vlab = { frames: (window.__vlab?.frames ?? 0) + 1 };
  };
  const loop = (): void => {
    render();
    requestAnimationFrame(loop);
  };
  loop();
}
