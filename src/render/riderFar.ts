import {
  BufferGeometry,
  CircleGeometry,
  DynamicDrawUsage,
  Float32BufferAttribute,
  InstancedMesh,
  Mesh,
  type Material,
  type Object3D,
} from 'three';
import { shadowMaterial, type RiderActor } from './actors';
import {
  bodyLump,
  farBikeLump,
  farCrankLump,
  forearmLump,
  headLump,
  helmetLump,
  glassesLump,
  shared,
  shinLump,
  shoeLump,
  thighLump,
  upperArmLump,
  type Detail,
} from './riderRound';
import type { Lump } from './lump';

/*
 * The far rider: the round rider and bike again, as a few hundred triangles in place of five
 * thousand, for the riders the camera is not close to (`riderLod.ts` says which).
 *
 * It is not a second design. Every part is the near model's own shape (the same lofted rings, at
 * the same sizes, in the same kit colors) drawn with fewer sides and every other ring, and every
 * part rides on the near model's own joint, so a far rider sits, leans, reaches for the drops and
 * turns the pedals exactly as the near one would: the silhouette is the same in every pose. What
 * is left out is what cannot be seen at range: the glasses and the face's features, the spokes and
 * rotors, the chain and derailleur, the hoods and the saddle.
 *
 * All the far riders are one mesh (`FarPack`): each frame every far rider's parts are placed by
 * their joints into one buffer, so twenty riders cost one draw call (and one more for every
 * rider's shadow, near ones too), where each near rider costs some two dozen.
 */

/** The most triangles a far rider may be: a few hundred. */
export const FAR_TRIANGLE_LIMIT = 1110;

/** One rigid piece of a far rider: its shape in the space of the near model's joint it rides on. */
export interface FarPart {
  readonly geometry: BufferGeometry;
  readonly node: Object3D;
}

/** How much of each near shape the far rider keeps. */
const FAR: Readonly<Record<'torso' | 'head' | 'arm' | 'leg' | 'shoe', Detail>> = {
  // Every ring of the torso: every other one loses the shoulders' width and the hem.
  torso: { sides: 6 },
  head: { sides: 6, step: 2, plain: true },
  arm: { sides: 4, step: 2, hems: true, coarse: true },
  leg: { sides: 6, step: 2, coarse: true, hems: true },
  shoe: { sides: 4, step: 2, coarse: true },
};
/**
 * The far helmet: this many sides, and every nth station of the shell. It keeps its vent slots: from
 * the chase camera a helmet is seen from above and behind, and the dark slots are what it looks like.
 */
const FAR_HELMET = { sides: 6, step: 4 } as const;

const parts = new WeakMap<RiderActor, readonly FarPart[]>();

/**
 * The far model of a round rider: its parts, each with the joint of the near model it follows.
 * Built the first time it is asked for (a race of six that stays together never builds one) and
 * kept. The shapes that wear no kit are shared by every rider.
 */
export function farParts(actor: RiderActor): readonly FarPart[] {
  const made = parts.get(actor);
  if (made) return made;
  const { rig, joints, dressed: kit } = actor;
  if (!rig || !joints || !kit) throw new Error('the far rider is drawn from the round model only');
  const style = `${rig.preset}|${rig.style}`;
  const lookKey = `${rig.skin}|${JSON.stringify(rig.appearance)}`;
  const worn = `${kit.jersey}|${kit.shorts}|${kit.helmet}|${style}|${lookKey}`;
  const one = (key: string, make: () => Lump): BufferGeometry => shared(`far|${key}`, make);
  const bike = joints.bikeParts[0] as Object3D;
  const head = one(`head|${worn}`, () => {
    // One lump for the head and its helmet: they never move against each other.
    const lump = headLump(kit, rig, FAR.head);
    return lump
      .add(helmetLump(kit, FAR_HELMET.sides, FAR_HELMET.step, true))
      .add(glassesLump(kit, true, rig.appearance?.lens, rig.appearance));
  });
  const upperArm = one(`upper arm|${worn}`, () => upperArmLump(kit, rig, FAR.arm));
  const forearms = [1, -1].map((side) =>
    one(`forearm|${style}|${rig.skin}|${side}`, () => forearmLump(rig, FAR.arm, 0, side)),
  );
  const thigh = one(`thigh|${worn}`, () => thighLump(kit, rig, FAR.leg));
  const shin = one(`shin|${style}|${rig.skin}|${rig.appearance?.sock}`, () =>
    shinLump(rig, FAR.leg),
  );
  const shoe = one(`shoe|${style}|${rig.appearance?.shoe}`, () => shoeLump(rig, FAR.shoe));
  const out: FarPart[] = [
    { geometry: one(`bike|${style}`, () => farBikeLump(rig)), node: bike },
    { geometry: one(`crank|${style}`, () => farCrankLump(rig)), node: joints.crank },
    { geometry: one(`body|${worn}`, () => bodyLump(kit, rig, FAR.torso)), node: actor.torso },
    { geometry: head, node: joints.head },
    ...joints.upperArms.map((node) => ({ geometry: upperArm, node })),
    ...joints.foreArms.map((node, i) => ({ geometry: forearms[i]!, node })),
    ...joints.hips.map((node) => ({ geometry: thigh, node })),
    ...joints.knees.map((node) => ({ geometry: shin, node })),
    ...joints.ankles.map((node) => ({ geometry: shoe, node })),
  ];
  parts.set(actor, out);
  return out;
}

const count = (geometry: BufferGeometry, name: 'position' | 'index'): number =>
  name === 'index' ? (geometry.getIndex()?.count ?? 0) : geometry.getAttribute('position').count;

/**
 * Every far rider in one mesh, and their shadows in one more. `draw` is called each frame with the
 * riders that are far: it writes each one's parts, placed by the near model's joints, into the
 * mesh's buffers (in world space: the mesh itself never moves), and lays a shadow under each.
 * The buffers are made at the first far rider, for `capacity` riders.
 */
export class FarPack {
  readonly mesh: Mesh;
  readonly shadows: InstancedMesh;
  /** Whose colors each slot holds: they are written again only when another rider takes it. */
  private readonly slots: (RiderActor | null)[];
  private buffers: {
    position: Float32BufferAttribute;
    normal: Float32BufferAttribute;
    color: Float32BufferAttribute;
    vertices: number;
    indices: number;
  } | null = null;
  private drawn = 0;

  constructor(
    private readonly capacity: number,
    material: Material,
  ) {
    this.mesh = new Mesh(new BufferGeometry(), material);
    this.mesh.name = 'riders far';
    // Its vertices move every frame: there are no bounds worth culling by.
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.shadows = new InstancedMesh(new CircleGeometry(1, 10), shadowMaterial(), capacity);
    this.shadows.name = 'riders far shadows';
    this.shadows.frustumCulled = false;
    this.shadows.count = 0;
    this.shadows.visible = false;
    this.slots = Array.from({ length: capacity }, () => null);
  }

  /** Triangles drawn by the last `draw`. */
  get triangles(): number {
    return this.drawn;
  }

  /** The buffers for `capacity` riders shaped like `model` (every round rider is, whatever it wears). */
  private allocate(model: readonly FarPart[]): NonNullable<FarPack['buffers']> {
    if (this.buffers) return this.buffers;
    const vertices = model.reduce((n, p) => n + count(p.geometry, 'position'), 0);
    const indices = model.reduce((n, p) => n + count(p.geometry, 'index'), 0);
    const attribute = (): Float32BufferAttribute => {
      const a = new Float32BufferAttribute(new Float32Array(this.capacity * vertices * 3), 3);
      a.setUsage(DynamicDrawUsage);
      return a;
    };
    const index = new Uint32Array(this.capacity * indices);
    let at = 0;
    for (let slot = 0; slot < this.capacity; slot++) {
      let base = slot * vertices;
      for (const part of model) {
        const from = part.geometry.getIndex()!;
        for (let i = 0; i < from.count; i++) index[at++] = base + from.getX(i);
        base += count(part.geometry, 'position');
      }
    }
    const geometry = this.mesh.geometry;
    this.buffers = {
      position: attribute(),
      normal: attribute(),
      color: attribute(),
      vertices,
      indices,
    };
    geometry.setAttribute('position', this.buffers.position);
    geometry.setAttribute('normal', this.buffers.normal);
    geometry.setAttribute('color', this.buffers.color);
    geometry.setIndex([...index]);
    return this.buffers;
  }

  /**
   * Lay a blob shadow under exactly these riders, far or near (none: no shadows). They are all one
   * instanced draw, so a near rider's own shadow mesh is a draw call saved.
   */
  shade(actors: readonly RiderActor[]): void {
    if (actors.length > this.capacity) {
      throw new RangeError(
        `far pack: ${actors.length} shadows in a pack made for ${this.capacity}`,
      );
    }
    this.shadows.visible = actors.length > 0;
    this.shadows.count = actors.length;
    actors.forEach((actor, slot) => {
      actor.root.updateMatrixWorld(true);
      this.shadows.setMatrixAt(slot, actor.shadow.matrixWorld);
    });
    this.shadows.instanceMatrix.needsUpdate = true;
  }

  /** Draw exactly these riders as far riders this frame (none: the pack draws nothing). */
  draw(actors: readonly RiderActor[]): void {
    if (actors.length > this.capacity) {
      throw new RangeError(`far pack: ${actors.length} riders in a pack made for ${this.capacity}`);
    }
    const shown = actors.length > 0;
    this.mesh.visible = shown;
    if (!shown) {
      this.mesh.geometry.setDrawRange(0, 0);
      this.drawn = 0;
      return;
    }
    const buffers = this.allocate(farParts(actors[0] as RiderActor));
    const position = buffers.position.array as Float32Array;
    const normal = buffers.normal.array as Float32Array;
    const color = buffers.color.array as Float32Array;
    let dressed = false;
    actors.forEach((actor, slot) => {
      const model = farParts(actor);
      actor.root.updateMatrixWorld(true);
      let at = slot * buffers.vertices * 3;
      const dress = this.slots[slot] !== actor;
      for (const part of model) {
        const from = part.geometry.getAttribute('position').array as Float32Array;
        const facing = part.geometry.getAttribute('normal').array as Float32Array;
        if (dress) color.set(part.geometry.getAttribute('color').array as Float32Array, at);
        const e = part.node.matrixWorld.elements;
        const [m0, m1, m2, m4, m5, m6, m8, m9, m10, m12, m13, m14] = [
          e[0]!,
          e[1]!,
          e[2]!,
          e[4]!,
          e[5]!,
          e[6]!,
          e[8]!,
          e[9]!,
          e[10]!,
          e[12]!,
          e[13]!,
          e[14]!,
        ];
        // Every scale on the way down is uniform, so the normal turns with the same matrix, less its scale.
        const unit = 1 / (Math.hypot(m0, m1, m2) || 1);
        for (let i = 0; i < from.length; i += 3, at += 3) {
          const [x, y, z] = [from[i]!, from[i + 1]!, from[i + 2]!];
          position[at] = m0 * x + m4 * y + m8 * z + m12;
          position[at + 1] = m1 * x + m5 * y + m9 * z + m13;
          position[at + 2] = m2 * x + m6 * y + m10 * z + m14;
          const [nx, ny, nz] = [facing[i]!, facing[i + 1]!, facing[i + 2]!];
          normal[at] = (m0 * nx + m4 * ny + m8 * nz) * unit;
          normal[at + 1] = (m1 * nx + m5 * ny + m9 * nz) * unit;
          normal[at + 2] = (m2 * nx + m6 * ny + m10 * nz) * unit;
        }
      }
      if (dress) {
        this.slots[slot] = actor;
        dressed = true;
      }
    });
    buffers.position.needsUpdate = true;
    buffers.normal.needsUpdate = true;
    if (dressed) buffers.color.needsUpdate = true;
    this.mesh.geometry.setDrawRange(0, actors.length * buffers.indices);
    this.drawn = (actors.length * buffers.indices) / 3;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.shadows.geometry.dispose();
    (this.shadows.material as Material).dispose();
    this.shadows.dispose();
  }
}
