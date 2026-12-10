import { createCone } from './tutorialCones';
import { appearanceFor, appearanceForField } from './riderAppearance';
import {
  Box3,
  BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  Vector3,
  type Object3D,
  type Camera,
} from 'three';
import { plantSmooth, SMOOTH_PROPS, SCALED_FLAT } from './props/smoothProps';
import { PROP_LIBRARY } from './props/index';
import { vehicleGeometry, type VehicleKind } from './vehicles';
import { crowdBarrierLump } from './props/streetKit';
import { officialFigure } from './props/officials';
import { createRider } from './actors';
import { bodyLanguage } from './body';
import { SCENE_TORSO_PITCH } from './exertion';
import { brokenBikeRider } from './brokenBike';
import { DEFAULT_STYLE } from './look';
import { createRoundMoto, MOTO } from './motoRound';
import { AVERAGE, BUILDS, PERSON_SCALE, personFigure } from './personBody';
import { standUp, poseOnPodium, buildPodiumSet } from './podiumStage';
import { tractorDriver } from './props/farmKit';
import { cheering, reaching, posedAt } from './props/motionKit';
import { CROWD_BARRIER_TOP } from './props/person';
import { bicycle } from './props/buildingKit';
import { wholeBike } from './props/townKit';
import { PropBuilder, slab } from './props/propKit';
import { windmillWheelLump, WINDMILL_HUB } from './props/momentKit';
import { PROP } from './props/propPalette';
import { farParts } from './riderFar';
import { material } from './riderRound';
import { RACE_SHEET_DISTANCES, type ModelEntry } from './modelSheetPlan';

const cameraHooks = new WeakMap<Object3D, (camera: Camera) => void>();

/** Preserve the production near-wheel edge-on visibility rule in the orthographic sheet. */
export function faceSheetCamera(root: Object3D, camera: Camera): void {
  root.updateWorldMatrix(true, true);
  cameraHooks.get(root)?.(camera);
}

const KIT = { jersey: 0x4488bb, shorts: 0x222733, helmet: 0xe8e4d6 };
const smooth = (geometry: Mesh['geometry']): Mesh => new Mesh(geometry, material(DEFAULT_STYLE));

/** Only visible triangles count; hidden bike parts on the podium do not enlarge the fit. */
export function measureModel(root: Object3D) {
  root.updateWorldMatrix(true, true);
  const bounds = new Box3();
  const vertex = new Vector3();
  let triangles = 0;
  root.traverseVisible((node) => {
    if (!(node instanceof Mesh)) return;
    const g = node.geometry;
    const positions = g.getAttribute('position');
    for (let i = 0; i < positions.count; i++)
      bounds.expandByPoint(vertex.fromBufferAttribute(positions, i).applyMatrix4(node.matrixWorld));
    triangles += (g.index?.count ?? g.getAttribute('position').count) / 3;
  });
  return {
    bounds,
    triangles,
    size: bounds.getSize(new Vector3()).toArray(),
    min: bounds.min.toArray(),
    max: bounds.max.toArray(),
  };
}

/** Production builders only. The generic roadside head is an explicit protected-asset exclusion. */
export function buildSheetModel(entry: ModelEntry): Group {
  const root = new Group();
  if (entry.kind === 'faces') {
    // Stable identities, selected for visible dark facial hair and all five eyewear choices.
    const ids = [
      'face-26',
      'face-241',
      'face-16',
      'face-106',
      'face-14',
      'face-9',
      'face-4',
      'face-708',
    ];
    for (const [i, id] of ids.entries()) {
      const actor = createRider(i, false, 'round', DEFAULT_STYLE, appearanceFor(id));
      const head = actor.joints!.head.clone(true);
      head.name = id;
      head.position.set(((i % 4) - 1.5) * 0.38, 0.22 + Math.floor(i / 4) * 0.4, 0);
      head.rotation.set(0, 0, 0);
      root.add(head);
    }
  } else if (entry.kind === 'variety' || entry.kind === 'pack') {
    const looks = appearanceForField(Array.from({ length: 12 }, (_, i) => `rider-${i}`));
    const actors = [...looks.values()].map((look, i) => {
      const actor = createRider(i, false, 'round', entry.style ?? 'toy', look);
      actor.lean.position.set(
        ((i % 6) - 2.5) * 1.1 + Math.floor(i / 6) * 0.55,
        0,
        Math.floor(i / 6) * 2.6,
      );
      root.add(actor.lean);
      return actor;
    });
    cameraHooks.set(root, (camera) => actors.forEach((actor) => actor.faceCamera?.(camera)));
  } else if (entry.kind === 'platform') {
    root.add(buildPodiumSet('sans-serif', null, 1.4, null, typeof document !== 'undefined').group);
  } else if (entry.kind === 'vehicle') {
    root.add(smooth(vehicleGeometry(entry.part as VehicleKind)));
    root.rotation.y = Math.PI / 2;
  } else if (entry.kind === 'scenery') {
    const b = new PropBuilder();
    const prop = entry.part!;
    if (prop in SMOOTH_PROPS)
      plantSmooth(b, { prop, x: 0, y: 0, z: 0, yaw: 0, s: 0, lateral: 0 }, []);
    else {
      const spec = PROP_LIBRARY.find((p) => p.id === prop);
      if (!spec) throw new Error(`Unknown sheet prop: ${prop}`);
      spec.build(b);
    }
    if (prop === 'windmill') {
      const wheel = smooth(windmillWheelLump(!entry.far).build());
      wheel.name = 'windmill-wheel';
      wheel.position.set(...WINDMILL_HUB);
      root.add(wheel);
    }
    if (prop === 'concreteBridge') {
      // Runtime supplies the road separately; show its slab context in the isolated sheet.
      root.name = 'concrete bridge parapets with contextual road slab';
      slab(b, [-4.1, -0.45, -6], [4.1, -0.02, 6], PROP.concreteDark);
      for (const z of [-5.6, 5.6])
        slab(b, [-4.1, -1.2, z - 0.4], [4.1, -0.45, z + 0.4], PROP.concrete);
    }
    const flat = new Mesh(b.buildBase(), new MeshBasicMaterial({ vertexColors: true }));
    if (SCALED_FLAT.has(prop)) flat.scale.setScalar(PERSON_SCALE);
    root.add(flat);
    const figures = b.bakeFigures(entry.far);
    if (figures) root.add(smooth(figures));
    root.rotation.y = Math.PI;
  } else if (entry.kind === 'official') {
    const source = officialFigure(entry.official!, entry.far).geometry;
    const geometry = source.clone();
    geometry.setAttribute(
      'position',
      new BufferAttribute(posedAt(source, 1, entry.reaction ?? 0), 3),
    );
    geometry.computeVertexNormals();
    const mesh = smooth(geometry);
    mesh.scale.setScalar(PERSON_SCALE);
    root.add(mesh);
  } else if (entry.kind === 'parked') {
    const b = new PropBuilder();
    if (entry.part === 'town') wholeBike(b, 0, 0, 0);
    else bicycle(b, 0, 0, 0);
    root.add(new Mesh(b.build(), new MeshBasicMaterial({ vertexColors: true })));
    root.rotation.y = -Math.PI / 2;
  } else if (entry.kind === 'person') {
    const pose = entry.pose ?? 'standing';
    const base = BUILDS[entry.build ?? 1] ?? AVERAGE;
    const legs = entry.legs ?? 1;
    const physique = { ...base, name: `${base.name}-${legs}`, legs };
    const height = entry.height ?? 1;
    const top = CROWD_BARRIER_TOP / PERSON_SCALE;
    let geometry = personFigure(
      pose,
      entry.shirt ?? 0,
      0,
      top,
      entry.far,
      physique,
      height,
    ).geometry;
    if (entry.reaction !== undefined) {
      geometry =
        pose === 'offering'
          ? reaching(0, 0, top, physique)
          : cheering(pose, 0, 0, top, physique, height);
      const positions = posedAt(geometry, entry.reaction, entry.reaction);
      geometry = geometry.clone();
      geometry.setAttribute('position', new BufferAttribute(positions, 3));
      geometry.computeVertexNormals();
    }
    const mesh = smooth(geometry);
    mesh.scale.setScalar(PERSON_SCALE * height);
    if (entry.bounce && entry.pose !== 'leaning') mesh.position.y = 0.06; // Peak world-space bounce in motionMaterial.ts.
    root.add(mesh);
    if (entry.barrier) {
      const rail = smooth(crowdBarrierLump(!entry.far).build());
      rail.scale.setScalar(PERSON_SCALE);
      rail.rotation.y = Math.PI / 2;
      rail.position.set(-2.5 * PERSON_SCALE, 0, -0.42 * PERSON_SCALE);
      root.add(rail);
    }
  } else if (entry.kind === 'tractor') {
    const mesh = smooth(tractorDriver(entry.far));
    mesh.scale.setScalar(PERSON_SCALE);
    root.add(mesh);
  } else if (entry.kind === 'broken') {
    const b = new PropBuilder();
    brokenBikeRider(b, 'generic');
    root.add(new Mesh(b.build(), new MeshBasicMaterial({ vertexColors: true })));
    const figures = b.bakeFigures();
    if (figures) root.add(smooth(figures));
    root.rotation.y = Math.PI; // PropBuilder faces +z; sheet fronts consistently face -z.
  } else if (entry.kind === 'cone') {
    root.add(createCone());
  } else if (entry.kind === 'moto') {
    const actor = createRoundMoto(DEFAULT_STYLE);
    actor.ref.rotation.y = (entry.reaction ?? 0) * MOTO.glareTurn;
    root.add(actor.lean);
  } else {
    const actor = createRider(KIT, false, 'round', entry.style ?? 'toy');
    const windUp = entry.ridingPose === 'standing' || entry.ridingPose === 'sprint';
    const effort =
      entry.ridingPose === 'standing'
        ? 'working'
        : entry.ridingPose && entry.ridingPose !== 'push'
          ? 'rivet'
          : 'cruising';
    const motion = bodyLanguage(effort, windUp, 0, 0);
    actor.torso.rotation.x = SCENE_TORSO_PITCH - motion.rise * 2.2 + motion.nod;
    actor.pedal!(((entry.crank ?? 0) * Math.PI) / 180, {
      effort,
      push: entry.ridingPose === 'push' ? 1 : 0,
      grip:
        entry.grip ??
        (entry.ridingPose === 'sprint' || entry.ridingPose === 'tuck' ? 'drops' : 'hoods'),
      windUp,
      lean: 0,
    });
    if (entry.kind === 'podium') {
      standUp(actor);
      poseOnPodium(actor, entry.mood ?? 'idle', entry.reaction ?? 0, 0, entry.waving ?? 1);
      root.add(actor.lean);
    } else if (entry.far) {
      actor.root.updateWorldMatrix(true, true);
      for (const part of farParts(actor)) {
        const mesh = smooth(part.geometry);
        mesh.applyMatrix4(part.node.matrixWorld);
        root.add(mesh);
      }
    } else if (entry.kind === 'part') {
      const names: Record<string, string[]> = {
        frame: ['frame'],
        'head-tube': ['frame'],
        'bars-levers': ['frame'],
        'saddle-post': ['frame'],
        'fork-crown': ['frame', 'fork crown'],
        crank: ['crank'],
        chainring: ['chainring'],
        chain: ['chain'],
        cassette: ['cassette'],
        'derailleur-hanger': ['derailleur'],
        tires: ['tire'],
        wheels: ['tire', 'hub', 'spokes', 'rotor', 'cassette'],
        brakes: ['caliper front', 'caliper rear', 'rotor'],
        pedals: ['pedal', 'spindle'],
      };
      const wanted = names[entry.part ?? 'bike'];
      const copies: { source: Mesh; shown: Mesh }[] = [];
      actor.root.updateWorldMatrix(true, true);
      for (const part of actor.joints!.bikeParts)
        part.traverseVisible((node) => {
          if (!(node instanceof Mesh) || (wanted && !wanted.includes(node.name))) return;
          const mesh = new Mesh(node.geometry, node.material);
          mesh.name = node.name;
          mesh.applyMatrix4(node.matrixWorld);
          root.add(mesh);
          copies.push({ source: node, shown: mesh });
        });
      cameraHooks.set(root, (camera) => {
        actor.faceCamera?.(camera);
        for (const { source, shown } of copies) shown.visible = source.visible;
      });
    } else {
      root.add(actor.lean);
      cameraHooks.set(root, (camera) => actor.faceCamera?.(camera));
    }
  }
  // The viewer owns these copies; production builders retain their cached originals.
  const copies = new Map<Mesh['geometry'], Mesh['geometry']>();
  root.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    const source = node.geometry;
    if (!copies.has(source)) copies.set(source, source.clone());
    node.geometry = copies.get(source)!;
  });
  root.updateWorldMatrix(true, true);
  return root;
}

/** Arrange the side sheet as an echelon before measuring its camera fit. */
export function arrangeSheetModel(root: Group, entry: ModelEntry, view: string): void {
  if (entry.kind === 'faces') {
    root.children.forEach((head, i) => {
      const x = ((i % 4) - 1.5) * 0.38;
      head.position.set(
        view === 'right' ? 0 : x,
        0.22 + Math.floor(i / 4) * 0.4,
        view === 'right' ? x : 0,
      );
    });
    root.updateMatrixWorld(true);
    return;
  }
  if (entry.kind === 'pack') {
    root.children.forEach((r, i) =>
      r.position.set(((i % 4) - 1.5) * 1.2, 0, -RACE_SHEET_DISTANCES[Math.floor(i / 4)]!),
    );
    root.updateMatrixWorld(true);
    return;
  }
  if (entry.kind !== 'variety') return;
  const side = view === 'left' || view === 'right';
  root.children.forEach((r, i) =>
    r.position.set(
      ((i % 6) - 2.5) * 1.1 + Math.floor(i / 6) * 0.55,
      0,
      side ? (i - 5.5) * 3.1 : Math.floor(i / 6) * 2.6,
    ),
  );
  root.updateMatrixWorld(true);
}

/** Three independent builds retain live camera hooks and exact production world scale. */
export function buildRaceSheet(entry: ModelEntry): Group {
  if (entry.kind === 'pack') {
    const root = buildSheetModel(entry);
    arrangeSheetModel(root, entry, 'race-camera');
    return root;
  }
  const root = new Group();
  RACE_SHEET_DISTANCES.forEach((distance, i) => {
    const rider = buildSheetModel(entry);
    rider.position.set((i - 1) * 2.4, 0, -distance);
    root.add(rider);
  });
  cameraHooks.set(root, (camera) => root.children.forEach((r) => faceSheetCamera(r, camera)));
  return root;
}
