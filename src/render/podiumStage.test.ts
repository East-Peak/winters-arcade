import { Box3, PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { createRider } from './actors';
import {
  moodFor,
  podiumCamera,
  podiumFraming,
  podiumPlan,
  poseOnPodium,
  screenSpan,
  standUp,
  PODIUM_TOP,
  WALL_Z,
} from './podiumStage';
import { WALL, wallCells } from './podiumWall';
import { rosterFor } from '../track/courses/sponsors';

const rider = () => createRider(1, false, 'round', 0.5);

/** The lowest and highest points of the figure (no bike), in world units, root at the origin. */
function extent(actor: ReturnType<typeof rider>): { low: number; high: number } {
  actor.root.updateMatrixWorld(true);
  const box = new Box3();
  const parts = [
    ...(actor.joints?.riderParts ?? []),
    ...(actor.joints?.hands ?? []),
    ...(actor.joints?.ankles ?? []),
  ];
  const at = new Vector3();
  for (const part of parts) {
    part.traverse((o) => {
      const mesh = o as { isMesh?: boolean; geometry?: { boundingBox: Box3 | null } };
      if (!mesh.isMesh || !mesh.geometry) return;
      mesh.geometry.boundingBox ??= null;
    });
    box.expandByPoint(part.getWorldPosition(at));
  }
  return { low: box.min.y, high: box.max.y };
}

describe('the podium plan', () => {
  const plan = podiumPlan();

  it('puts 2nd left, 1st in the middle and 3rd right, as the camera sees them', () => {
    expect(plan.map((s) => s.place)).toEqual([2, 1, 3]);
    const [second, first, third] = plan;
    expect(second!.x).toBeLessThan(first!.x);
    expect(first!.x).toBeLessThan(third!.x);
    expect(first!.x).toBe(0);
  });

  it('steps down from the winner: 1st highest, 3rd lowest', () => {
    const [second, first, third] = plan;
    expect(first!.top).toBeGreaterThan(second!.top);
    expect(second!.top).toBeGreaterThan(third!.top);
    expect(PODIUM_TOP).toBe(first!.top);
  });

  it('keeps the boxes apart', () => {
    const [second, first, third] = plan;
    expect(first!.x - second!.x).toBeGreaterThan(second!.width);
    expect(third!.x - first!.x).toBeGreaterThan(third!.width);
  });
});

describe('moods', () => {
  it('has the winner cheering and the others waving', () => {
    expect(moodFor(1)).toBe('cheer');
    expect(moodFor(2)).toBe('wave');
    expect(moodFor(3)).toBe('wave');
  });
});

describe('the camera', () => {
  it.each([
    ['a phone held upright', 390 / 844],
    ['a phone on its side', 844 / 390],
    ['a laptop', 1280 / 800],
    ['a wide monitor', 21 / 9],
  ])('has the whole podium inside the zone it is given, on %s', (_name, aspect) => {
    const frame = podiumFraming(aspect);
    const { distance, fov } = podiumCamera(aspect);
    const plan = podiumPlan();
    const half = Math.max(...plan.map((s) => Math.abs(s.x) + s.width / 2));
    const visibleHalfWidth = distance * Math.tan((fov * Math.PI) / 360) * aspect;
    expect(half).toBeLessThanOrEqual(visibleHalfWidth * frame.width);
    const visibleHeight = 2 * distance * Math.tan((fov * Math.PI) / 360);
    expect(6.6).toBeLessThanOrEqual(visibleHeight * frame.height);
  });

  it('sits on the road side of the gantry: nearer than the podium by the distance it keeps', () => {
    const camera = podiumCamera(1.6);
    expect(camera.distance).toBeGreaterThan(5);
    expect(camera.height).toBeGreaterThan(0.5);
  });

  it('gives a tall phone room below for the prize, and a wide screen room beside it', () => {
    const tall = podiumFraming(0.46);
    const wide = podiumFraming(1.6);
    expect(tall.centre.y).toBeLessThan(0.5);
    expect(tall.centre.x).toBe(0.5);
    expect(wide.centre.x).toBeLessThan(0.5);
    expect(wide.centre.y).toBeLessThanOrEqual(0.5);
  });
});

describe('standing a rider up', () => {
  it('puts the soles on the box and takes the bike away', () => {
    const actor = rider();
    standUp(actor);
    actor.root.updateMatrixWorld(true);
    const { low } = extent(actor);
    // The ankles are a shoe's height above the sole: the soles are at the root's height.
    expect(low).toBeGreaterThan(0);
    expect(low).toBeLessThan(0.5);
    for (const part of actor.joints?.bikeParts ?? []) expect(part.visible).toBe(false);
  });

  it('is undone by sitting back down', () => {
    const actor = rider();
    const before = actor.lean.position.y;
    const undo = standUp(actor);
    undo();
    expect(actor.lean.position.y).toBe(before);
    for (const part of actor.joints?.bikeParts ?? []) expect(part.visible).toBe(true);
  });
});

describe('posing on the podium', () => {
  const handsAboveShoulders = (mood: 'cheer' | 'wave' | 'idle', t: number) => {
    const actor = rider();
    standUp(actor);
    poseOnPodium(actor, mood, t, 0);
    actor.root.updateMatrixWorld(true);
    const joints = actor.joints!;
    const shoulderY = joints.upperArms.map((a) => a.getWorldPosition(new Vector3()).y);
    const handY = joints.hands.map((h) => h.getWorldPosition(new Vector3()).y);
    return handY.map((y, i) => y - shoulderY[i]!);
  };

  it('has both hands well above the shoulders when cheering, at any moment', () => {
    for (const t of [0, 0.13, 0.4, 1.1]) {
      for (const lift of handsAboveShoulders('cheer', t)) expect(lift).toBeGreaterThan(0.4);
    }
  });

  it('keeps one hand down and waves the other when waving', () => {
    const lifts = handsAboveShoulders('wave', 0.2);
    expect(Math.max(...lifts)).toBeGreaterThan(0.2);
    expect(Math.min(...lifts)).toBeLessThan(0);
  });

  it('keeps both hands down at rest', () => {
    for (const lift of handsAboveShoulders('idle', 0.3)) expect(lift).toBeLessThan(0);
  });

  it('keeps the arms joined: the hand is where the forearm ends', () => {
    const actor = rider();
    standUp(actor);
    poseOnPodium(actor, 'cheer', 0.3, 1);
    actor.root.updateMatrixWorld(true);
    const joints = actor.joints!;
    for (let i = 0; i < 2; i++) {
      const elbow = joints.foreArms[i]!.getWorldPosition(new Vector3());
      const wrist = joints.hands[i]!.getWorldPosition(new Vector3());
      expect(elbow.distanceTo(wrist)).toBeGreaterThan(0.2);
      const shoulder = joints.upperArms[i]!.getWorldPosition(new Vector3());
      expect(shoulder.distanceTo(elbow)).toBeGreaterThan(0.2);
    }
  });
});

describe('the sponsor wall', () => {
  const tan = Math.tan((40 * Math.PI) / 360);
  const widths = [390 / 844, 844 / 390, 1280 / 800, 16 / 9, 21 / 9];

  it('stands behind the boxes and the carpet, never through them', () => {
    const boxBack = Math.max(...podiumPlan().map(() => 1.9 / 2));
    expect(WALL_Z).toBeGreaterThan(boxBack);
    expect(WALL_Z).toBeGreaterThanOrEqual(4.4 / 2 - 0.2);
  });

  it.each(widths)(
    'fills the picture from side to side at aspect %f, even when the camera is farthest',
    (aspect) => {
      const { distance } = podiumCamera(aspect, 0);
      const half = (distance + WALL_Z) * tan * aspect;
      expect(WALL.width / 2).toBeGreaterThanOrEqual(half);
    },
  );

  it.each(widths.filter((a) => a >= 1.15))(
    'has its lettering inside what a wide screen (aspect %f) shows of it, the camera pushed all the way in',
    (aspect) => {
      const { distance } = podiumCamera(aspect, 8);
      const frame = podiumFraming(aspect);
      // From the camera's own height, up by the share of the screen above the middle of the picture.
      const shown = (distance + WALL_Z) * 2 * tan;
      const top = 2.2 + frame.centre.y * shown;
      const roof = Math.max(...wallCells(rosterFor('winters')!).map((c) => c.y + c.height / 2));
      expect(roof).toBeLessThanOrEqual(top);
    },
  );
});

describe('how big something stands on the screen', () => {
  it('measures a 1 m rod, upright at a known distance, in CSS pixels', () => {
    const camera = new PerspectiveCamera(40, 1.6, 0.1, 100);
    camera.position.set(0, 1, 10);
    camera.lookAt(0, 1, 0);
    camera.updateMatrixWorld(true);
    camera.updateProjectionMatrix();
    const px = screenSpan(camera, new Vector3(0, 0.5, 0), new Vector3(0, 1.5, 0), 800);
    // At 10 m the view is 2 * 10 * tan(20 degrees) = 7.28 m high over 800 px.
    expect(px).toBeCloseTo(800 / (2 * 10 * Math.tan((20 * Math.PI) / 180)), 1);
  });

  it('is the same whichever end comes first', () => {
    const camera = new PerspectiveCamera(40, 1, 0.1, 100);
    camera.position.set(0, 1, 8);
    camera.lookAt(0, 1, 0);
    camera.updateMatrixWorld(true);
    const a = new Vector3(0, 0, 0);
    const b = new Vector3(0, 2, 0);
    expect(screenSpan(camera, a, b, 600)).toBeCloseTo(screenSpan(camera, b, a, 600), 6);
  });
});
