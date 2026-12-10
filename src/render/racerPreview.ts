import {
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

export function createRacerPreview(canvas: HTMLCanvasElement) {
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
      phase += Math.min(0.1, last ? (time - last) / 1000 : 0);
      last = time;
      if (owned) {
        const actor = owned.actor;
        actor.pedal?.(phase * 3);
        // Rear uses the race camera's viewing elevation, zoomed to inspect the rider.
        const rig = rigForAspect(window.innerWidth / window.innerHeight, window.innerHeight);
        const targetY = 1.1;
        const distance = 5.8 / Math.min(1, camera.aspect);
        const yaw = rear ? 0 : Math.PI * 0.78 + Math.sin(phase * 0.3) * 0.28;
        const elevation = rear ? Math.atan2(rig.height - targetY, rig.back) : 0.16;
        camera.position.set(
          Math.sin(yaw) * distance,
          targetY + Math.tan(elevation) * distance,
          Math.cos(yaw) * distance,
        );
        camera.lookAt(0, targetY, 0);
        actor.faceCamera?.(camera);
      }
      renderer.render(scene, camera);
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
