import {
  Box3,
  Color,
  Mesh,
  SRGBColorSpace,
  Vector3,
  Raycaster,
  type BufferGeometry,
  type Object3D,
} from 'three';
import { describe, expect, it } from 'vitest';
import { labDefaults, riderView } from '../riderlab/labState';
import { createRider, type RiderActor } from './actors';
import {
  BIKE,
  helmetLump,
  headLump,
  FOREARM,
  GLASSES_PALETTES,
  HELMET,
  LIMB_RADIUS,
  THIGH,
  UPPER_ARM,
  SHIN,
  SLEEVE_RADIUS,
  TUBE_RADIUS,
} from './riderRound';
import { farParts } from './riderFar';
import { poseRider } from './riderPose';

const deg = (r: number): number => (r * 180) / Math.PI;
const dist = (a: readonly number[], b: readonly number[]): number =>
  Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!);

/** A round rider at life proportions, posed. */
function posed(pose: string, crank: number, style = 0): RiderActor {
  const actor = createRider(1, false, 'round', style);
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

  it('sits the rider on the back two thirds of the saddle, with at most 2 cm of saddle behind the compact seat', () => {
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
    expect(tail).toBeLessThanOrEqual(rump + 0.02);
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

  it('holds a low, rounded back: about 23 degrees chord on the hoods, near flat on the rivet and in the drops', () => {
    const angle = (pose: string): number => {
      const a = posed(pose, 0);
      const hip = inLean(a, a.legs[0].parent!.getWorldPosition(new Vector3()));
      const sh = link(a, 'right shoulder').a;
      return deg(Math.atan2(sh.y - hip.y, hip.z - sh.z));
    };
    expect(angle('seated')).toBeGreaterThan(19);
    expect(angle('seated')).toBeLessThan(27);
    expect(angle('rivet')).toBeGreaterThan(-4);
    expect(angle('rivet')).toBeLessThan(9);
    expect(angle('drops')).toBeGreaterThan(-4);
    expect(angle('drops')).toBeLessThan(9);
  });

  it('bends the elbows well on the rivet (about 115 degrees) and in the drops (about 100), the forearms near horizontal', () => {
    const bendOf = (pose: string): number => {
      const a = posed(pose, 0);
      const shoulder = link(a, 'right shoulder').a;
      const elbow = inLean(a, a.joints!.hands[1].parent!.getWorldPosition(new Vector3()));
      const hand = inLean(a, a.joints!.hands[1].getWorldPosition(new Vector3()));
      return 180 - deg(shoulder.clone().sub(elbow).angleTo(hand.clone().sub(elbow)));
    };
    expect(bendOf('rivet')).toBeGreaterThan(100);
    expect(bendOf('rivet')).toBeLessThan(130);
    expect(bendOf('drops')).toBeGreaterThan(85);
    expect(bendOf('drops')).toBeLessThan(115);
  });

  it('bends the elbows clearly on the hoods, 55 to 70 degrees', () => {
    const a = posed('seated', 0);
    const shoulder = link(a, 'right shoulder').a;
    const elbow = inLean(a, a.joints!.hands[1].parent!.getWorldPosition(new Vector3()));
    const hand = inLean(a, a.joints!.hands[1].getWorldPosition(new Vector3()));
    const bend = 180 - deg(shoulder.clone().sub(elbow).angleTo(hand.clone().sub(elbow)));
    expect(bend).toBeGreaterThan(55);
    expect(bend).toBeLessThan(70);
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
  it('has a single rounded chin and no two-lobed bottom', () => {
    const a = posed('seated', 0);
    const headGroup = a.torso.getObjectByName('head')!.parent!;
    const mesh = headGroup.children.find((c) => c instanceof Mesh) as Mesh;
    const pos = mesh.geometry.getAttribute('position');
    const v = new Vector3();
    let chinWidth = 0;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      if (v.y < -0.09) chinWidth = Math.max(chinWidth, Math.abs(v.x));
    }
    expect(chinWidth).toBeLessThan(0.04);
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
      // Dark vertices below the shield and off the middle would be strap or cleft (the mouth line is the one dark mark).
      const mouth = Math.abs(v.y + 0.072) < 0.014 && Math.abs(v.x) < 0.035;
      if (lum < 0.1 && v.y < -0.04 && !mouth) expect(Math.abs(v.x)).toBeLessThan(0.02);
    }
  });
});

describe('the figure reads as a cyclist from behind and the side', () => {
  it('has thighs wider than the upper arms, with a steady taper from hip to shorts cuff', () => {
    const a = createRider(1, false, 'round', 0);
    const thigh = (a.joints!.hips[0].children[0] as Mesh).geometry.getAttribute('position');
    const widthAt = (t: number): number => {
      let width = 0;
      for (let i = 0; i < thigh.count; i++) {
        if (Math.abs(thigh.getY(i) + t * a.rig!.thigh) < 1e-5)
          width = Math.max(width, 2 * Math.abs(thigh.getX(i)));
      }
      return width;
    };
    const arm = (a.joints!.upperArms[0] as Mesh).geometry;
    arm.computeBoundingBox();
    expect(widthAt(0) / arm.boundingBox!.getSize(new Vector3()).x).toBeGreaterThan(1.3);
    expect(widthAt(0)).toBeGreaterThan(widthAt(0.3));
    expect(widthAt(0.3)).toBeGreaterThan(widthAt(0.62));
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

  it('tapers: chest about 0.32 wide, waist 0.27, hips 0.30 (outer, at life), the back not a rectangle', () => {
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
    expect(widthAt(-0.03, 0.04)).toBeGreaterThan(0.29);
    expect(widthAt(-0.03, 0.04)).toBeLessThan(0.31);
    expect(widthAt(0.19, 0.21)).toBeGreaterThan(0.25);
    expect(widthAt(0.19, 0.21)).toBeLessThan(0.29);
    expect(widthAt(0.34, 0.38)).toBeGreaterThan(0.3);
    expect(widthAt(0.34, 0.38)).toBeLessThan(0.34);
    // The waist is narrower than both the hips and the chest.
    expect(widthAt(0.19, 0.21)).toBeLessThan(widthAt(-0.03, 0.04) - 0.02);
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
    // From above the sleeve's outer edge is flush with the torso's: one outline, no knob standing out.
    expect(shoulder.a.x + SLEEVE_RADIUS - halfAt(0.45, 0.5)).toBeLessThan(0.016);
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

  it('has a stepped cassette cone of five discs, 0.11 m inboard down to 0.045 m outboard, about 3.5 cm wide', () => {
    const a = bike();
    const cassette = a.joints!.wheels[0].getObjectByName('cassette') as Mesh;
    cassette.geometry.computeBoundingBox();
    const size = cassette.geometry.boundingBox!.getSize(new Vector3());
    expect(size.y).toBeCloseTo(0.11, 2);
    expect(size.x).toBeGreaterThan(0.03);
    expect(size.x).toBeLessThan(0.04);
    expect(BIKE.cassette.radii.length).toBe(5);
    expect(BIKE.cassette.radii[0]! * 2).toBeCloseTo(0.11, 2);
    expect(BIKE.cassette.radii[4]! * 2).toBeCloseTo(0.045, 2);
    // Steps shrink outward: the radius at each station falls.
    const pos = cassette.geometry.getAttribute('position');
    const reach = (x0: number, x1: number): number => {
      let r = 0;
      for (let i = 0; i < pos.count; i++) {
        if (pos.getX(i) >= x0 && pos.getX(i) <= x1)
          r = Math.max(r, Math.hypot(pos.getY(i), pos.getZ(i)));
      }
      return r;
    };
    expect(reach(0.0, 0.04)).toBeGreaterThan(reach(0.06, 0.07) + 0.03);
    // Mid-gray metal, lighter than the chain.
    const color = cassette.geometry.getAttribute('color');
    const chain = a.root.getObjectByName('chain') as Mesh;
    const chainColor = chain.geometry.getAttribute('color');
    expect(color.getX(0)).toBeGreaterThan(chainColor.getX(0) + 0.1);
  });

  it('routes the chain through the derailleur: cog top, wrap, upper jockey pulley front, lower pulley rear and bottom, then the lower run forward', () => {
    const d = BIKE.drivetrain;
    const axle = BIKE.rearAxle;
    // The jockey pulleys: about 5 and 11.5 cm under the axle, the upper 1 cm behind it, the lower 3 cm ahead of the upper.
    expect(axle[0] - d.upperPulley[0]).toBeGreaterThan(0.04);
    expect(axle[0] - d.upperPulley[0]).toBeLessThan(0.06);
    expect(axle[0] - d.lowerPulley[0]).toBeGreaterThan(0.105);
    expect(axle[0] - d.lowerPulley[0]).toBeLessThan(0.125);
    expect(d.upperPulley[1] - axle[1]).toBeGreaterThan(0.005);
    expect(d.upperPulley[1] - axle[1]).toBeLessThan(0.015);
    expect(d.upperPulley[1] - d.lowerPulley[1]).toBeGreaterThan(0.024);
    expect(d.upperPulley[1] - d.lowerPulley[1]).toBeLessThan(0.036);
    expect(d.pulleyRadius * 2).toBeCloseTo(0.04, 2);
    // The lower run's rear end is at the lower pulley, not at the cassette.
    const rear = d.path[d.path.length - 2]!;
    expect(dist(rear, d.lowerPulley)).toBeLessThan(d.pulleyRadius + 0.006);
    expect(dist(rear, axle)).toBeGreaterThan(0.08);
    // The chain touches both pulleys, and the cog.
    const touches = (c: readonly number[], r: number): boolean =>
      d.path.some((p) => Math.abs(dist(p, c) - r) < 0.006);
    expect(touches(d.upperPulley, d.pulleyRadius)).toBe(true);
    expect(touches(d.lowerPulley, d.pulleyRadius)).toBe(true);
    expect(touches(axle, d.cogRadius)).toBe(true);
    // The path ends at the bottom of the chainring, the lower run heading forward.
    const end = d.path[d.path.length - 1]!;
    expect(dist(end, BIKE.bottomBracket)).toBeCloseTo(0.1, 2);
    expect(end[1]).toBeLessThan(rear[1]);
    const a = bike();
    expect(a.root.getObjectByName('chain')).toBeDefined();
    const cage = a.root.getObjectByName('derailleur') as Mesh;
    cage.geometry.computeBoundingBox();
    const box = cage.geometry.boundingBox!;
    expect(axle[0] - box.min.y).toBeGreaterThan(0.12);
    expect(axle[0] - box.max.y).toBeGreaterThan(-0.03);
  });

  it('has a chainring with a visible spider (5 arms) and a lighter tooth band, still 0.20 across', () => {
    expect(BIKE.chainring.arms).toBe(5);
    const ring = bike().root.getObjectByName('chainring') as Mesh;
    ring.geometry.computeBoundingBox();
    expect(ring.geometry.boundingBox!.getSize(new Vector3()).y).toBeCloseTo(0.2, 2);
    const color = ring.geometry.getAttribute('color');
    const pos = ring.geometry.getAttribute('position');
    let band = 0;
    let inner = 0;
    let nBand = 0;
    let nInner = 0;
    for (let i = 0; i < pos.count; i++) {
      const r = Math.hypot(pos.getY(i), pos.getZ(i));
      const lum = color.getX(i) + color.getY(i) + color.getZ(i);
      if (r > 0.085) {
        band += lum;
        nBand++;
      } else if (r < 0.07 && r > 0.02) {
        inner += lum;
        nInner++;
      }
    }
    expect(nBand).toBeGreaterThan(10);
    expect(nInner).toBeGreaterThan(10);
    expect(band / nBand).toBeGreaterThan(inner / nInner);
  });

  it('has no light part spanning the frame center at pedal height: hubs, spindles and pedals are dark', () => {
    for (const crank of [0, 90]) {
      const a = posed('seated', (crank * Math.PI) / 180);
      a.root.updateMatrixWorld(true);
      const v = new Vector3();
      a.root.traverse((n) => {
        if (!(n instanceof Mesh) || !n.geometry.getAttribute('color')) return;
        // Frame, hubs, rotors, spokes and the rider are free to be light; the bar-like parts are not.
        if (!['hub', 'spindle', 'pedal', 'crank', 'chain'].includes(n.name)) return;
        const pos = n.geometry.getAttribute('position');
        const color = n.geometry.getAttribute('color');
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i);
          n.localToWorld(v);
          a.lean.worldToLocal(v);
          if (Math.abs(v.x) < 0.03)
            expect(color.getX(i) + color.getY(i) + color.getZ(i)).toBeLessThan(0.5);
        }
      });
    }
  });

  it('has a 0.16 m rotor ring with a dark inner disc of about 0.09 m in a slightly darker gray', () => {
    const rotor = bike().joints!.wheels[0].getObjectByName('rotor') as Mesh;
    const color = rotor.geometry.getAttribute('color');
    const pos = rotor.geometry.getAttribute('position');
    let outer = 0;
    let nOuter = 0;
    let inner = 0;
    let nInner = 0;
    for (let i = 0; i < pos.count; i++) {
      const r = Math.hypot(pos.getY(i), pos.getZ(i));
      const lum = color.getX(i) + color.getY(i) + color.getZ(i);
      if (r > 0.07) {
        outer += lum;
        nOuter++;
      } else if (r < 0.046) {
        inner += lum;
        nInner++;
      }
    }
    expect(outer / nOuter).toBeLessThan(1.5); // not a pale blob
    expect(inner / nInner).toBeLessThan(outer / nOuter - 0.2);
    expect(BIKE.rotor.innerRadius * 2).toBeGreaterThan(0.085);
    expect(BIKE.rotor.innerRadius * 2).toBeLessThan(0.1);
  });

  it('has twenty fine spokes per wheel, each at most 4 mm wide, in a mid-dark gray, from the hub flange to the rim', () => {
    for (const wheel of bike().joints!.wheels) {
      const spokes = wheel.getObjectByName('spokes') as Mesh;
      const pos = spokes.geometry.getAttribute('position');
      const color = spokes.geometry.getAttribute('color');
      // One quad per spoke (four vertices each).
      expect(pos.count / 4).toBe(20);
      const w = Math.hypot(
        pos.getX(0) - pos.getX(1),
        pos.getY(0) - pos.getY(1),
        pos.getZ(0) - pos.getZ(1),
      );
      expect(w).toBeLessThanOrEqual(0.004);
      let rMin = Infinity;
      let rMax = 0;
      for (let i = 0; i < pos.count; i++) {
        const r = Math.hypot(pos.getY(i), pos.getZ(i));
        rMin = Math.min(rMin, r);
        rMax = Math.max(rMax, r);
      }
      expect(rMin).toBeLessThan(0.035);
      expect(rMax).toBeGreaterThan(BIKE.rim.inner - 0.01);
      const lum = color.getX(0) + color.getY(0) + color.getZ(0);
      expect(lum).toBeGreaterThan(0.1); // not black
      expect(lum).toBeLessThan(0.6);
      expect((spokes.material as { side: number }).side).toBe(2);
    }
  });

  it('swaps the spokes for a faint blur disc (18 to 25% opacity, no depth write) beyond about 4 m', () => {
    const a = bike();
    const wheel = a.joints!.wheels[0];
    const blur = wheel.getObjectByName('blur') as Mesh;
    const m = blur.material as { opacity: number; transparent: boolean; depthWrite: boolean };
    expect(m.transparent).toBe(true);
    expect(m.depthWrite).toBe(false);
    expect(m.opacity).toBeGreaterThanOrEqual(0.18);
    expect(m.opacity).toBeLessThanOrEqual(0.25);
    expect(BIKE.spokeNearDistance).toBeGreaterThan(3);
    expect(BIKE.spokeNearDistance).toBeLessThan(6);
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

  it('is 30 to 32 cm long, 20 to 21 cm wide and at most 11 cm tall', () => {
    const size = helmetOf().box.getSize(new Vector3());
    expect(size.z).toBeGreaterThan(0.3);
    expect(size.z).toBeLessThan(0.32);
    expect(size.x).toBeGreaterThan(0.195);
    expect(size.x).toBeLessThan(0.215);
    expect(size.y).toBeGreaterThan(0.095);
    expect(size.y).toBeLessThan(0.11);
    expect(size.z / size.y).toBeGreaterThan(1 / 0.36);
    expect(size.z / size.y).toBeLessThan(3.2);
  });

  it('keeps the crown 0.5 to 1 cm above the skull top', () => {
    const crown = helmetOf().box.max.y;
    expect(crown - HELMET.skullTop).toBeGreaterThan(0.005);
    expect(crown - HELMET.skullTop).toBeLessThan(0.01);
  });

  it('fits the head landmarks: the side rim within 1.5 cm above the ear top, the front lip just above the glasses, the rear rim lower than the ear top (about mid-ear)', () => {
    const side = HELMET.rimAt(0.012) - HELMET.ear.top;
    expect(side).toBeGreaterThan(0);
    expect(side).toBeLessThanOrEqual(0.015);
    expect(HELMET.front.y - HELMET.brow).toBeGreaterThanOrEqual(0.009);
    expect(HELMET.front.y - HELMET.brow).toBeLessThanOrEqual(0.015);
    expect(HELMET.rimAt(0.125)).toBeLessThan(HELMET.ear.top);
    expect(Math.abs(HELMET.rimAt(0.125) - HELMET.ear.mid)).toBeLessThan(0.015);
    // A strip of forehead skin between the lens top and the helmet rim, visible from the front too.
    expect(HELMET.front.y - HELMET.glassesTop).toBeGreaterThanOrEqual(0.004);
    expect(HELMET.front.y - HELMET.glassesTop).toBeLessThanOrEqual(0.006);
    // It sits flush with the forehead and reaches back past the skull.
    expect(HELMET.front.z).toBeLessThan(-0.09);
    expect(HELMET.front.z).toBeGreaterThanOrEqual(-0.097); // no projecting bill
    expect(HELMET.rear.z).toBeGreaterThan(0.095 + 0.03);
  });

  it('is an egg from above: widest (0.20) 35% of the way back, a rounded arc at the front (0.15 wide 14% back), a 0.13 rounded tail, no straight run over 3 cm', () => {
    const { mesh } = helmetOf();
    const pos = mesh.geometry.getAttribute('position');
    const length = HELMET.rear.z - HELMET.front.z;
    // The outline: the widest x at each z the shell has rings at.
    const outline = new Map<number, number>();
    const rings = new Map<number, number>();
    for (let i = 0; i < pos.count; i++) {
      const z = Math.round(pos.getZ(i) * 10000);
      outline.set(z, Math.max(outline.get(z) ?? 0, Math.abs(pos.getX(i))));
      rings.set(z, (rings.get(z) ?? 0) + 1);
    }
    // Only the shell's own rings (the vent strips' samples have a few vertices each).
    for (const [z, n] of rings) if (n < 18) outline.delete(z);
    const points = [...outline.entries()]
      .map(([z, x]) => [z / 10000, x * 2] as const)
      .sort((a, b) => a[0] - b[0]);
    const widthAt = (t: number): number => {
      const z = HELMET.front.z + length * t;
      let w = 0;
      for (const [pz, pw] of points) if (Math.abs(pz - z) < 0.015) w = Math.max(w, pw);
      return w;
    };
    expect(widthAt(0.35)).toBeGreaterThan(0.195);
    expect(widthAt(0.35)).toBeLessThan(0.21);
    expect(widthAt(0.14)).toBeGreaterThan(0.14);
    expect(widthAt(0.14)).toBeLessThan(0.19);
    expect(widthAt(0.0)).toBeLessThan(0.13); // a rounded nose, not a straight front edge
    expect(widthAt(0.95)).toBeLessThan(0.15);
    expect(widthAt(0.95)).toBeGreaterThan(0.1);
    // Round all the way: any 3 cm stretch of the outline bows out (a straight run would not).
    for (let i = 0; i < points.length; i++) {
      let j = i + 1;
      while (j < points.length && points[j]![0] - points[i]![0] < 0.03) j++;
      if (j >= points.length) break;
      const k = Math.round((i + j) / 2);
      if (k === i || k === j) continue;
      const [z0, w0] = points[i]!;
      const [z1, w1] = points[j]!;
      const [zk, wk] = points[k]!;
      const chord = w0 + ((w1 - w0) * (zk - z0)) / (z1 - z0);
      expect(wk - chord).toBeGreaterThan(0.0004);
    }
  });

  it('is a dome from behind: sides lean in toward the crown, the rim tucked in about 1 cm', () => {
    const { mesh } = helmetOf();
    const pos = mesh.geometry.getAttribute('position');
    const rim = HELMET.rimAt(0);
    const crown = mesh.geometry.boundingBox!.max.y;
    const height = crown - rim;
    const halfIn = (lo: number, hi: number): number => {
      let w = 0;
      for (let i = 0; i < pos.count; i++) {
        if (Math.abs(pos.getZ(i)) < 0.02 && pos.getY(i) >= lo && pos.getY(i) <= hi)
          w = Math.max(w, Math.abs(pos.getX(i)));
      }
      return w;
    };
    const third = halfIn(rim + height / 3 - 0.012, rim + height / 3 + 0.012);
    const atRim = halfIn(rim - 0.004, rim + 0.005);
    const nearTop = halfIn(crown - height * 0.25, crown);
    // The lower flank drops straight down or tucks only slightly: no flare out past the widest point.
    expect(third - atRim).toBeGreaterThanOrEqual(0);
    expect(third - atRim).toBeLessThan(0.02);
    expect(nearTop).toBeLessThan(third - 0.025);
  });

  it('is level in the world on the hoods: the rim line within about 14 degrees of horizontal', () => {
    const head = headOf();
    head.updateWorldMatrix(true, false);
    const face = new Vector3(0, 0, -1).transformDirection(head.matrixWorld);
    const gaze = deg(Math.asin(face.y));
    const rim = deg(Math.atan2(HELMET.front.y - HELMET.rear.y, HELMET.rear.z - HELMET.front.z));
    expect(Math.abs(rim + gaze)).toBeLessThan(14);
  });

  it('has five clean tapered vent strips (three long on top, two short on the brow) following the shell, the ends showing from behind', () => {
    expect(HELMET.vents.length).toBeGreaterThanOrEqual(5);
    const top = HELMET.vents.filter((v) => v.z1 - v.z0 >= 0.09);
    expect(top.length).toBe(3);
    expect(Math.max(...top.map((v) => v.z1 - v.z0))).toBeGreaterThanOrEqual(0.13);
    // The center one is the longest; each tapers toward the tail, 1.8 cm wide at the front.
    const lengths = top.map((v) => v.z1 - v.z0);
    expect(lengths[0]).toBe(Math.max(...lengths));
    for (const v of HELMET.vents) expect(v.w0).toBeGreaterThan(v.w1);
    expect(top[0]!.w0).toBeGreaterThanOrEqual(0.017);
    // Their ends reach the rear third, so they show from behind.
    expect(Math.max(...top.map((v) => v.z1))).toBeGreaterThan(0.1);
  });

  it('has a thin near-black rim band (about 1.2 cm) and vents, the team color on the shell', () => {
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
    // And no flat plateau: the crown is a dome, the highest point near the middle.
    expect(hi - lo).toBeLessThan(0.08);
    const crownZ = (lo + hi) / 2;
    const t = (crownZ - HELMET.front.z) / (HELMET.rear.z - HELMET.front.z);
    expect(t).toBeGreaterThan(0.35);
    expect(t).toBeLessThan(0.65);
  });

  it('has a small dark rounded tab under the rim at the nape, about 4 cm wide and 2.5 cm tall (no triangle hanging like a beard)', () => {
    const a = createRider(1, false, 'round', 0);
    const cradle = a.torso.getObjectByName('head')!.parent!.getObjectByName('cradle') as Mesh;
    cradle.geometry.computeBoundingBox();
    const size = cradle.geometry.boundingBox!.getSize(new Vector3());
    expect(size.x).toBeGreaterThan(0.035);
    expect(size.x).toBeLessThan(0.05);
    expect(size.y).toBeGreaterThan(0.02);
    expect(size.y).toBeLessThan(0.032);
  });
});

describe('the jersey ends in a clean line', () => {
  it('has no triangle that blends jersey into shorts: the hem is a hard edge, not a ragged fade', () => {
    for (const style of [0, 0.5, 1]) {
      const a = createRider(1, false, 'round', style);
      let jerseyTriangles = 0;
      a.root.traverse((o) => {
        if (!(o instanceof Mesh)) return;
        const color = o.geometry.getAttribute('color');
        const index = o.geometry.getIndex();
        if (!color || !index) return;
        // Kit 1 is a teal jersey over near-black shorts: tell them apart by brightness.
        const kind = (i: number): 'jersey' | 'shorts' | 'other' => {
          const [r, g, b] = [color.getX(i), color.getY(i), color.getZ(i)];
          if (Math.max(r, g, b) < 0.07) return 'shorts';
          return g > 0.15 && g > 1.8 * r ? 'jersey' : 'other';
        };
        for (let t = 0; t < index.count; t += 3) {
          const kinds = [kind(index.getX(t)), kind(index.getX(t + 1)), kind(index.getX(t + 2))];
          if (kinds.includes('jersey')) jerseyTriangles++;
          expect(kinds.includes('jersey') && kinds.includes('shorts')).toBe(false);
        }
      });
      // The test really saw the jersey.
      expect(jerseyTriangles).toBeGreaterThan(40);
    }
  });
});

describe('the glasses are a big modern one-piece shield', () => {
  const part = (name: string, style = 0): Mesh => {
    const a = createRider(1, false, 'round', style);
    return a.torso.getObjectByName('head')!.parent!.getObjectByName(name) as Mesh;
  };

  it('is about 14.5 cm wide and 6 cm tall at the outer thirds, curved around the face, ending 4 cm or more ahead of the ear', () => {
    const mesh = part('glasses');
    mesh.geometry.computeBoundingBox();
    const size = mesh.geometry.boundingBox!.getSize(new Vector3());
    expect(size.x).toBeGreaterThan(0.14);
    expect(size.x).toBeLessThan(0.165);
    expect(size.y).toBeGreaterThan(0.055);
    expect(size.y).toBeLessThan(0.065);
    // Curved: the lens's outer edges sit well behind its middle.
    const pos = mesh.geometry.getAttribute('position');
    let zMiddle = Infinity;
    let zOuter = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      if (Math.abs(pos.getX(i)) < 0.01) zMiddle = Math.min(zMiddle, pos.getZ(i));
      // The lens's own edge (the upper rows), not the arm running on to the ear.
      if (Math.abs(pos.getX(i)) > 0.065 && pos.getY(i) > 0.045)
        zOuter = Math.max(zOuter, pos.getZ(i));
    }
    expect(zOuter - zMiddle).toBeGreaterThan(0.04);
    expect(HELMET.ear.z - zOuter).toBeGreaterThan(0.03);
  });

  it('has a level top touching the brow with a forehead strip under the helmet, a nose notch, and the bottom well above the mouth', () => {
    const mesh = part('glasses');
    const pos = mesh.geometry.getAttribute('position');
    let top = -Infinity;
    let low = Infinity;
    let lowCenter = Infinity;
    let lowOuter = Infinity;
    for (let i = 0; i < pos.count; i++) {
      top = Math.max(top, pos.getY(i));
      low = Math.min(low, pos.getY(i));
      if (Math.abs(pos.getX(i)) < 0.012) lowCenter = Math.min(lowCenter, pos.getY(i));
      if (Math.abs(pos.getX(i)) > 0.04 && Math.abs(pos.getX(i)) < 0.06)
        lowOuter = Math.min(lowOuter, pos.getY(i));
    }
    expect(top).toBeCloseTo(HELMET.glassesTop, 2);
    expect(HELMET.front.y - top).toBeGreaterThanOrEqual(0.004);
    expect(HELMET.front.y - top).toBeLessThanOrEqual(0.006);
    // The nose notch: the lens is shallower over the nose than over the cheeks.
    expect(lowCenter).toBeGreaterThan(lowOuter + 0.008);
    // About 4.5 cm over the nose; the bottom at least 2.5 cm above the mouth line.
    expect(top - lowCenter).toBeGreaterThan(0.04);
    expect(top - lowCenter).toBeLessThan(0.052);
    expect(low).toBeGreaterThan(HELMET.mouth + 0.025);
  });

  it('is a tinted mirror, not flat black: a blue-violet top shading to an orange-rose bottom, with a near-black or white frame bar', () => {
    const mesh = part('glasses');
    const pos = mesh.geometry.getAttribute('position');
    const color = mesh.geometry.getAttribute('color');
    let topB = 0;
    let topR = 0;
    let botB = 0;
    let botR = 0;
    let nTop = 0;
    let nBot = 0;
    let frame = 0;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const [r, , b] = [color.getX(i), color.getY(i), color.getZ(i)];
      if (y > HELMET.glassesTop - 0.006) {
        frame++;
      } else if (y > HELMET.glassesTop - 0.022) {
        topB += b;
        topR += r;
        nTop++;
      } else if (y < HELMET.glassesTop - 0.035) {
        botB += b;
        botR += r;
        nBot++;
      }
    }
    expect(frame).toBeGreaterThan(4);
    expect(topB / nTop).toBeGreaterThan(topR / nTop);
    expect(botR / nBot).toBeGreaterThan(botB / nBot);
  });

  it('shades the lens with a smooth gradient: many rows, no hard steps', () => {
    const mesh = part('glasses');
    const pos = mesh.geometry.getAttribute('position');
    const color = mesh.geometry.getAttribute('color');
    const rows = new Map<number, { n: number; r: number; b: number; y: number }>();
    const frameColors = GLASSES_PALETTES.map((p) => new Color().setHex(p.frame, SRGBColorSpace));
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      // The lens's middle, not the frame bar or the arms that run on to the ears.
      if (y > HELMET.glassesTop - 0.007 || y < 0.0 || Math.abs(pos.getX(i)) > 0.06) continue;
      // The frame's lower edge and the bridge are not lens: only the tinted surface is graded.
      if (
        frameColors.some(
          (f) => Math.abs(f.r - color.getX(i)) + Math.abs(f.b - color.getZ(i)) < 0.03,
        )
      )
        continue;
      const key = Math.round(y * 2000);
      const row = rows.get(key) ?? { n: 0, r: 0, b: 0, y };
      row.n++;
      row.r += color.getX(i);
      row.b += color.getZ(i);
      rows.set(key, row);
    }
    const levels = [...rows.values()].sort((a, b) => b.y - a.y);
    expect(levels.length).toBeGreaterThanOrEqual(8);
    for (let i = 0; i + 1 < levels.length; i++) {
      const a = levels[i]!;
      const b = levels[i + 1]!;
      expect(Math.abs(a.r / a.n - b.r / b.n)).toBeLessThan(0.15);
      expect(Math.abs(a.b / a.n - b.b / b.n)).toBeLessThan(0.15);
    }
  });

  it('has per-rider lens and frame palette options', () => {
    expect(GLASSES_PALETTES.length).toBeGreaterThanOrEqual(3);
    for (const p of GLASSES_PALETTES) expect(p.top).not.toBe(p.bottom);
  });

  it('has thin arms from the lens to the ears', () => {
    const arms = part('glasses');
    const pos = arms.geometry.getAttribute('position');
    let reachesEar = false;
    for (let i = 0; i < pos.count; i++) {
      if (Math.abs(pos.getZ(i) - HELMET.ear.z) < 0.012 && Math.abs(pos.getX(i)) > 0.07)
        reachesEar = true;
    }
    expect(reachesEar).toBe(true);
  });
});

describe('the straps', () => {
  const straps = (): Mesh => {
    const a = createRider(1, false, 'round', 0);
    return a.torso.getObjectByName('head')!.parent!.getObjectByName('straps') as Mesh;
  };

  it('are 4 mm wide, a dark skin tone about 30% less contrasty than gray, and stay at the ear', () => {
    const mesh = straps();
    const color = mesh.geometry.getAttribute('color');
    const pos = mesh.geometry.getAttribute('position');
    const skin = createRider(1, false, 'round', 0).rig!.skin;
    const c = new Color(skin);
    const skinLum = c.r + c.g + c.b;
    for (let i = 0; i < color.count; i++) {
      const lum = color.getX(i) + color.getY(i) + color.getZ(i);
      // Closer to skin than to the old mid-gray: between half and nine tenths of skin's brightness.
      expect(lum).toBeGreaterThan(skinLum * 0.4);
      expect(lum).toBeLessThan(skinLum * 0.9);
      if (pos.getY(i) > -0.07) expect(pos.getZ(i)).toBeGreaterThan(HELMET.ear.z - 0.04);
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

describe('the bottom bracket, stance and fork crown of a real bike', () => {
  const lean = (a: RiderActor, mesh: Mesh): { lo: Vector3; hi: Vector3 } => {
    mesh.updateWorldMatrix(true, false);
    const pos = mesh.geometry.getAttribute('position');
    const lo = new Vector3(Infinity, Infinity, Infinity);
    const hi = new Vector3(-Infinity, -Infinity, -Infinity);
    const v = new Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      mesh.localToWorld(v);
      a.lean.worldToLocal(v);
      lo.min(v);
      hi.max(v);
    }
    return { lo, hi };
  };

  it('has a bottom bracket shell (4.5 cm across, 8.6 cm wide) with a 3 cm spindle running from one crank inner face to the other', () => {
    const a = posed('seated', 0);
    const shell = lean(a, a.root.getObjectByName('bottom bracket') as Mesh);
    expect(shell.hi.x - shell.lo.x).toBeGreaterThan(0.08);
    expect(shell.hi.x - shell.lo.x).toBeLessThan(0.092);
    expect(shell.hi.y - shell.lo.y).toBeGreaterThan(0.04);
    expect(shell.hi.y - shell.lo.y).toBeLessThan(0.05);
    const spindle = lean(a, a.root.getObjectByName('bb spindle') as Mesh);
    expect(spindle.hi.y - spindle.lo.y).toBeGreaterThan(0.027);
    expect(spindle.hi.y - spindle.lo.y).toBeLessThan(0.033);
    // It spans the two crank arms' inner faces with no gap, and the shell sits between them.
    expect(spindle.lo.x).toBeLessThanOrEqual(-BIKE.crank.innerFace + 0.001);
    expect(spindle.hi.x).toBeGreaterThanOrEqual(BIKE.crank.innerFace - 0.001);
    expect(spindle.hi.x - spindle.lo.x).toBeLessThan(2 * BIKE.crank.innerFace + 0.006);
    expect(shell.hi.x).toBeLessThan(BIKE.crank.innerFace);
  });

  it('has a Q factor of about 0.146 (crank outer faces at most 0.15 apart) and pedal centers 0.24 to 0.26 apart', () => {
    const a = posed('seated', 0);
    const crank = lean(a, a.root.getObjectByName('crank') as Mesh);
    expect(crank.hi.x - crank.lo.x).toBeLessThanOrEqual(0.15);
    expect(crank.hi.x - crank.lo.x).toBeGreaterThan(0.14);
    const l = a.joints!.pedals[0].getWorldPosition(new Vector3());
    const r = a.joints!.pedals[1].getWorldPosition(new Vector3());
    const apart = a.lean.worldToLocal(r).x - a.lean.worldToLocal(l).x;
    expect(apart).toBeGreaterThan(0.24);
    expect(apart).toBeLessThan(0.26);
    // The chainring is about 4.4 cm from the center line, just inside the right crank arm.
    expect(BIKE.chainring.x).toBeGreaterThan(0.04);
    expect(BIKE.chainring.x).toBeLessThan(0.05);
    expect(BIKE.chainring.x).toBeLessThan(BIKE.crank.innerFace);
  });

  it('puts each pedal body (at most 6.5 cm wide) mostly under the shoe, no spindle outboard of it', () => {
    for (const crank of [0, 90, 180, 270]) {
      const a = posed('seated', (crank * Math.PI) / 180);
      for (const i of [0, 1] as const) {
        const side = i === 0 ? -1 : 1;
        const pedal = lean(a, a.joints!.pedals[i].getObjectByName('pedal') as Mesh);
        expect(pedal.hi.x - pedal.lo.x).toBeLessThanOrEqual(0.065);
        const shoe = lean(a, a.joints!.ankles[i].children[0] as Mesh);
        const lo = Math.min(side * pedal.lo.x, side * pedal.hi.x);
        const hi = Math.max(side * pedal.lo.x, side * pedal.hi.x);
        const sLo = Math.min(side * shoe.lo.x, side * shoe.hi.x);
        const sHi = Math.max(side * shoe.lo.x, side * shoe.hi.x);
        expect(lo).toBeGreaterThanOrEqual(sLo - 0.002);
        expect(hi).toBeLessThanOrEqual(sHi + 0.002);
        const spindle = lean(a, a.joints!.pedals[i].getObjectByName('spindle') as Mesh);
        expect(Math.max(side * spindle.lo.x, side * spindle.hi.x)).toBeLessThanOrEqual(hi - 0.01);
      }
    }
  });

  it('keeps the shoe 5 mm or more clear of the crank arm, chainring and chain through a full revolution, the foot straight', () => {
    for (let crank = 0; crank < 360; crank += 15) {
      const a = posed('seated', (crank * Math.PI) / 180);
      for (const i of [0, 1] as const) {
        const side = i === 0 ? -1 : 1;
        const shoe = lean(a, a.joints!.ankles[i].children[0] as Mesh);
        const inner = Math.min(side * shoe.lo.x, side * shoe.hi.x);
        // The heel never inboard of the crank's outer face, with 5 mm to spare.
        expect(inner).toBeGreaterThanOrEqual(BIKE.crank.outerFace + 0.005 - 0.0005);
        // And well outside the chainring and chain (the right side's drive plane).
        expect(inner).toBeGreaterThan(BIKE.chainring.x + 0.003 + 0.01);
      }
    }
  });

  it('has the knees tracking over the pedals: the knee between the hip and the pedal, nearly vertical legs from behind', () => {
    const a = posed('seated', 0);
    for (const i of [0, 1] as const) {
      const side = i === 0 ? -1 : 1;
      const hip = inLean(a, a.legs[i].parent!.getWorldPosition(new Vector3()));
      const knee = inLean(a, a.joints!.knees[i].getWorldPosition(new Vector3()));
      const ankle = inLean(a, a.joints!.ankles[i].getWorldPosition(new Vector3()));
      expect(side * knee.x).toBeGreaterThan(side * hip.x);
      expect(side * knee.x).toBeLessThan(side * ankle.x + 0.001);
      // Seen from behind the leg leans out by less than 6 degrees.
      const lean = deg(Math.atan2(side * (ankle.x - hip.x), hip.y - ankle.y));
      expect(Math.abs(lean)).toBeLessThan(6);
    }
  });

  it('has a solid dark fork crown under the head tube: about 11 cm wide, 3 to 4 cm tall, 1 cm over the tire, the blades growing out of it', () => {
    const a = posed('seated', 0);
    const crown = lean(a, a.root.getObjectByName('fork crown') as Mesh);
    expect(crown.hi.x - crown.lo.x).toBeGreaterThan(0.1);
    expect(crown.hi.x - crown.lo.x).toBeLessThan(0.12);
    expect(crown.hi.y - crown.lo.y).toBeGreaterThan(0.03);
    expect(crown.hi.y - crown.lo.y).toBeLessThan(0.04);
    // Clear of the tire by about 1 cm.
    const tireTop = BIKE.frontAxle[0] + BIKE.wheelRadius;
    expect(crown.lo.y - tireTop).toBeGreaterThan(0.007);
    expect(crown.lo.y - tireTop).toBeLessThan(0.02);
    // The blades start inside the crown's span and height, and the head tube bottom meets its top.
    expect(Math.abs(BIKE.forkBladeTop.x)).toBeLessThan((crown.hi.x - crown.lo.x) / 2);
    expect(BIKE.forkBladeTop.y).toBeGreaterThan(crown.lo.y);
    expect(BIKE.forkBladeTop.y).toBeLessThan(crown.hi.y);
    expect(BIKE.headTubeBottom[0]).toBeGreaterThan(crown.lo.y);
    expect(BIKE.headTubeBottom[0]).toBeLessThan(crown.hi.y + 0.005);
  });
});

describe('the lean with effort', () => {
  /** A round rider posed at an effort amount on the hoods (nothing else in the pose). */
  function atEffort(amount: number, crank = 0): RiderActor {
    const actor = createRider(1, false, 'round', 0);
    // The scene sets the torso afresh each frame (the pose's nod and rise are nothing at cruising).
    actor.torso.rotation.x = -0.95;
    actor.pedal!(crank, {
      effort: 'cruising',
      exertion: amount,
      windUp: false,
      grip: 'hoods',
      lean: 0,
    });
    actor.root.updateMatrixWorld(true);
    return actor;
  }
  const backOf = (a: RiderActor): number => deg(Math.PI / 2 + a.torso.rotation.x);

  it('brings the back from 35 degrees above horizontal at 0 to 21 at 0.5 and 15 at 1, and never up again', () => {
    expect(backOf(atEffort(0))).toBeCloseTo(35, 1);
    expect(backOf(atEffort(0.5))).toBeCloseTo(21, 1);
    expect(backOf(atEffort(1))).toBeCloseTo(15, 1);
    let last = Infinity;
    for (let e = 0; e <= 1.001; e += 0.1) {
      const b = backOf(atEffort(e));
      expect(b).toBeLessThan(last + 1e-6);
      last = b;
    }
  });

  it('slides the hips forward a touch and lowers the shoulders, the head and the elbows with it', () => {
    const [a, b, c] = [atEffort(0), atEffort(0.5), atEffort(1)];
    const hipZ = (r: RiderActor): number =>
      inLean(r, r.legs[0].parent!.getWorldPosition(new Vector3())).z;
    expect(hipZ(b)).toBeLessThan(hipZ(a));
    expect(hipZ(c)).toBeLessThan(hipZ(b));
    expect(hipZ(a) - hipZ(c)).toBeLessThan(0.06);
    const shoulderY = (r: RiderActor): number => link(r, 'right shoulder').a.y;
    expect(shoulderY(b)).toBeLessThan(shoulderY(a) - 0.05);
    expect(shoulderY(c)).toBeLessThan(shoulderY(b) - 0.03);
    const bend = (r: RiderActor): number => {
      const sh = link(r, 'right shoulder').a;
      const elbow = inLean(r, r.joints!.hands[1].parent!.getWorldPosition(new Vector3()));
      const hand = inLean(r, r.joints!.hands[1].getWorldPosition(new Vector3()));
      return 180 - deg(sh.clone().sub(elbow).angleTo(hand.clone().sub(elbow)));
    };
    expect(bend(b)).toBeGreaterThan(bend(a) + 20);
    expect(bend(c)).toBeGreaterThan(bend(b));
  });

  it('keeps every joint closed and the hands on the bar at 0, 0.25, 0.5, 0.75 and 1, at every crank angle', () => {
    const grip = createRider(1, false, 'round', 0).rig!.grips.hoods;
    for (const amount of [0, 0.25, 0.5, 0.75, 1]) {
      for (let k = 0; k < 8; k++) {
        const actor = atEffort(amount, (k * Math.PI) / 4);
        for (const l of actor.joints!.links()) {
          expect(l.a.distanceTo(l.b), `${amount} ${l.name}`).toBeLessThan(0.005);
          for (const r of l.radii) expect(l.ball).toBeGreaterThanOrEqual(r);
        }
        ([-1, 1] as const).forEach((side, i) => {
          const hand = inLean(actor, actor.joints!.hands[i]!.getWorldPosition(new Vector3()));
          const want = new Vector3(side * grip[0], grip[1], grip[2]);
          expect(hand.distanceTo(want), `${amount} hand ${side}`).toBeLessThan(0.01);
        });
      }
    }
  });
});

describe('the compact seat and low road helmet', () => {
  for (const style of [0, 0.5, 1]) {
    for (const far of [false, true]) {
      it(`keeps the seat narrow and shallow at style ${style}, far ${far}`, () => {
        const a = createRider(1, false, 'round', style);
        const geometry = far
          ? farParts(a).find((p) => p.node === a.torso)!.geometry
          : a.joints!.body.geometry;
        const pos = geometry.getAttribute('position');
        const hips = new Box3();
        const shoulders = new Box3();
        const v = new Vector3();
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i);
          if (v.y <= 0.045 * a.rig!.torsoLen) hips.expandByPoint(v);
          if (v.y >= 0.44 * a.rig!.torsoLen && v.y <= 0.51 * a.rig!.torsoLen)
            shoulders.expandByPoint(v);
        }
        const h = hips.getSize(new Vector3());
        const sh = shoulders.getSize(new Vector3());
        expect(pos.count).toBeLessThanOrEqual(far ? 148 : 250);
        expect(geometry.index!.count / 3).toBeLessThanOrEqual(far ? 188 : 348);
        expect(h.x / sh.x).toBeLessThanOrEqual(0.78);
        expect(h.z / a.rig!.pelvis).toBeLessThanOrEqual(0.155);
        expect(h.x).toBeGreaterThan(0.27 * a.rig!.pelvis);
      });
    }
  }

  it('keeps the seated pelvis rear between 2 cm ahead of and 1 cm behind the saddle tail', () => {
    const a = posed('seated', 0);
    const body = a.joints!.body;
    const pos = body.geometry.getAttribute('position');
    let rear = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      if (pos.getY(i) > 0.045) continue;
      const v = new Vector3().fromBufferAttribute(pos, i);
      rear = Math.max(rear, inLean(a, body.localToWorld(v)).z);
    }
    const overhang = rear - (BIKE.saddleCenter[1] + BIKE.saddleLength / 2);
    expect(overhang).toBeGreaterThanOrEqual(-0.02);
    expect(overhang).toBeLessThanOrEqual(0.01);
  });

  it.each([
    [20, 1],
    [6, 4],
  ])('has a low crown and forehead coverage at %s sides, step %s', (sides, step) => {
    const geometry = helmetLump({ helmet: 0xffffff }, sides, step, true).build();
    geometry.computeBoundingBox();
    const box = geometry.boundingBox!;
    const size = box.getSize(new Vector3());
    const pos = geometry.getAttribute('position');
    let frontBottom = Infinity;
    for (let i = 0; i < pos.count; i++) {
      if (pos.getZ(i) < -0.09) frontBottom = Math.min(frontBottom, pos.getY(i));
    }
    expect(pos.count).toBeLessThanOrEqual(step === 1 ? 500 : 162);
    expect(geometry.index!.count / 3).toBeLessThanOrEqual(step === 1 ? 740 : 120);
    expect(size.y / size.z).toBeLessThanOrEqual(0.36);
    expect(box.max.y).toBeLessThanOrEqual(0.125);
    expect(box.min.z).toBeGreaterThanOrEqual(-0.097); // No bill ahead of the forehead.
    expect(frontBottom).toBeLessThanOrEqual(0.062);
    expect(frontBottom).toBeGreaterThan(0.056);
    geometry.dispose();
  });
});

/** Clip triangles to the seat's height band; vertex-only bounds miss edges crossing it. */
function clippedSeat(actor: RiderActor, far: boolean): Box3 {
  const parts: { geometry: BufferGeometry; node: Object3D }[] = [];
  if (far) parts.push(...farParts(actor));
  else
    actor.root.traverse((node) => {
      if (node instanceof Mesh && node.geometry.getAttribute('color'))
        parts.push({ geometry: node.geometry, node });
    });
  const shorts = new Color(actor.dressed!.shorts);
  const bodyPos = actor.joints!.body.geometry.getAttribute('position');
  let waist = -Infinity;
  for (let i = 0; i < bodyPos.count; i++) {
    if (Math.abs(bodyPos.getY(i) - 0.04 * actor.rig!.torsoLen) < 0.003)
      waist = Math.max(
        waist,
        inLean(actor, actor.torso.localToWorld(new Vector3().fromBufferAttribute(bodyPos, i))).y,
      );
  }
  const bottom = BIKE.saddleTop[0] * actor.rig!.bike - 0.15;
  const bounds = new Box3();
  for (const { geometry, node } of parts) {
    const pos = geometry.getAttribute('position');
    const color = geometry.getAttribute('color');
    const index = geometry.getIndex();
    for (let i = 0; i < (index?.count ?? pos.count); i += 3) {
      const ids = [0, 1, 2].map((j) => (index ? index.getX(i + j) : i + j));
      // Include the entire cuff blend conservatively, as well as solid shorts faces.
      if (
        !ids.some(
          (j) =>
            Math.abs(color.getX(j) - shorts.r) +
              Math.abs(color.getY(j) - shorts.g) +
              Math.abs(color.getZ(j) - shorts.b) <
            1e-6,
        )
      )
        continue;
      let polygon = ids.map((j) =>
        inLean(actor, node.localToWorld(new Vector3().fromBufferAttribute(pos, j))),
      );
      for (const [height, sign] of [
        [bottom, 1],
        [waist, -1],
      ]) {
        const clipped: Vector3[] = [];
        for (let j = 0; j < polygon.length; j++) {
          const a = polygon[j]!;
          const b = polygon[(j + 1) % polygon.length]!;
          const insideA = (a.y - height!) * sign! >= 0;
          const insideB = (b.y - height!) * sign! >= 0;
          if (insideA) clipped.push(a);
          if (insideA !== insideB) clipped.push(a.clone().lerp(b, (height! - a.y) / (b.y - a.y)));
        }
        polygon = clipped;
      }
      polygon.forEach((v) => bounds.expandByPoint(v));
    }
  }
  return bounds;
}

describe('the whole seated shorts silhouette', () => {
  for (const style of [0, 0.5, 1]) {
    for (const far of [false, true]) {
      it(`tapers below the shoulders without rear lobes, style ${style}, far ${far}`, () => {
        for (const crank of [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2]) {
          const a = posed('seated', crank, style);
          const seat = clippedSeat(a, far);
          const body = far
            ? farParts(a).find((p) => p.node === a.torso)!.geometry
            : a.joints!.body.geometry;
          const pos = body.getAttribute('position');
          const shoulders = new Box3();
          for (let i = 0; i < pos.count; i++) {
            if (pos.getY(i) >= 0.44 * a.rig!.torsoLen && pos.getY(i) <= 0.51 * a.rig!.torsoLen)
              shoulders.expandByPoint(
                inLean(a, a.torso.localToWorld(new Vector3().fromBufferAttribute(pos, i))),
              );
          }
          // Include the sleeve/deltoid surfaces in the actual shoulder outline.
          for (const arm of a.joints!.upperArms) {
            const meshes: { geometry: BufferGeometry; node: Object3D }[] = [];
            if (far) meshes.push(...farParts(a).filter((p) => p.node === arm));
            else
              arm.traverse((node) => {
                if (node instanceof Mesh) meshes.push({ geometry: node.geometry, node });
              });
            for (const { geometry, node } of meshes) {
              const vertices = geometry.getAttribute('position');
              for (let i = 0; i < vertices.count; i++)
                if (vertices.getY(i) >= -0.08 * a.rig!.limb)
                  shoulders.expandByPoint(
                    inLean(a, node.localToWorld(new Vector3().fromBufferAttribute(vertices, i))),
                  );
            }
          }
          const width = seat.max.x - seat.min.x;
          const shoulderWidth = shoulders.max.x - shoulders.min.x;
          const rear = (BIKE.saddleCenter[1] + BIKE.saddleLength / 2) * a.rig!.bike;
          expect.soft(width / shoulderWidth).toBeLessThanOrEqual(0.8);
          // A several-centimeter reduction even when broad deltoids make the ratio pass.
          expect.soft(width).toBeLessThanOrEqual(0.32 + 0.16 * style);
          expect.soft(seat.max.z - rear).toBeLessThanOrEqual(-0.005 + 0.015 * style);
          expect(width).toBeGreaterThan(0.27 * a.rig!.pelvis);
          if (!far) {
            const distant = clippedSeat(a, true);
            expect(Math.abs(width - (distant.max.x - distant.min.x))).toBeLessThan(0.02);
            expect(Math.abs(seat.max.z - distant.max.z)).toBeLessThan(0.01);
          }
        }
      });
    }
  }
});

describe('the lowered helmet covers the head without a bill', () => {
  it.each([false, true])('covers the upper skull without skin through the crown, far %s', (far) => {
    const a = createRider(1, false, 'round', 0);
    const head = a.root.getObjectByName('head') as Mesh;
    const helmet = a.root.getObjectByName('helmet') as Mesh;
    // Both geometries are in the same head frame; raycast without the pose transform.
    const shell = new Mesh(
      far ? helmetLump(a.dressed!, 6, 4, true).build() : helmet.geometry,
      helmet.material,
    );
    shell.updateMatrixWorld(true);
    const ray = new Raycaster();
    const skull = far
      ? headLump(a.dressed!, a.rig!, { sides: 6, step: 2, plain: true }).build()
      : head.geometry;
    const p = skull.getAttribute('position');
    let checked = 0;
    for (let i = 0; i < p.count; i++) {
      const v = new Vector3().fromBufferAttribute(p, i);
      if (v.y < 0.06) continue;
      ray.set(new Vector3(v.x, 1, v.z), new Vector3(0, -1, 0));
      const hits = ray.intersectObject(shell);
      expect(hits.length).toBeGreaterThan(0);
      expect.soft(hits[0]!.point.y, JSON.stringify(v)).toBeGreaterThanOrEqual(v.y + 0.001);
      checked++;
    }
    expect(checked).toBeGreaterThan(5);
    if (far) {
      skull.dispose();
      shell.geometry.dispose();
    }
  });
});

describe('the helmet front and ear coverage', () => {
  for (const [sides, step] of [
    [20, 1],
    [6, 4],
  ]) {
    it(`stays within 1 cm of the forehead at each height, ${sides} sides`, () => {
      const geometry = helmetLump({ helmet: 0xffffff }, sides, step, true).build();
      const pos = geometry.getAttribute('position');
      let checked = 0;
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i);
        if (pos.getZ(i) >= -0.06 || y < 0.06 || y > 0.095) continue;
        // The head's forehead profile narrows from 9 cm to 6.6 cm over this height band.
        const foreheadZ = -(0.09 + ((y - 0.06) / 0.035) * (0.066 - 0.09));
        expect.soft(foreheadZ - pos.getZ(i)).toBeLessThanOrEqual(0.01);
        checked++;
      }
      expect(checked).toBeGreaterThan(5);
      geometry.dispose();
    });

    it(`brings both side surfaces within 5 mm above the ear line, ${sides} sides`, () => {
      const geometry = helmetLump({ helmet: 0xffffff }, sides, step, true).build();
      const pos = geometry.getAttribute('position');
      for (const side of [-1, 1]) {
        let bottom = Infinity;
        for (let i = 0; i < pos.count; i++) {
          if (side * pos.getX(i) > 0.075 && Math.abs(pos.getZ(i) - HELMET.ear.z) < 0.005)
            bottom = Math.min(bottom, pos.getY(i));
        }
        expect(bottom - HELMET.ear.top).toBeLessThanOrEqual(0.005);
        expect(bottom - HELMET.ear.top).toBeGreaterThanOrEqual(-0.004);
      }
      geometry.dispose();
    });
  }
});
