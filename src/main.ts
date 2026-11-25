import {
  BoxGeometry,
  Color,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
} from 'three';

const renderer = new WebGLRenderer({ antialias: false });
renderer.setClearColor(new Color(0x87b8e8));
document.body.appendChild(renderer.domElement);

const scene = new Scene();
const camera = new PerspectiveCamera(60, 1, 0.1, 100);
camera.position.z = 3;

const box = new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial({ color: 0xe8743b }));
scene.add(box);

function resize(): void {
  const { innerWidth: w, innerHeight: h } = window;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

renderer.setAnimationLoop((t) => {
  box.rotation.x = t / 1000;
  box.rotation.y = t / 700;
  renderer.render(scene, camera);
});
