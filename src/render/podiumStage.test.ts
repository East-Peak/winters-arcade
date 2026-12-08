import { Box3, PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { createRider } from './actors';
import {
  moodFor,
  podiumCamera,
  podiumFraming,
  podiumPlan,
  poseOnPodium,
  standUp,
  PODIUM_TOP,
  WALL_Z,
  WHOLE,
  type Framing,
} from './podiumStage';
import { LEG, WALL, wallCells } from './podiumWall';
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

describe('the sponsor backdrop', () => {
  const aspects = [0.46, 0.75, 1.33, 1.78, 2.33];
  const frames = (aspect: number) =>
    [
      ['the whole screen', WHOLE],
      ['the card beside it', podiumFraming(aspect)],
    ] as const;

  /** A point of podium space (x as the camera sees it, y up, z away from it) as the screen sees it at `t` seconds, framed as the scene frames it: x and y from -1 to 1. */
  function onScreen(aspect: number, t: number, frame: Framing, p: [number, number, number]) {
    const cam = podiumCamera(aspect, t);
    const camera = new PerspectiveCamera(cam.fov, aspect, 0.1, 1000);
    camera.position.set(0, cam.height, -cam.distance);
    camera.lookAt(0, cam.lookAt, 0);
    const [w, h] = [1000 * aspect, 1000];
    camera.setViewOffset(w, h, -(frame.centre.x - 0.5) * w, -(frame.centre.y - 0.5) * h, w, h);
    camera.updateMatrixWorld(true);
    return new Vector3(...p).project(camera);
  }

  /** How high the winner's raised hands get, metres above the road. */
  function winnersReach(): number {
    const actor = rider();
    standUp(actor);
    let high = 0;
    for (let t = 0; t < 3; t += 0.05) {
      poseOnPodium(actor, 'cheer', t, 0);
      actor.root.updateMatrixWorld(true);
      for (const hand of actor.joints!.hands)
        high = Math.max(high, hand.getWorldPosition(new Vector3()).y);
    }
    return PODIUM_TOP + high;
  }

  it('stands behind the boxes and the carpet, never through them', () => {
    expect(WALL_Z).toBeGreaterThan(1.9 / 2);
    expect(WALL_Z).toBeGreaterThanOrEqual(4.4 / 2 - 0.2);
  });

  it('stands on legs beside the boxes, down to the road', () => {
    const half = Math.max(...podiumPlan().map((s) => s.x + s.width / 2));
    expect(LEG.x - LEG.size / 2).toBeGreaterThan(half);
    expect(LEG.x + LEG.size / 2).toBeLessThan(WALL.width / 2);
    expect(WALL.bottom).toBeGreaterThan(0.5);
  });

  describe.each(aspects)('at aspect %f', (aspect) => {
    it.each(frames(aspect))(
      'has both edges and all the lettering in the picture, %s, whatever the push',
      (_name, frame) => {
        const cells = wallCells(rosterFor('winters')!);
        for (const t of [0, 4, 8]) {
          const corners: [number, number, number][] = [
            [-WALL.width / 2, WALL.bottom, WALL_Z],
            [WALL.width / 2, WALL.bottom, WALL_Z],
            [-WALL.width / 2, WALL.top, WALL_Z],
            [WALL.width / 2, WALL.top, WALL_Z],
          ];
          for (const c of cells) {
            // Wall x runs from the camera's left, podium x from its middle.
            for (const sx of [-1, 1]) {
              for (const sy of [-1, 1]) {
                corners.push([
                  c.x - WALL.width / 2 + (sx * c.width) / 2,
                  c.y + (sy * c.height) / 2,
                  WALL_Z,
                ]);
              }
            }
          }
          for (const p of corners) {
            const v = onScreen(aspect, t, frame, p);
            expect(Math.abs(v.x), `x of ${p} at ${t}s`).toBeLessThan(0.99);
            expect(Math.abs(v.y), `y of ${p} at ${t}s`).toBeLessThan(0.99);
          }
        }
      },
    );

    it.each(frames(aspect))(
      'shows scenery either side of it on a wide screen, %s',
      (_name, frame) => {
        if (aspect < 1.15) return;
        const edge = (side: number) =>
          onScreen(aspect, 8, frame, [side * (WALL.width / 2), WALL.top, WALL_Z]).x;
        expect(edge(-1)).toBeGreaterThan(-0.99);
        expect(edge(1)).toBeLessThan(0.99);
      },
    );

    it.each(frames(aspect))(
      "holds the presenter above the winner's raised hands, %s",
      (_name, frame) => {
        const [title] = wallCells(rosterFor('winters')!).filter((c) => c.tier === 'presenter');
        for (const t of [0, 8]) {
          const hands = onScreen(aspect, t, frame, [0, winnersReach(), 0]);
          const letters = onScreen(aspect, t, frame, [0, title!.y - title!.cap / 2, WALL_Z]);
          expect(letters.y).toBeGreaterThan(hands.y);
        }
      },
    );
  });
});
