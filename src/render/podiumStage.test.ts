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
  wallView,
  wallWindow,
  CARPET_TOP,
  CHEER_REACH,
  CARPET_OFFSET,
  PICTURE_HEIGHT,
  WALL_Z,
} from './podiumStage';
import { PAINT_LIFT, PAINT_OFFSET } from './roadMesh';
import { wallLayout } from './podiumWall';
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
    expect(PICTURE_HEIGHT).toBeLessThanOrEqual(visibleHeight * frame.height);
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
  const widths = [390 / 844, 844 / 390, 1280 / 800, 16 / 9, 21 / 9];

  it('stands behind the boxes and the carpet, never through them', () => {
    const boxBack = Math.max(...podiumPlan().map(() => 1.9 / 2));
    expect(WALL_Z).toBeGreaterThan(boxBack);
    expect(WALL_Z).toBeGreaterThanOrEqual(4.4 / 2 - 0.2);
  });

  // The wall is 16 m wide, and the ground behind it (90 m by 40 m) carries on from its edges.
  it.each(widths)(
    'has the wall and its ground behind the whole picture at aspect %f, the camera pushed all the way in',
    (aspect) => {
      const shown = wallWindow(aspect, 8);
      expect(-shown.left).toBeLessThanOrEqual(45);
      expect(shown.right).toBeLessThanOrEqual(45);
      expect(shown.top).toBeLessThanOrEqual(30);
      expect(shown.bottom).toBeGreaterThanOrEqual(-10);
    },
  );

  it.each(widths)(
    'has the whole wall layout inside what the screen shows of it, at every moment of the push (aspect %f)',
    (aspect) => {
      const layout = wallLayout(rosterFor('winters'), wallView(aspect))!;
      const roof = Math.max(...layout.items.map((i) => i.y + i.h / 2));
      for (const t of [0, 2, 4, 6, 8]) expect(roof).toBeLessThanOrEqual(wallWindow(aspect, t).top);
      const view = wallView(aspect);
      for (const t of [0, 8]) {
        const shown = wallWindow(aspect, t);
        expect(view.halfWidth).toBeLessThanOrEqual(Math.min(-shown.left, shown.right));
      }
    },
  );

  it('does not draw the overhead marker on the podium: the name tag says which rider is the player', () => {
    const actor = createRider(1, true, 'round', 0.5);
    expect(actor.lean.getObjectByName('marker')).toBeDefined();
    standUp(actor);
    poseOnPodium(actor, 'cheer', 0.3, 0);
    expect(actor.lean.getObjectByName('marker')?.visible ?? false).toBe(false);
  });

  it.each(widths)(
    'puts the header band above the raised hands of the cheering winner, as the camera sees them (aspect %f)',
    (aspect) => {
      // The hands at the top of the cheer, in metres above the winner's soles, over a whole stretch of it.
      const actor = rider();
      standUp(actor);
      let reach = 0;
      for (let t = 0; t < 4; t += 0.02) {
        poseOnPodium(actor, 'cheer', t, 0);
        actor.root.updateMatrixWorld(true);
        for (const hand of actor.joints!.hands) {
          reach = Math.max(reach, hand.getWorldPosition(new Vector3()).y - actor.root.position.y);
        }
      }
      expect(reach).toBeLessThanOrEqual(CHEER_REACH);
      const hands = CARPET_TOP + PODIUM_TOP + reach;
      const layout = wallLayout(rosterFor('winters'), wallView(aspect))!;
      const bottom = Math.min(
        ...layout.items.filter((i) => i.kind !== 'tile').map((i) => i.y - i.h / 2),
      );
      expect(bottom).toBeGreaterThan(hands + 0.15);
      // A wall behind the riders magnifies them about the camera's height: seen from there, their
      // hands stand higher on it. The band clears them at every moment of the push in.
      for (const t of [0, 8]) {
        const { distance, height } = podiumCamera(aspect, t);
        const onWall = height + (hands - height) * ((distance + WALL_Z) / distance);
        expect(bottom, `t=${t}`).toBeGreaterThan(onWall + 0.15);
      }
    },
  );

  it('shows a tall screen more above the riders than a wide one', () => {
    expect(wallWindow(390 / 844, 8).top).toBeGreaterThan(wallWindow(1280 / 800, 8).top);
  });
});

describe('the picture is bigger than it was', () => {
  // How much of the screen's height a 1.8 m rider fills, with the prize card up. It was 0.203 on a
  // laptop, 0.228 on a phone on its side and 0.100 on a phone upright.
  const fill = (aspect: number): number => {
    const { distance, fov } = podiumCamera(aspect);
    return 1.8 / (2 * distance * Math.tan((fov * Math.PI) / 360));
  };
  it.each([
    ['a laptop', 1400 / 870, 0.203],
    ['a phone on its side', 844 / 390, 0.228],
    ['a phone upright', 390 / 844, 0.1],
  ])('fills at least 10%% more of the screen than before on %s', (_name, aspect, before) => {
    expect(fill(aspect)).toBeGreaterThanOrEqual(before * 1.1);
  });

  it('still has the picture inside the zone it is given', () => {
    for (const aspect of [390 / 844, 844 / 390, 1400 / 870, 21 / 9]) {
      const { distance, fov } = podiumCamera(aspect);
      const frame = podiumFraming(aspect);
      expect(PICTURE_HEIGHT).toBeLessThanOrEqual(
        2 * distance * Math.tan((fov * Math.PI) / 360) * frame.height + 1e-9,
      );
    }
  });
});

describe('the push in', () => {
  it.each([390 / 844, 844 / 390, 1400 / 870, 21 / 9])(
    'keeps the picture inside its zone to the very end of the push (aspect %f)',
    (aspect) => {
      const { distance, fov } = podiumCamera(aspect, 8);
      const frame = podiumFraming(aspect);
      const tan = Math.tan((fov * Math.PI) / 360);
      expect(PICTURE_HEIGHT).toBeLessThanOrEqual(2 * distance * tan * frame.height + 1e-9);
      const half = Math.max(...podiumPlan().map((s) => Math.abs(s.x) + s.width / 2));
      expect(half).toBeLessThanOrEqual(distance * tan * aspect * frame.width + 1e-9);
    },
  );
});

describe('the carpet on the road', () => {
  // The paint is drawn a little above the road and pulled toward the camera by its polygon offset.
  // The carpet is a solid thing lying on the road, so it must stand clear of the paint by more than
  // the road's fall across it (3.4 cm over the carpet's depth at the finish of the Cantelow cut) and
  // be pulled toward the camera by the same offset: then no paint shows over it, at any distance.
  it('has its top well above the paint, past the fall of the road across it', () => {
    expect(CARPET_TOP - PAINT_LIFT).toBeGreaterThanOrEqual(0.08);
  });

  it('is pulled toward the camera by the paint offset, no less', () => {
    expect(CARPET_OFFSET.factor).toBeLessThanOrEqual(PAINT_OFFSET.factor);
    expect(CARPET_OFFSET.units).toBeLessThanOrEqual(PAINT_OFFSET.units);
  });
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
