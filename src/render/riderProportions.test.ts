import { Box3, Mesh, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { labDefaults, riderView } from '../riderlab/labState';
import { createRider, type RiderActor } from './actors';
import {
  BIKE,
  FOREARM,
  HELMET,
  LIMB_RADIUS,
  THIGH,
  UPPER_ARM,
  SHIN,
  SLEEVE_RADIUS,
  TUBE_RADIUS,
} from './riderRound';
import { poseRider } from './riderPose';

const deg = (r: number): number => (r * 180) / Math.PI;
const dist = (a: readonly number[], b: readonly number[]): number =>
  Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!);

/** A round rider at life proportions, posed. */
function posed(pose: string, crank: number): RiderActor {
  const actor = createRider(1, false, 'round', 0);
  poseRider(actor, riderView({ ...labDefaults(), pose: pose as 'seated', crank }), 0.3, 0);
  actor.root.updateMatrixWorld(true);
  return actor;
}
const inLean = (actor: RiderActor, v: Vector3): Vector3 => actor.lean.worldToLocal(v.clone());
const link = (actor: RiderActor, name: string) =>
  actor.joints!.links().find((l) => l.name === name)!;

describe('the bike has the proportions of a 56 cm race road bike', () => {
  const diameter = BIKE.wheelRadius * 2;

  it('has a wheelbase of about 1.46 wheel diameters', () => {
    expect(BIKE.wheelbase / diameter).toBeGreaterThan(1.42);
    expect(BIKE.wheelbase / diameter).toBeLessThan(1.5);
  });

  it('puts the saddle about 1.09 wheel diameters above the bracket, a little under it so the leg is not locked', () => {
    const saddleHeight = dist(BIKE.bottomBracket, BIKE.saddleTop);
    expect(saddleHeight / diameter).toBeGreaterThan(1.03);
    expect(saddleHeight / diameter).toBeLessThan(1.12);
  });

  it('has a seat tube at 73.5 degrees and a head tube at 73, nearly parallel', () => {
    // Both tubes lean back going up: z grows toward the rear.
    const seat = Math.atan2(
      BIKE.seatTubeTop[0] - BIKE.bottomBracket[0],
      BIKE.seatTubeTop[1] - BIKE.bottomBracket[1],
    );
    const head = Math.atan2(
      BIKE.headTubeTop[0] - BIKE.headTubeBottom[0],
      BIKE.headTubeTop[1] - BIKE.headTubeBottom[1],
    );
    expect(deg(seat)).toBeCloseTo(73.5, 0);
    expect(deg(head)).toBeCloseTo(73, 0);
    expect(Math.abs(deg(seat) - deg(head))).toBeLessThan(1.5);
  });

  it('has a top tube level or sloping down toward the rear by no more than 5 degrees', () => {
    const { front, rear } = BIKE.topTube;
    const slope = deg(Math.atan2(front[0] - rear[0], rear[1] - front[1]));
    expect(slope).toBeGreaterThanOrEqual(-0.1);
    expect(slope).toBeLessThanOrEqual(5);
  });

  it('shows only a short steerer above the head tube, level with the top tube, and a stem that does not rise', () => {
    const stack = BIKE.steererTop[0] - BIKE.headTubeTop[0];
    expect(stack).toBeGreaterThanOrEqual(0.02);
    expect(stack).toBeLessThan(0.04);
    // The steerer's top is within 4 cm of the top of the top tube where it meets the head tube.
    const topTubeTop = BIKE.topTube.front[0] + BIKE.topTube.radius;
    expect(Math.abs(BIKE.steererTop[0] - topTubeTop)).toBeLessThanOrEqual(0.04);
    // The stem runs from the steerer to the bar clamp: level to 8 degrees down, never up.
    expect(BIKE.barClamp[0]).toBeLessThanOrEqual(BIKE.steererTop[0]);
    const stem = deg(
      Math.atan2(BIKE.barClamp[0] - BIKE.steererTop[0], BIKE.steererTop[1] - BIKE.barClamp[1]),
    );
    expect(stem).toBeLessThanOrEqual(0);
    expect(stem).toBeGreaterThanOrEqual(-8);
  });

  it('has a modern compact 36 cm bar, 12 cm deep, with the hoods 8 to 14 cm under the saddle top (the saddle is 2 cm lower than the nominal fit so the leg is not locked)', () => {
    expect(BIKE.barWidth).toBeCloseTo(0.36);
    expect(BIKE.barDrop).toBeGreaterThan(0.11);
    expect(BIKE.barDrop).toBeLessThanOrEqual(0.125);
    const under = BIKE.saddleTop[0] - BIKE.hood[0];
    expect(under).toBeGreaterThan(0.075);
    expect(under).toBeLessThan(0.14);
  });

  it('keeps the rear tire a hair off the seat tube and the front tire off the down tube', () => {
    const distToLine = (
      p: readonly number[],
      a: readonly number[],
      b: readonly number[],
    ): number => {
      const dy = b[0]! - a[0]!;
      const dz = b[1]! - a[1]!;
      return Math.abs((p[0]! - a[0]!) * dz - (p[1]! - a[1]!) * dy) / Math.hypot(dy, dz);
    };
    const rear =
      distToLine(BIKE.rearAxle, BIKE.bottomBracket, BIKE.seatTubeTop) -
      BIKE.wheelRadius -
      TUBE_RADIUS.seat;
    expect(rear).toBeGreaterThan(-0.005);
    expect(rear).toBeLessThan(0.03);
    const front =
      distToLine(BIKE.frontAxle, BIKE.bottomBracket, BIKE.downTubeFront) -
      BIKE.wheelRadius -
      TUBE_RADIUS.down;
    expect(front).toBeGreaterThan(0.018);
  });

  it('uses chunky modern tube sizes: an aero down tube, thick seat tube, stays and fork not thin', () => {
    expect(TUBE_RADIUS.down * 2).toBeGreaterThanOrEqual(0.05);
    expect(TUBE_RADIUS.seat * 2).toBeGreaterThanOrEqual(0.04);
    expect(TUBE_RADIUS.top * 2).toBeGreaterThanOrEqual(0.035);
    expect(TUBE_RADIUS.stay * 2).toBeGreaterThanOrEqual(0.02);
    expect(TUBE_RADIUS.fork * 2).toBeGreaterThanOrEqual(0.028);
  });

  it('has bar tops level with the stem: from the clamp to the hood the bar rises at most 5 degrees, never falls, and the hood does not climb', () => {
    const rise = deg(
      Math.atan2(BIKE.hoodStart[0] - BIKE.barClamp[0], BIKE.barClamp[1] - BIKE.hoodStart[1]),
    );
    expect(rise).toBeGreaterThanOrEqual(-1);
    expect(rise).toBeLessThanOrEqual(5);
    // The hood body runs level along its top to a horn 3 to 4 cm tall at the front.
    const hoodRise = deg(
      Math.atan2(BIKE.hoodFront[0] - BIKE.hoodStart[0], BIKE.hoodStart[1] - BIKE.hoodFront[1]),
    );
    expect(Math.abs(hoodRise)).toBeLessThanOrEqual(5);
    expect(BIKE.hornHeight).toBeGreaterThanOrEqual(0.035);
    expect(BIKE.hornHeight).toBeLessThanOrEqual(0.045);
    expect(BIKE.hoodLength).toBeGreaterThan(0.1);
    expect(BIKE.hoodLength).toBeLessThan(0.115);
  });

  it('sits the rider on the back two thirds of the saddle, with nothing of it behind the rump', () => {
    const a = posed('seated', 0);
    const body = a.joints!.body;
    const pos = body.geometry.getAttribute('position');
    const v = new Vector3();
    let rump = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      if (v.y > 0.56) continue;
      body.localToWorld(v);
      a.lean.worldToLocal(v);
      rump = Math.max(rump, v.z);
    }
    const tail = BIKE.saddleCenter[1] + BIKE.saddleLength / 2;
    const nose = BIKE.saddleCenter[1] - BIKE.saddleLength / 2;
    expect(tail).toBeLessThanOrEqual(rump + 0.01);
    // The nose shows in front of the hip joint, between the thighs.
    const hip = inLean(a, a.legs[0].parent!.getWorldPosition(new Vector3()));
    expect(hip.z - nose).toBeGreaterThan(0.12);
  });
});

describe('the rider has the proportions of an adult', () => {
  it('has limbs of the stated lengths', () => {
    expect(THIGH + SHIN).toBeGreaterThan(0.85);
    expect(UPPER_ARM).toBeCloseTo(0.31);
    expect(FOREARM).toBeCloseTo(0.26);
  });

  it('has hip joints 18 cm apart, shoulder joints 34 cm apart, and a trunk 0.50 from hip to shoulder', () => {
    const a = posed('seated', 0);
    const l = inLean(a, a.legs[0].parent!.getWorldPosition(new Vector3()));
    const r = inLean(a, a.legs[1].parent!.getWorldPosition(new Vector3()));
    expect(r.x - l.x).toBeCloseTo(0.18, 2);
    const sl = link(a, 'left shoulder').a;
    const sr = link(a, 'right shoulder').a;
    expect(sr.x - sl.x).toBeCloseTo(0.34, 2);
    const hip = new Vector3(0, l.y, l.z);
    const shoulder = new Vector3(0, sr.y, sr.z);
    const trunk = hip.distanceTo(shoulder);
    expect(trunk).toBeGreaterThan(0.48);
    expect(trunk).toBeLessThan(0.52);
    expect(trunk / THIGH).toBeLessThanOrEqual(1.15);
  });

  it('keeps the visible trunk, rump to shoulder top, within 1.35 thighs and the rump within 6 cm behind the hip', () => {
    const a = posed('seated', 0);
    const hipMid = inLean(a, a.legs[0].parent!.getWorldPosition(new Vector3()));
    hipMid.x = 0;
    const shoulder = link(a, 'right shoulder').a.clone();
    shoulder.x = 0;
    const along = shoulder.clone().sub(hipMid).normalize();
    const body = a.joints!.body;
    const pos = body.geometry.getAttribute('position');
    const v = new Vector3();
    let lo = Infinity;
    let hi = -Infinity;
    let behind = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      // The trunk: torso-local height up to the top of the shoulders, leaving the neck out.
      if (v.y > 0.56) continue;
      body.localToWorld(v);
      a.lean.worldToLocal(v);
      const p = v.clone().sub(hipMid).dot(along);
      lo = Math.min(lo, p);
      hi = Math.max(hi, p);
      behind = Math.max(behind, v.z - hipMid.z);
    }
    expect(hi - lo).toBeLessThanOrEqual(1.35 * THIGH);
    expect(behind).toBeLessThanOrEqual(0.06);
  });

  it('sits the hip joint about 9 cm above the saddle top, on its back two thirds', () => {
    const a = posed('seated', 0);
    const hip = inLean(a, a.legs[0].parent!.getWorldPosition(new Vector3()));
    expect(hip.y - BIKE.saddleTop[0]).toBeGreaterThan(0.08);
    expect(hip.y - BIKE.saddleTop[0]).toBeLessThan(0.1);
    // On the back two thirds of the saddle: the hip is behind the saddle's middle, not ahead of it.
    expect(hip.z - BIKE.saddleCenter[1]).toBeGreaterThan(0.03);
    expect(hip.z - BIKE.saddleCenter[1]).toBeLessThan(0.09);
  });

  it('keeps the knee bent about 30 degrees at the bottom of the stroke and the thigh below horizontal at the top', () => {
    let minBend = Infinity;
    let maxBend = -Infinity;
    let topThigh = 0;
    for (let crank = 0; crank < 360; crank += 5) {
      const a = posed('seated', (crank * Math.PI) / 180);
      const hip = inLean(a, a.legs[0].parent!.getWorldPosition(new Vector3()));
      const knee = inLean(a, a.joints!.knees[0].getWorldPosition(new Vector3()));
      const ankle = inLean(a, a.joints!.ankles[0].getWorldPosition(new Vector3()));
      const interior = deg(knee.clone().sub(hip).angleTo(knee.clone().sub(ankle)));
      const bend = 180 - interior;
      minBend = Math.min(minBend, bend);
      maxBend = Math.max(maxBend, bend);
      // The thigh's angle below horizontal when the leg's pedal is at the top (crank 0 for leg 0).
      if (crank === 0) topThigh = deg(Math.atan2(hip.y - knee.y, Math.abs(hip.z - knee.z)));
    }
    expect(minBend).toBeGreaterThan(25);
    expect(minBend).toBeLessThan(40);
    expect(maxBend).toBeGreaterThan(90);
    expect(topThigh).toBeGreaterThanOrEqual(-5);
    expect(topThigh).toBeLessThanOrEqual(35);
  });

  it('holds a low, rounded back: about 26 degrees chord on the hoods, 16 on the rivet, 14 to 20 in the drops', () => {
    const angle = (pose: string): number => {
      const a = posed(pose, 0);
      const hip = inLean(a, a.legs[0].parent!.getWorldPosition(new Vector3()));
      const sh = link(a, 'right shoulder').a;
      return deg(Math.atan2(sh.y - hip.y, hip.z - sh.z));
    };
    expect(angle('seated')).toBeGreaterThan(23);
    expect(angle('seated')).toBeLessThan(29);
    expect(angle('rivet')).toBeGreaterThan(12);
    expect(angle('rivet')).toBeLessThan(20);
    expect(angle('drops')).toBeGreaterThan(12);
    expect(angle('drops')).toBeLessThan(21);
  });

  it('bends the elbows about 85 degrees on the rivet and about 30 in the drops', () => {
    const bendOf = (pose: string): number => {
      const a = posed(pose, 0);
      const shoulder = link(a, 'right shoulder').a;
      const elbow = inLean(a, a.joints!.hands[1].parent!.getWorldPosition(new Vector3()));
      const hand = inLean(a, a.joints!.hands[1].getWorldPosition(new Vector3()));
      return 180 - deg(shoulder.clone().sub(elbow).angleTo(hand.clone().sub(elbow)));
    };
    expect(bendOf('rivet')).toBeGreaterThan(70);
    expect(bendOf('rivet')).toBeLessThan(100);
    expect(bendOf('drops')).toBeGreaterThan(20);
    expect(bendOf('drops')).toBeLessThan(45);
  });

  it('bends the elbows clearly on the hoods, 35 to 45 degrees', () => {
    const a = posed('seated', 0);
    const shoulder = link(a, 'right shoulder').a;
    const elbow = inLean(a, a.joints!.hands[1].parent!.getWorldPosition(new Vector3()));
    const hand = inLean(a, a.joints!.hands[1].getWorldPosition(new Vector3()));
    const bend = 180 - deg(shoulder.clone().sub(elbow).angleTo(hand.clone().sub(elbow)));
    expect(bend).toBeGreaterThan(33);
    expect(bend).toBeLessThan(48);
  });

  it('has a head 23 cm tall and 15.5 wide under a smooth shell standing 3 to 4 cm off it', () => {
    const a = posed('seated', 0);
    const head = a.torso.getObjectByName('head')!.parent!;
    const box = new Box3();
    head.traverse((n) => {
      if (n instanceof Mesh) box.expandByObject(n);
    });
    const size = box.getSize(new Vector3());
    // Scaled by the actor's 1.3 * 1.15 on the way to world space.
    const k = a.lean.scale.x;
    expect(size.x / k).toBeGreaterThan(0.18);
    expect(size.x / k).toBeLessThan(0.25);
    expect(size.y / k).toBeGreaterThan(0.23);
    expect(size.y / k).toBeLessThan(0.32);
  });
});

describe('the face is one egg with one strong feature', () => {
  it('has a single rounded chin, no two-lobed bottom, and a sunglasses shield across the upper face', () => {
    const a = posed('seated', 0);
    const headGroup = a.torso.getObjectByName('head')!.parent!;
    const mesh = headGroup.children.find((c) => c instanceof Mesh) as Mesh;
    const pos = mesh.geometry.getAttribute('position');
    const color = mesh.geometry.getAttribute('color');
    const v = new Vector3();
    let chinWidth = 0;
    let dark = 0;
    let darkMin = Infinity;
    let darkMax = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      if (v.y < -0.09) chinWidth = Math.max(chinWidth, Math.abs(v.x));
      const lum = color.getX(i) + color.getY(i) + color.getZ(i);
      if (lum < 0.1 && v.y > -0.03 && v.y < 0.06) {
        dark++;
        darkMin = Math.min(darkMin, v.x);
        darkMax = Math.max(darkMax, v.x);
      }
    }
    expect(chinWidth).toBeLessThan(0.04);
    expect(dark).toBeGreaterThan(6);
    // The shield wraps nearly to both temples.
    expect(darkMax - darkMin).toBeGreaterThan(0.13);
  });

  it('has no chin-strap rods down the cheeks', () => {
    const a = posed('seated', 0);
    const headGroup = a.torso.getObjectByName('head')!.parent!;
    const mesh = headGroup.children.find((c) => c instanceof Mesh) as Mesh;
    const pos = mesh.geometry.getAttribute('position');
    const color = mesh.geometry.getAttribute('color');
    const v = new Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const lum = color.getX(i) + color.getY(i) + color.getZ(i);
      // Dark vertices below the shield and off the middle would be strap or cleft.
      if (lum < 0.1 && v.y < -0.04) expect(Math.abs(v.x)).toBeLessThan(0.02);
    }
  });
});

describe('the figure reads as a cyclist from behind and the side', () => {
  it('has big thighs and thin arms: a thigh at least 1.8 times as thick as the upper arm', () => {
    expect(LIMB_RADIUS.thigh / LIMB_RADIUS.upperArm).toBeGreaterThanOrEqual(1.8);
    expect(LIMB_RADIUS.forearmWrist).toBeLessThanOrEqual(0.03);
    expect(LIMB_RADIUS.calf * 2).toBeGreaterThan(0.1);
    expect(LIMB_RADIUS.ankle * 2).toBeLessThan(0.075);
  });

  it('holds the head forward of the shoulder joints by 13 to 16 cm on the hoods, and further forward in the drops', () => {
    const a = posed('seated', 0);
    const head = inLean(
      a,
      a.torso.getObjectByName('head')!.parent!.getWorldPosition(new Vector3()),
    );
    const shoulder = link(a, 'right shoulder').a;
    expect(shoulder.z - head.z).toBeGreaterThan(0.13);
    expect(shoulder.z - head.z).toBeLessThan(0.16);
    // The neck continues the line of the upper back: it leaves the shoulders going forward, less than
    // 40 degrees above horizontal on the hoods.
    const rise = deg(Math.atan2(head.y - shoulder.y, shoulder.z - head.z));
    expect(rise).toBeLessThan(42);
    expect(rise).toBeGreaterThan(5);
    const drops = posed('drops', 0);
    const dh = inLean(
      drops,
      drops.torso.getObjectByName('head')!.parent!.getWorldPosition(new Vector3()),
    );
    const ds = link(drops, 'right shoulder').a;
    expect(ds.z - dh.z).toBeGreaterThan(shoulder.z - head.z);
  });

  it('keeps the elbows at or inside shoulder width and the hands no wider than the hips', () => {
    const a = posed('seated', 0);
    const elbow = inLean(a, a.joints!.hands[1].parent!.getWorldPosition(new Vector3()));
    const hand = inLean(a, a.joints!.hands[1].getWorldPosition(new Vector3()));
    const shoulder = link(a, 'right shoulder').a;
    expect(elbow.x).toBeLessThanOrEqual(shoulder.x + 0.005);
    expect(hand.x).toBeCloseTo(0.17, 2);
  });

  it('tapers: chest about 0.32 wide, waist 0.27, hips 0.33 (outer, at life), the back not a rectangle', () => {
    const a = posed('seated', 0);
    const body = a.joints!.body;
    const pos = body.geometry.getAttribute('position');
    const widthAt = (lo: number, hi: number): number => {
      let w = 0;
      const v = new Vector3();
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i);
        if (v.y >= lo && v.y <= hi) w = Math.max(w, Math.abs(v.x));
      }
      return w * 2;
    };
    expect(widthAt(-0.03, 0.04)).toBeGreaterThan(0.31);
    expect(widthAt(-0.03, 0.04)).toBeLessThan(0.35);
    expect(widthAt(0.19, 0.21)).toBeGreaterThan(0.25);
    expect(widthAt(0.19, 0.21)).toBeLessThan(0.29);
    expect(widthAt(0.34, 0.38)).toBeGreaterThan(0.3);
    expect(widthAt(0.34, 0.38)).toBeLessThan(0.34);
    // The waist is narrower than both the hips and the chest.
    expect(widthAt(0.19, 0.21)).toBeLessThan(widthAt(-0.03, 0.04) - 0.04);
    expect(widthAt(0.19, 0.21)).toBeLessThan(widthAt(0.34, 0.38) - 0.03);
  });

  it('blends the shoulder: the torso widens into the deltoid, the arm starts inside it, a trapezius slopes from the neck', () => {
    const a = posed('seated', 0);
    const body = a.joints!.body;
    const pos = body.geometry.getAttribute('position');
    const halfAt = (lo: number, hi: number): number => {
      let w = 0;
      const v = new Vector3();
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i);
        if (v.y >= lo && v.y <= hi) w = Math.max(w, Math.abs(v.x));
      }
      return w;
    };
    const shoulder = link(a, 'right shoulder');
    // The shoulder joint is inside the torso's outline at the shoulders.
    expect(halfAt(0.45, 0.5)).toBeGreaterThan(shoulder.a.x);
    // The outline narrows from the shoulder up to the neck: a slope, not a shelf.
    expect(halfAt(0.52, 0.56)).toBeLessThan(halfAt(0.44, 0.5) - 0.06);
    // Sleeve no more than 0.085 wide, no ball wider than that plus 1 cm, deltoid to deltoid at most 0.44.
    expect(SLEEVE_RADIUS * 2).toBeLessThanOrEqual(0.085);
    expect(shoulder.ball).toBeLessThanOrEqual(SLEEVE_RADIUS + 0.01);
    expect((shoulder.a.x + SLEEVE_RADIUS) * 2).toBeLessThanOrEqual(0.44);
  });
});

describe('the bar is a modern compact aero bar', () => {
  it('has a reach of about 8 cm and a drop of 12 cm, never over 12.5', () => {
    expect(BIKE.barReach).toBeGreaterThan(0.07);
    expect(BIKE.barReach).toBeLessThan(0.09);
    expect(BIKE.barDrop).toBeLessThanOrEqual(0.125);
  });

  it('ends in a short 4 to 5 cm drop tail angled 8 to 12 degrees down toward the rear, not past the clamp line', () => {
    expect(BIKE.tail.length).toBeGreaterThanOrEqual(0.04);
    expect(BIKE.tail.length).toBeLessThanOrEqual(0.05);
    expect(BIKE.tail.angle).toBeGreaterThanOrEqual(8);
    expect(BIKE.tail.angle).toBeLessThanOrEqual(12.5);
    // z grows toward the rear: the tail end may sit a hair behind the clamp at most.
    expect(BIKE.tail.end[1] - BIKE.barClamp[1]).toBeLessThanOrEqual(0.01);
  });

  it('has flattened aero tops 3.2 cm front to back and 1.6 cm tall, and a drop that flares to 0.40', () => {
    expect(BIKE.topsSection[0]).toBeCloseTo(0.032);
    expect(BIKE.topsSection[1]).toBeCloseTo(0.016);
    expect(BIKE.dropWidth).toBeCloseTo(0.4);
  });

  it('puts the hands 0.34 apart on hoods toed in about 8 degrees, the shoulders staying 0.34 apart', () => {
    expect(BIKE.handSpacing).toBeCloseTo(0.34, 2);
    expect(BIKE.hoodToeIn).toBeGreaterThan(7);
    expect(BIKE.hoodToeIn).toBeLessThan(9);
  });

  it('has a tall hood with a 4 cm horn and a brake lever blade about 10 cm long hanging in front of the drop', () => {
    expect(BIKE.lever.length).toBeGreaterThan(0.09);
    expect(BIKE.lever.length).toBeLessThan(0.115);
    // The blade hangs ahead of the farthest-forward point of the bend (forward is -z).
    expect(BIKE.lever.top[1]).toBeLessThan(BIKE.barClamp[1] - BIKE.barReach);
    expect(BIKE.lever.bottom[0]).toBeLessThan(BIKE.lever.top[0] - 0.09);
  });
});

describe('the wheels, brakes and drivetrain read as a modern bike', () => {
  const bike = (): ReturnType<typeof posed> => posed('seated', 0);

  it('has a solid dark 50 mm rim with the tire on it and no radial gap between them', () => {
    expect(BIKE.rim.depth).toBeCloseTo(0.05);
    expect(BIKE.rim.outer - BIKE.rim.inner).toBeCloseTo(0.05);
    expect(BIKE.rim.tireInner).toBeCloseTo(BIKE.rim.outer, 5);
    const a = bike();
    const tire = a.joints!.wheels[0].getObjectByName('tire') as Mesh;
    // The rim's profile is closed (a solid band): every radius from inner to tire crown is present.
    const pos = tire.geometry.getAttribute('position');
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      const r = Math.hypot(pos.getY(i), pos.getZ(i));
      if (r > 0.1) lo = Math.min(lo, r);
      hi = Math.max(hi, r);
    }
    expect(lo).toBeCloseTo(BIKE.rim.inner, 2);
    expect(hi).toBeCloseTo(BIKE.wheelRadius, 2);
  });

  it('has a hub shell about 5 cm across at each wheel center', () => {
    const a = bike();
    for (const wheel of a.joints!.wheels) {
      const hub = wheel.getObjectByName('hub') as Mesh;
      hub.geometry.computeBoundingBox();
      const size = hub.geometry.boundingBox!.getSize(new Vector3());
      expect(size.y).toBeGreaterThan(0.045);
      expect(size.y).toBeLessThan(0.065);
      const c = hub.geometry.boundingBox!.getCenter(new Vector3());
      expect(Math.hypot(c.y, c.z)).toBeLessThan(0.005);
    }
  });

  it('has a 0.16 m mid-gray disc rotor on the left of each hub, concentric with it, double-sided', () => {
    const a = bike();
    for (const wheel of a.joints!.wheels) {
      const rotor = wheel.getObjectByName('rotor') as Mesh;
      rotor.geometry.computeBoundingBox();
      const box = rotor.geometry.boundingBox!;
      const size = box.getSize(new Vector3());
      expect(size.y).toBeCloseTo(0.16, 2);
      expect(size.z).toBeCloseTo(0.16, 2);
      const c = box.getCenter(new Vector3());
      expect(Math.hypot(c.y, c.z)).toBeLessThan(0.003);
      expect(c.x).toBeLessThan(0); // the left (non-drive) side
      expect((rotor.material as { side: number }).side).toBe(2); // DoubleSide
    }
  });

  it('has a brake caliper block on the left fork leg and the left chainstay, and no rim brake', () => {
    const a = bike();
    const front = a.root.getObjectByName('caliper front') as Mesh;
    const rear = a.root.getObjectByName('caliper rear') as Mesh;
    for (const c of [front, rear]) {
      c.geometry.computeBoundingBox();
      const size = c.geometry.boundingBox!.getSize(new Vector3());
      expect(Math.max(size.x, size.y, size.z)).toBeGreaterThan(0.05);
      expect(Math.max(size.x, size.y, size.z)).toBeLessThan(0.075);
    }
    expect(a.root.getObjectByName('rim brake')).toBeUndefined();
  });

  it('has dark 172.5 mm crank arms, not the sock or shoe color, with a chainring centered on the bracket', () => {
    const a = bike();
    const crank = a.root.getObjectByName('crank') as Mesh;
    const color = crank.geometry.getAttribute('color');
    const pos = crank.geometry.getAttribute('position');
    let maxReach = 0;
    for (let i = 0; i < pos.count; i++) {
      // A chainring vertex is within 0.11 of the axis; an arm reaches out to the crank length.
      maxReach = Math.max(maxReach, Math.hypot(pos.getY(i), pos.getZ(i)));
    }
    expect(maxReach).toBeGreaterThan(0.17);
    expect(maxReach).toBeLessThan(0.2);
    for (let i = 0; i < color.count; i++) {
      expect(color.getX(i) + color.getY(i) + color.getZ(i)).toBeLessThan(0.8);
    }
    const ring = a.root.getObjectByName('chainring') as Mesh;
    ring.geometry.computeBoundingBox();
    const box = ring.geometry.boundingBox!;
    expect(box.getSize(new Vector3()).y).toBeCloseTo(0.2, 2);
    const c = box.getCenter(new Vector3());
    expect(Math.hypot(c.y, c.z)).toBeLessThan(0.003);
    expect(c.x).toBeGreaterThan(0); // the drive (right) side
  });

  it('has a chain, a 9 cm cassette and a rear derailleur hanging 8 cm under the rear axle', () => {
    const a = bike();
    expect(a.root.getObjectByName('chain')).toBeDefined();
    const cassette = a.joints!.wheels[0].getObjectByName('cassette') as Mesh;
    cassette.geometry.computeBoundingBox();
    expect(cassette.geometry.boundingBox!.getSize(new Vector3()).y).toBeCloseTo(0.09, 2);
    const d = a.root.getObjectByName('derailleur') as Mesh;
    d.geometry.computeBoundingBox();
    const axleY = BIKE.rearAxle[0];
    expect(axleY - d.geometry.boundingBox!.getCenter(new Vector3()).y).toBeGreaterThan(0.06);
    expect(axleY - d.geometry.boundingBox!.getCenter(new Vector3()).y).toBeLessThan(0.1);
  });

  it('puts a 9 x 6 x 1.5 cm pedal under the ball of each foot, through a full revolution', () => {
    for (let crank = 0; crank < 360; crank += 30) {
      const a = posed('seated', (crank * Math.PI) / 180);
      for (const i of [0, 1] as const) {
        const pedal = a.joints!.pedals[i];
        const block = pedal.getObjectByName('pedal') as Mesh;
        block.geometry.computeBoundingBox();
        const size = block.geometry.boundingBox!.getSize(new Vector3());
        expect(size.x).toBeCloseTo(0.06, 2);
        expect(size.y).toBeCloseTo(0.015, 2);
        expect(size.z).toBeCloseTo(0.09, 2);
        // The ankle sits where the ball of the foot is on the pedal, so the pedal is under the ball.
        const ankle = inLean(a, a.joints!.ankles[i].getWorldPosition(new Vector3()));
        const p = inLean(a, pedal.getWorldPosition(new Vector3()));
        expect(Math.abs(ankle.y - p.y - 0.105)).toBeLessThan(0.01);
        expect(Math.abs(ankle.z - p.z - 0.125)).toBeLessThan(0.01);
        // The sole sits on the block: nothing of the shoe below it, no gap above it.
        const shoe = a.joints!.ankles[i].children[0] as Mesh;
        const sp = shoe.geometry.getAttribute('position');
        let sole = Infinity;
        const v = new Vector3();
        for (let k = 0; k < sp.count; k++) {
          v.fromBufferAttribute(sp, k);
          shoe.localToWorld(v);
          a.lean.worldToLocal(v);
          sole = Math.min(sole, v.y);
        }
        const top = p.y + size.y / 2;
        expect(sole - top).toBeGreaterThan(-0.02);
        expect(sole - top).toBeLessThan(0.02);
      }
    }
  });
});

describe('the helmet wraps the skull like a modern aero road shell', () => {
  const headOf = (style = 0, pose = 'seated') => {
    const a = posed(pose, 0);
    void style;
    return a.torso.getObjectByName('head')!.parent!;
  };
  const helmetOf = (style = 0) => {
    const a = createRider(1, false, 'round', style);
    const head = a.torso.getObjectByName('head')!.parent!;
    const mesh = head.getObjectByName('helmet') as Mesh;
    mesh.geometry.computeBoundingBox();
    return { mesh, box: mesh.geometry.boundingBox!, head };
  };

  it('is 0.27 to 0.28 long, 0.20 to 0.21 wide, 13 to 15 cm tall, about 1.8 times as long as it is tall', () => {
    const size = helmetOf().box.getSize(new Vector3());
    expect(size.z).toBeGreaterThan(0.265);
    expect(size.z).toBeLessThan(0.285);
    expect(size.x).toBeGreaterThan(0.195);
    expect(size.x).toBeLessThan(0.215);
    expect(size.y).toBeGreaterThan(0.13);
    expect(size.y).toBeLessThan(0.155);
    expect(size.z / size.y).toBeGreaterThan(1.6);
    expect(size.z / size.y).toBeLessThan(2.1);
  });

  it('stands the crown 3 to 4 cm above the skull top', () => {
    const crown = helmetOf().box.max.y;
    expect(crown - HELMET.skullTop).toBeGreaterThan(0.03);
    expect(crown - HELMET.skullTop).toBeLessThan(0.042);
  });

  it('fits the head landmarks: the side rim within 1.5 cm above the ear top, the front rim 2 to 3 cm above the brow, the rear rim lower than the ear top (about mid-ear)', () => {
    const side = HELMET.rimAt(0.012) - HELMET.ear.top;
    expect(side).toBeGreaterThan(0);
    expect(side).toBeLessThanOrEqual(0.015);
    expect(HELMET.front.y - HELMET.brow).toBeGreaterThanOrEqual(0.02);
    expect(HELMET.front.y - HELMET.brow).toBeLessThanOrEqual(0.03);
    expect(HELMET.rimAt(0.125)).toBeLessThan(HELMET.ear.top);
    expect(Math.abs(HELMET.rimAt(0.125) - HELMET.ear.mid)).toBeLessThan(0.015);
    // The brow sits 1.5 to 3.5 cm above the glasses' top edge.
    expect(HELMET.front.y - HELMET.glassesTop).toBeGreaterThan(0.015);
    expect(HELMET.front.y - HELMET.glassesTop).toBeLessThan(0.035);
    // It overhangs the forehead and reaches back past the skull.
    expect(HELMET.front.z).toBeLessThan(-0.095 - 0.005);
    expect(HELMET.rear.z).toBeGreaterThan(0.095 + 0.03);
  });

  it('has sides that come down vertically: as wide at the rim as at mid-height', () => {
    const { mesh } = helmetOf();
    const pos = mesh.geometry.getAttribute('position');
    let overall = 0;
    let nearRim = 0;
    const rim = HELMET.rimAt(0);
    for (let i = 0; i < pos.count; i++) {
      if (Math.abs(pos.getZ(i)) > 0.02) continue;
      overall = Math.max(overall, Math.abs(pos.getX(i)));
      if (pos.getY(i) < rim + 0.015) nearRim = Math.max(nearRim, Math.abs(pos.getX(i)));
    }
    expect(nearRim).toBeGreaterThan(overall - 0.015);
  });

  it('is level in the world on the hoods: the rim line within about 14 degrees of horizontal', () => {
    const head = headOf();
    head.updateWorldMatrix(true, false);
    const face = new Vector3(0, 0, -1).transformDirection(head.matrixWorld);
    const gaze = deg(Math.asin(face.y));
    const rim = deg(Math.atan2(HELMET.front.y - HELMET.rear.y, HELMET.rear.z - HELMET.front.z));
    expect(Math.abs(rim + gaze)).toBeLessThan(14);
  });

  it('has five or more vent strips (three long on top, two short on the brow), no rear U, parallel and not converging', () => {
    expect(HELMET.vents.length).toBeGreaterThanOrEqual(5);
    const top = HELMET.vents.filter((v) => v.length >= 0.09);
    expect(top.length).toBe(3);
    expect(Math.max(...top.map((v) => v.length))).toBeGreaterThanOrEqual(0.13);
    expect(new Set(top.map((v) => v.angle)).size).toBe(3);
    expect(HELMET.vents.every((v) => v.z0 < 0.1)).toBe(true);
  });

  it('has a near-black rim band and vents, the team color on the shell', () => {
    const { mesh } = helmetOf();
    const color = mesh.geometry.getAttribute('color');
    let dark = 0;
    let bright = 0;
    for (let i = 0; i < color.count; i++) {
      const lum = color.getX(i) + color.getY(i) + color.getZ(i);
      if (lum < 0.15) dark++;
      if (lum > 0.5) bright++;
    }
    expect(dark).toBeGreaterThan(40);
    expect(bright).toBeGreaterThan(40);
  });

  it('has no pole pinch at the crown: the highest vertices are spread along z (a ridge)', () => {
    const { mesh } = helmetOf();
    const pos = mesh.geometry.getAttribute('position');
    let top = -Infinity;
    for (let i = 0; i < pos.count; i++) top = Math.max(top, pos.getY(i));
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      if (pos.getY(i) > top - 0.004) {
        lo = Math.min(lo, pos.getZ(i));
        hi = Math.max(hi, pos.getZ(i));
      }
    }
    expect(hi - lo).toBeGreaterThan(0.02);
  });
});

describe('the glasses and straps', () => {
  const headMesh = (name: string): Mesh => {
    const a = createRider(1, false, 'round', 0);
    return a.torso.getObjectByName('head')!.parent!.getObjectByName(name) as Mesh;
  };

  it('is one dark gray shield about 4.5 cm tall and 14 to 16 cm across, ending 2.5 cm or more in front of the ear', () => {
    const mesh = headMesh('head');
    const pos = mesh.geometry.getAttribute('position');
    const color = mesh.geometry.getAttribute('color');
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    let zMax = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      const lum = color.getX(i) + color.getY(i) + color.getZ(i);
      // The lens: dark gray, between the brow and the cheek, on the face's front.
      if (lum < 0.1 && pos.getY(i) > -0.02 && pos.getY(i) < 0.07 && pos.getZ(i) < 0) {
        x0 = Math.min(x0, pos.getX(i));
        x1 = Math.max(x1, pos.getX(i));
        y0 = Math.min(y0, pos.getY(i));
        y1 = Math.max(y1, pos.getY(i));
        zMax = Math.max(zMax, pos.getZ(i));
      }
    }
    expect(x1 - x0).toBeGreaterThan(0.14);
    expect(x1 - x0).toBeLessThan(0.165);
    expect(y1 - y0).toBeGreaterThan(0.04);
    expect(y1 - y0).toBeLessThan(0.055);
    expect(HELMET.ear.z - zMax).toBeGreaterThan(0.025);
    expect(y1).toBeLessThanOrEqual(HELMET.glassesTop + 0.003);
  });

  it('has mid-gray straps 4 mm wide that stay at the ear: the Y does not cross the cheek', () => {
    const straps = headMesh('straps');
    const color = straps.geometry.getAttribute('color');
    const pos = straps.geometry.getAttribute('position');
    for (let i = 0; i < color.count; i++) {
      const lum = color.getX(i) + color.getY(i) + color.getZ(i);
      if (pos.getY(i) > -0.09 && pos.getY(i) < 0.0) {
        // Not the black of the glasses or the vents: a mid-gray.
        expect(lum).toBeGreaterThan(0.3);
      }
      // Nothing above the jaw line reaches more than 2 cm in front of the ear's front edge.
      if (pos.getY(i) > -0.07) expect(pos.getZ(i)).toBeGreaterThan(HELMET.ear.z - 0.02 - 0.02);
    }
    expect(HELMET.strapWidth).toBeCloseTo(0.004);
  });
});

describe('the rump is two soft lobes, not a block', () => {
  it('has a cleft down the middle of the back at the hips: the center is shallower than the lobes', () => {
    const a = posed('seated', 0);
    const pos = a.joints!.body.geometry.getAttribute('position');
    let center = -Infinity;
    let lobe = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      if (y < -0.01 || y > 0.05) continue;
      if (Math.abs(pos.getX(i)) < 0.012) center = Math.max(center, pos.getZ(i));
      if (Math.abs(pos.getX(i)) > 0.045 && Math.abs(pos.getX(i)) < 0.11)
        lobe = Math.max(lobe, pos.getZ(i));
    }
    expect(lobe - center).toBeGreaterThan(0.006);
  });
});
