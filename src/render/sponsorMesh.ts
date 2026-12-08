import {
  BufferGeometry,
  Color,
  FrontSide,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Quaternion,
  Vector3,
} from 'three';
import type { Roster } from '../track/courses/sponsors';
import { PALETTE } from './palette';
import { atlasLayout, atlasTexture, rowUv, type AtlasLayout } from './sponsorAtlas';
import type { Post, Quad, Sign, SignPlan, Van } from './sponsorPlan';
import { trafficMaterial } from './trafficMaterial';
import { vehicleGeometry } from './vehicles';

/*
 * The sponsor signs of a lap as one mesh: every lettered face and every post in a single indexed
 * geometry, one unlit material, one texture (the atlas). The parked van reuses the traffic's own
 * van model and material, so it costs one more call and no new texture.
 */

export interface SponsorAtlas {
  readonly layout: AtlasLayout;
  readonly material: MeshBasicMaterial;
}

const made = new WeakMap<Roster, Map<string, SponsorAtlas>>();

/**
 * The atlas texture and its material for a roster and a font, made once and shared by the course's signs and by the
 * banners the scene puts up and takes down (the scene must not dispose it: it is flagged `shared`).
 */
export function sponsorAtlas(roster: Roster, font: string): SponsorAtlas {
  const fonts = made.get(roster) ?? new Map<string, SponsorAtlas>();
  made.set(roster, fonts);
  let atlas = fonts.get(font);
  if (!atlas) {
    const layout = atlasLayout(roster);
    const material = new MeshBasicMaterial({ map: atlasTexture(layout, font), side: FrontSide });
    material.name = 'sponsor-atlas';
    material.userData.shared = true;
    atlas = { layout, material };
    fonts.set(font, atlas);
  }
  return atlas;
}

interface Faces {
  readonly quads: readonly Quad[];
  readonly posts: readonly Post[];
}

/** The faces and posts as one indexed geometry (uv into the atlas; no normals, the material is unlit). */
export function signGeometry(signs: readonly Faces[], layout: AtlasLayout): BufferGeometry {
  const position: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  /** Four corners, counter-clockwise from the front: bottom left, bottom right, top right, top left. */
  const corners = (
    c: readonly [number, number, number][],
    u: readonly [number, number][],
  ): void => {
    const base = position.length / 3;
    c.forEach((p, i) => {
      position.push(...p);
      uv.push(...(u[i] as [number, number]));
    });
    index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  for (const { quads, posts } of signs) {
    for (const q of quads) {
      const { u0, u1, v0, v1 } = rowUv(layout, q.row);
      const [hx, hz] = [(q.ax * q.width) / 2, (q.az * q.width) / 2];
      const h = q.height / 2;
      corners(
        [
          [q.x - hx, q.y - h, q.z - hz],
          [q.x + hx, q.y - h, q.z + hz],
          [q.x + hx, q.y + h, q.z + hz],
          [q.x - hx, q.y + h, q.z - hz],
        ],
        [
          [u0, v0],
          [u1, v0],
          [u1, v1],
          [u0, v1],
        ],
      );
    }
    for (const p of posts) {
      const { u0, u1, v0, v1 } = rowUv(layout, 'post');
      const mid: [number, number] = [(u0 + u1) / 2, (v0 + v1) / 2];
      const r = p.size / 2;
      const [lo, hi] = [p.y0, p.y1];
      const at = (dx: number, y: number, dz: number): [number, number, number] => [
        p.x + dx,
        y,
        p.z + dz,
      ];
      const swatch = [mid, mid, mid, mid] as const;
      // Four sides and the top: the corners are listed one way round and wound the other, so each face looks outward.
      const wall = (c: [number, number, number][]): void => corners(c.reverse(), swatch);
      wall([at(-r, lo, -r), at(r, lo, -r), at(r, hi, -r), at(-r, hi, -r)]);
      wall([at(r, lo, -r), at(r, lo, r), at(r, hi, r), at(r, hi, -r)]);
      wall([at(r, lo, r), at(-r, lo, r), at(-r, hi, r), at(r, hi, r)]);
      wall([at(-r, lo, r), at(-r, lo, -r), at(-r, hi, -r), at(-r, hi, r)]);
      wall([at(-r, hi, -r), at(r, hi, -r), at(r, hi, r), at(-r, hi, r)]);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(position, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeBoundingSphere();
  return g;
}

/** The parked van: the traffic's van, white, one instance. */
function parkedVan(van: Van, scale: number): InstancedMesh {
  const mesh = new InstancedMesh(vehicleGeometry('van'), trafficMaterial(), 1);
  mesh.name = 'sponsor-van';
  const matrix = new Matrix4().compose(
    new Vector3(van.x, van.y, van.z),
    new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), van.yaw),
    new Vector3(scale, scale, scale),
  );
  mesh.setMatrixAt(0, matrix);
  mesh.setColorAt(0, new Color(PALETTE.tentWhite));
  mesh.computeBoundingSphere();
  return mesh;
}

/** A small mesh of loose faces (a banner's strip), in the shared atlas. */
export function stripMesh(quads: readonly Quad[], atlas: SponsorAtlas): Mesh {
  const mesh = new Mesh(signGeometry([{ quads, posts: [] }], atlas.layout), atlas.material);
  mesh.name = 'sponsor-strip';
  return mesh;
}

/** Everything of the lap's plan: the signs in one mesh and, if there is one, the van. */
export function buildSponsorSigns(plan: SignPlan, atlas: SponsorAtlas, vanScale: number): Group {
  const group = new Group();
  group.name = 'sponsor-signs';
  const signs: readonly Sign[] = plan.signs;
  const mesh = new Mesh(signGeometry(signs, atlas.layout), atlas.material);
  mesh.name = 'sponsor-boards';
  group.add(mesh);
  if (plan.van) group.add(parkedVan(plan.van, vanScale));
  return group;
}
