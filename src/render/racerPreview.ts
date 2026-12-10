import {
  Box3,
  Mesh,
  Vector3,
  Color,
  DirectionalLight,
  HemisphereLight,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
} from 'three';
import { HEMISPHERE, SUN } from './lighting';
import { createOwnedRider } from './ownedRider';
import { dressRacer, type Racer } from './playerAppearance';
import { rigForAspect } from './camera';

export function createRacerPreview(canvas: HTMLCanvasElement, frozen = false) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: false });
  let observer: ResizeObserver | undefined;
  try {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    const scene = new Scene();
    scene.background = new Color(0x34313b);
    scene.add(new HemisphereLight(HEMISPHERE.sky, HEMISPHERE.ground, HEMISPHERE.intensity));
    const sun = new DirectionalLight(SUN.color, SUN.intensity);
    sun.position.set(...SUN.direction);
    scene.add(sun);
    const camera = new PerspectiveCamera(35, 1, 0.1, 60);
    const bounds = new Box3();
    const center = new Vector3();
    const corner = new Vector3();
    let owned: ReturnType<typeof createOwnedRider> | undefined;
    let rear = false,
      closed = false,
      frame = 0,
      phase = 0,
      last = 0;
    const resize = (): void => {
      const width = Math.max(1, canvas.clientWidth),
        height = Math.max(1, canvas.clientHeight);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();
    const draw = (time: number): void => {
      if (closed) return;
      if (!frozen) phase += Math.min(0.1, last ? (time - last) / 1000 : 0);
      last = time;
      if (owned) {
        const actor = owned.actor;
        actor.pedal?.(phase * 3);
        // Fit the visible bike/rider, including its current pedal pose, into the canvas.
        actor.root.updateMatrixWorld(true);
        bounds.makeEmpty();
        actor.root.traverseVisible((node) => {
          if (node instanceof Mesh) bounds.expandByObject(node);
        });
        bounds.getCenter(center);
        const rig = rigForAspect(window.innerWidth / window.innerHeight, window.innerHeight);
        const yaw = rear ? 0 : Math.PI * 0.78 + Math.sin(phase * 0.3) * 0.28;
        // Preserve the race camera's sightline to the rider, but move closer for inspection.
        const elevation = rear ? Math.atan2(rig.height - center.y, rig.back) : 0.16;
        const direction = new Vector3(
          Math.sin(yaw) * Math.cos(elevation),
          Math.sin(elevation),
          Math.cos(yaw) * Math.cos(elevation),
        );
        camera.position.copy(center).add(direction);
        camera.lookAt(center);
        const inverse = camera.quaternion.clone().invert();
        const tanY = Math.tan((camera.fov * Math.PI) / 360);
        const tanX = tanY * camera.aspect;
        let distance = 0;
        for (const x of [bounds.min.x, bounds.max.x])
          for (const y of [bounds.min.y, bounds.max.y])
            for (const z of [bounds.min.z, bounds.max.z]) {
              corner.set(x, y, z).sub(center).applyQuaternion(inverse);
              distance = Math.max(
                distance,
                corner.z + (Math.abs(corner.x) * 1.12) / tanX,
                corner.z + (Math.abs(corner.y) * 1.12) / tanY,
              );
            }
        camera.position.copy(center).addScaledVector(direction, distance);
        actor.faceCamera?.(camera);
      }
      renderer.render(scene, camera);
      if (owned) canvas.dataset['drawn'] = '1';
      canvas.dataset['calls'] = String(renderer.info.render.calls);
      canvas.dataset['triangles'] = String(renderer.info.render.triangles);
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return {
      update(racer: Racer): void {
        if (closed) return;
        const { kit, appearance } = dressRacer(racer, 'preview');
        const next = createOwnedRider(kit, false, 'round', 'toy', appearance);
        next.actor.wake.visible = false;
        owned?.dispose();
        owned = next;
        scene.add(next.actor.root);
      },
      view(view: 'front' | 'rear'): void {
        rear = view === 'rear';
      },
      dispose(): void {
        if (closed) return;
        closed = true;
        cancelAnimationFrame(frame);
        observer?.disconnect();
        owned?.dispose();
        renderer.dispose();
        renderer.forceContextLoss();
        scene.clear();
      },
    };
  } catch (error) {
    observer?.disconnect();
    renderer.dispose();
    renderer.forceContextLoss();
    throw error;
  }
}
