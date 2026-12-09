import { Color, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildFigure, lookOf, PERSON_SCALE, POSES, type FigureSpec } from '../personBody';
import { Lump, type Ring, type V3 } from '../lump';
import { rod } from '../riderRound';
import { MOTION_WAVE } from '../reaction';
import { withTurns } from './motionKit';
import type { PropBuilder } from './propKit';
import type { PropSpec } from './propHarness';

export type OfficialRole = 'judge' | 'marshal' | 'referee';
const WAVE_ANGLE = 0.7;
const cache = new Map<string, ReturnType<typeof buildOfficial>>();

/** A solid rectangular prop, with a flat cap at the grip (the first vertex). */
function slab(lump: Lump, center: V3, half: V3, color: number): void {
  const ring = (z: number, pole: boolean): Ring => ({
    c: [center[0], center[1], z],
    u: [pole ? 0 : half[0], 0, 0],
    v: [0, pole ? 0 : half[1], 0],
    color,
    shape: (a) => [Math.sign(Math.cos(a + Math.PI / 4)), Math.sign(Math.sin(a + Math.PI / 4))],
  });
  lump.loft(
    [
      ring(center[2] - half[2], true),
      ring(center[2] - half[2], false),
      ring(center[2] + half[2], false),
      ring(center[2] + half[2], true),
    ],
    4,
  );
}

function buildOfficial(role: OfficialRole, far: boolean) {
  const spec: FigureSpec = {
    ...POSES.standing,
    pitch: 0,
    head: role === 'judge' ? -0.1 : 0,
    arms: [
      POSES.standing.arms[0],
      role === 'judge'
        ? { rel: [0.05, -0.17, -0.36], hint: [1, -1, 0], hand: 'fist' }
        : role === 'marshal'
          ? { rel: [0.22, -0.23, -0.2], hint: [1, -1, 0], hand: 'fist' }
          : { rel: [0.02, 0.01, -0.54], hint: [1, -0.2, 0], hand: 'open' },
    ],
  };
  const look = { ...lookOf(0), jersey: 0x293b53, trousers: 0x31343b, long: true, cap: 0xe5e2d6 };
  const f = buildFigure(spec, look, { far });
  const body = f.geometry.clone();
  if (role === 'marshal') {
    // The vest uses the existing torso surface; sleeves remain navy, with no intersecting overlay.
    const p = body.getAttribute('position');
    const colors = body.getAttribute('color');
    const shirt = new Color().fromBufferAttribute(colors, f.joints.surfaces.torso[0]);
    const yellow = new Color(0xddea24),
      silver = new Color(0xe3e5df);
    const shoulder = f.joints.shoulders[1].y;
    for (let i = f.joints.surfaces.torso[0]; i < f.joints.surfaces.torso[1]; i++) {
      const y = p.getY(i);
      // Above the hem, below the collar: leave the skin neck and trousers alone.
      if (y > shoulder - 0.3 && y < shoulder + 0.07) {
        shirt.copy(Math.abs(y - (shoulder - 0.15)) < 0.035 ? silver : yellow);
        colors.setXYZ(i, shirt.r, shirt.g, shirt.b);
      }
    }
  }
  const h = f.joints.hands[1];
  const prop = new Lump();
  const sides = far ? 4 : 6;
  if (role === 'marshal') {
    // The first pole vertex is inside the fist; the shaft extends downward and up to the cloth.
    rod(prop, h.toArray(), [h.x, h.y + 0.72, h.z], 0.012, 0x666a70, sides);
    rod(prop, h.toArray(), [h.x, h.y - 0.12, h.z], 0.012, 0x666a70, sides);
    // A thin solid flag, so both faces survive culling. Whole flag shares the shoulder pivot.
    slab(prop, [h.x + 0.2, h.y + 0.55, h.z], [0.2, 0.16, 0.006], 0xffce24);
  } else if (role === 'judge') {
    // Right edge held by the fist; board extends inward, clear of the jacket.
    rod(prop, h.toArray(), [h.x - 0.02, h.y, h.z], 0.012, 0x775b3c, sides);
    slab(prop, [h.x - 0.12, h.y, h.z], [0.12, 0.16, 0.012], 0x775b3c);
    slab(prop, [h.x - 0.12, h.y + 0.01, h.z - 0.014], [0.1, 0.13, 0.002], 0xeee9d9);
    slab(prop, [h.x - 0.12, h.y + 0.145, h.z - 0.018], [0.035, 0.012, 0.005], 0x9ba0a4);
  } else {
    const y = f.joints.shoulders[1].y;
    // Two visible lanyard strands from the collar to a small metal whistle on the chest.
    for (const side of [-1, 1]) {
      const target = new Vector3(side * 0.065, y + 0.1, -0.075);
      const anchor = new Vector3();
      const vertex = new Vector3();
      const positions = body.getAttribute('position');
      let distance = Infinity;
      for (let i = f.joints.surfaces.torso[0]; i < f.joints.surfaces.torso[1]; i++) {
        vertex.fromBufferAttribute(positions, i);
        const d = vertex.distanceToSquared(target);
        if (d < distance) {
          distance = d;
          anchor.copy(vertex);
        }
      }
      rod(prop, anchor.toArray(), [0, y - 0.12, -0.14], 0.005, 0xe4e4da, sides);
    }
    slab(prop, [0, y - 0.14, -0.16], [0.025, 0.018, 0.035], 0xb9bec5);
    slab(prop, [0, y - 0.122, -0.17], [0.012, 0.002, 0.009], 0x171c22);
  }
  const accessory = prop.build();
  const start = body.getAttribute('position').count;
  const combined = mergeGeometries([body, accessory])!;
  const turns =
    role === 'marshal'
      ? [
          {
            range: f.joints.arms[1],
            pivot: f.joints.shoulders[1],
            turn: new Vector3(0, 0, WAVE_ANGLE),
          },
          {
            range: [start, combined.getAttribute('position').count] as const,
            pivot: f.joints.shoulders[1],
            turn: new Vector3(0, 0, WAVE_ANGLE),
          },
        ]
      : [];
  const geometry = withTurns(combined, MOTION_WAVE, turns);
  body.dispose();
  accessory.dispose();
  combined.dispose();
  return {
    geometry,
    joints: f.joints,
    gripRange: [start, start + sides] as const,
    waveAngle: WAVE_ANGLE,
  };
}

/** One cached figure per role/LOD, merged into the existing people tile. Far figures rest. */
export function officialFigure(role: OfficialRole, far = false) {
  const key = `${role}|${far}`;
  let f = cache.get(key);
  if (!f) {
    f = buildOfficial(role, far);
    cache.set(key, f);
  }
  return f;
}

function official(b: PropBuilder, role: OfficialRole): void {
  b.tag = 'people';
  b.placeFigure(
    () => officialFigure(role).geometry,
    PERSON_SCALE,
    () => officialFigure(role, true).geometry,
  );
}

export const officialProps: PropSpec[] = (['judge', 'marshal', 'referee'] as const).map((role) => ({
  id: `official:${role}`,
  family: 'official',
  budget: 1900,
  size:
    role === 'judge'
      ? [1.182, 3.001, 0.916]
      : role === 'marshal'
        ? [1.884, 3.053, 0.653]
        : [1.054, 3.001, 1.282],
  build: (b) => official(b, role),
}));
