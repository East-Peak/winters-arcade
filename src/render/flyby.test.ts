import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadTrack, sampleAt, toWorld } from '../track';
import {
  bunchOf,
  createFlybyDirector,
  flybyPose,
  planShot,
  SHOT_NAMES,
  SHOT_SECONDS,
  shotAt,
  type Bunch,
} from './flyby';

const track = loadTrack('winters');
const bunch = (s: number, v = 12, moto?: { s: number; d: number }): Bunch =>
  bunchOf(
    [
      { s: s + 8, d: 1 },
      { s, d: -1.5 },
      { s: s - 6, d: 2.2 },
      { s: s - 9, d: 0 },
    ],
    v,
    moto,
  );

const frameAt = (s: number) => {
  const { heading } = sampleAt(track, s);
  return {
    f: { x: Math.sin(heading), z: -Math.cos(heading) },
    r: { x: Math.cos(heading), z: Math.sin(heading) },
  };
};
const dot = (a: { x: number; z: number }, x: number, z: number) => a.x * x + a.z * z;

describe('the shot schedule', () => {
  it('has six shots, each 5 to 7 seconds long', () => {
    expect(SHOT_NAMES).toEqual(['roadside', 'head-on', 'overhead', 'low-rear', 'orbit', 'moto']);
    expect(SHOT_SECONDS).toHaveLength(6);
    for (const d of SHOT_SECONDS) {
      expect(d).toBeGreaterThanOrEqual(5);
      expect(d).toBeLessThanOrEqual(7);
    }
  });

  it('cuts at the shot lengths and cycles', () => {
    expect(shotAt(0)).toMatchObject({ index: 0, name: 'roadside', local: 0 });
    const first = SHOT_SECONDS[0]!;
    expect(shotAt(first - 0.01).index).toBe(0);
    expect(shotAt(first + 0.01)).toMatchObject({ index: 1, name: 'head-on' });
    const total = SHOT_SECONDS.reduce((a, b) => a + b, 0);
    expect(shotAt(total + 0.5)).toMatchObject({ index: 0, name: 'roadside' });
    expect(shotAt(total * 3 + first + 0.2).index).toBe(1);
  });

  it('reports how far into the shot it is', () => {
    const first = SHOT_SECONDS[0]!;
    expect(shotAt(first + 1.5).local).toBeCloseTo(1.5);
  });
});

describe('bunchOf', () => {
  it('finds the leader, the tail and the middle of the riders', () => {
    const b = bunch(500);
    expect(b.leader.s).toBe(508);
    expect(b.tail.s).toBe(491);
    expect(b.center.s).toBeCloseTo(498.25);
    expect(b.v).toBe(12);
  });
});

describe('bunchOf: a rider far off the front or back is not the bunch', () => {
  it('frames the group around the leader, not a straggler left behind', () => {
    const b = bunchOf(
      [
        { s: 700, d: 0 },
        { s: 690, d: 1 },
        { s: 680, d: -1 },
        { s: 400, d: 0 },
      ],
      12,
    );
    expect(b.leader.s).toBe(700);
    expect(b.tail.s).toBe(680);
    expect(b.center.s).toBeCloseTo(690);
  });
});

describe('shots keep the subject out from under the title', () => {
  /** How far across the frame the bunch's middle sits, 0 left edge to 1 right, for a view of `aspect`. */
  const across = (name: 'head-on' | 'overhead' | 'low-rear' | 'orbit', aspect: number): number => {
    const b = bunch(900);
    const pose = flybyPose(track, name, 1, b, planShot(name, b, 6), aspect);
    const subject = name === 'orbit' ? b.leader : b.center;
    const c = toWorld(track, subject.s, subject.d);
    // The camera's axes: forward in three dimensions, right level with the ground.
    const f = new Vector3(
      pose.target.x - pose.position.x,
      pose.target.y - pose.position.y,
      pose.target.z - pose.position.z,
    ).normalize();
    const right = new Vector3().crossVectors(f, new Vector3(0, 1, 0)).normalize();
    const toC = new Vector3(
      c.x - pose.position.x,
      c.y + 1 - pose.position.y,
      c.z - pose.position.z,
    );
    const ndcX = toC.dot(right) / toC.dot(f) / (Math.tan((pose.fov * Math.PI) / 360) * aspect);
    return 0.5 + ndcX / 2;
  };
  it('puts every subject in the right two thirds of a wide frame', () => {
    for (const name of ['head-on', 'overhead', 'low-rear', 'orbit'] as const) {
      const x = across(name, 16 / 9);
      expect(x, name).toBeGreaterThan(0.55);
      expect(x, name).toBeLessThan(0.8);
    }
  });
  it('keeps them in the middle band of a tall frame', () => {
    for (const name of ['head-on', 'overhead', 'low-rear', 'orbit'] as const) {
      expect(Math.abs(across(name, 390 / 664) - 0.5), name).toBeLessThan(0.08);
    }
  });
});

describe('planShot: shots pick a point the riders arrive at', () => {
  it('puts the roadside camera where the bunch centre will be mid-shot', () => {
    const b = bunch(500, 12);
    const plan = planShot('roadside', b, 6);
    expect(plan.anchorS).toBeCloseTo(b.center.s + 12 * 3);
  });
});

describe('flybyPose', () => {
  const d = 6;
  it('roadside: beside the road, low, looking across at the anchor, bunch ahead of it at the start', () => {
    const b = bunch(500, 12);
    const plan = planShot('roadside', b, d);
    const pose = flybyPose(track, 'roadside', 0, b, plan);
    const { f, r } = frameAt(plan.anchorS!);
    const p = toWorld(track, plan.anchorS!, 0);
    const off = { x: pose.position.x - p.x, z: pose.position.z - p.z };
    expect(dot(off, r.x, r.z)).toBeGreaterThan(track.roadWidth / 2);
    expect(Math.abs(dot(off, f.x, f.z))).toBeLessThan(0.5);
    expect(pose.position.y - p.y).toBeLessThan(2.5);
    const look = { x: pose.target.x - pose.position.x, z: pose.target.z - pose.position.z };
    expect(dot(look, r.x, r.z)).toBeLessThan(0);
    // The bunch is up the road at the start and has passed by the end: the camera does not move.
    const later = flybyPose(track, 'roadside', d, bunch(500 + 12 * d), plan);
    expect(later.position).toEqual(pose.position);
  });

  it('head-on: ahead of the leader at head height, looking back at the bunch', () => {
    for (const local of [0, 3, 5.4]) {
      const b = bunch(700 + local * 12, 12);
      const pose = flybyPose(track, 'head-on', local, b, planShot('head-on', b, 5.5));
      const { f } = frameAt(b.leader.s);
      const lead = toWorld(track, b.leader.s, b.leader.d);
      const ahead = dot({ x: pose.position.x - lead.x, z: pose.position.z - lead.z }, f.x, f.z);
      expect(ahead).toBeGreaterThan(4);
      expect(ahead).toBeLessThan(10);
      expect(pose.position.y - lead.y).toBeLessThan(3);
      expect(
        dot({ x: pose.target.x - pose.position.x, z: pose.target.z - pose.position.z }, f.x, f.z),
      ).toBeLessThan(0);
    }
  });

  it('overhead: high above and to one side, looking down at the middle of the bunch', () => {
    const b = bunch(900);
    const pose = flybyPose(track, 'overhead', 2, b, planShot('overhead', b, 6.5));
    const c = toWorld(track, b.center.s, b.center.d);
    expect(pose.position.y - c.y).toBeGreaterThan(7);
    expect(Math.hypot(pose.position.x - c.x, pose.position.z - c.z)).toBeLessThan(25);
    expect(Math.hypot(pose.target.x - c.x, pose.target.z - c.z)).toBeLessThan(10);
  });

  it('low-rear: a hand above the road, just behind the bunch, looking up it', () => {
    const b = bunch(900);
    const pose = flybyPose(track, 'low-rear', 1, b, planShot('low-rear', b, 5));
    const { f } = frameAt(b.tail.s);
    const t = toWorld(track, b.tail.s, b.tail.d);
    expect(pose.position.y - t.y).toBeLessThan(1.2);
    expect(pose.position.y - t.y).toBeGreaterThan(0);
    expect(dot({ x: pose.position.x - t.x, z: pose.position.z - t.z }, f.x, f.z)).toBeLessThan(0);
    expect(
      dot({ x: pose.target.x - pose.position.x, z: pose.target.z - pose.position.z }, f.x, f.z),
    ).toBeGreaterThan(3);
  });

  it('orbit: circles the leader at a steady radius, slowly', () => {
    const b = bunch(1100);
    const lead = toWorld(track, b.leader.s, b.leader.d);
    const at = (local: number) => flybyPose(track, 'orbit', local, b, planShot('orbit', b, 7));
    const radius = (p: ReturnType<typeof at>) =>
      Math.hypot(p.position.x - lead.x, p.position.z - lead.z);
    const a = at(0);
    const c = at(6);
    expect(radius(a)).toBeCloseTo(radius(c), 5);
    expect(radius(a)).toBeGreaterThan(4);
    expect(radius(a)).toBeLessThan(12);
    const angle = (p: ReturnType<typeof at>) =>
      Math.atan2(p.position.z - lead.z, p.position.x - lead.x);
    const turn = Math.abs(Math.atan2(Math.sin(angle(c) - angle(a)), Math.cos(angle(c) - angle(a))));
    expect(turn).toBeGreaterThan(0.8);
    expect(turn).toBeLessThan(3.2);
  });
});

describe('the director plans from the speed the bunch is actually riding', () => {
  it('uses the observed speed, not the one reported, to place the roadside camera', () => {
    const director = createFlybyDirector();
    // The bunch reports 12 m/s but covers 4 m a second.
    for (let t = 0; t <= 2; t += 0.1) director.pose(track, t, bunch(300 + 4 * t, 12));
    const cut = SHOT_SECONDS.reduce((a, b) => a + b, 0);
    // Keep feeding positions at 4 m/s up to the next roadside cut; the plan is made there.
    for (let t = 2; t < cut; t += 0.1) director.pose(track, t, bunch(300 + 4 * t, 12));
    const at = director.pose(track, cut, bunch(300 + 4 * cut, 12));
    const planned = toWorld(track, 300 + 4 * cut + 4 * (SHOT_SECONDS[0]! / 2), 0);
    expect(Math.hypot(at.target.x - planned.x, at.target.z - planned.z)).toBeLessThan(2);
  });
});

describe('the moto shot', () => {
  const moto = { s: 1000, d: -1.9 };
  it('looks back at the moto ref from ahead of it, low and close, with the bunch behind it', () => {
    const b = bunch(940, 12, moto);
    const pose = flybyPose(track, 'moto', 1, b, planShot('moto', b, 6));
    const { f } = frameAt(moto.s);
    const m = toWorld(track, moto.s, moto.d);
    const ahead = dot({ x: pose.position.x - m.x, z: pose.position.z - m.z }, f.x, f.z);
    expect(ahead).toBeGreaterThan(5);
    expect(ahead).toBeLessThan(18);
    expect(pose.position.y - m.y).toBeLessThan(3);
    expect(
      dot({ x: pose.target.x - pose.position.x, z: pose.target.z - pose.position.z }, f.x, f.z),
    ).toBeLessThan(0);
    // The bunch is behind the moto: further along the line of sight than the moto is.
    const bunchAt = toWorld(track, b.center.s, b.center.d);
    const toMoto = Math.hypot(m.x - pose.position.x, m.z - pose.position.z);
    const toBunch = Math.hypot(bunchAt.x - pose.position.x, bunchAt.z - pose.position.z);
    expect(toBunch).toBeGreaterThan(toMoto + 30);
  });

  it('keeps the moto in the right two thirds of a wide frame, and the middle of a tall one', () => {
    const across = (aspect: number): number => {
      const b = bunch(940, 12, moto);
      const pose = flybyPose(track, 'moto', 1, b, planShot('moto', b, 6), aspect);
      const c = toWorld(track, moto.s, moto.d);
      const f = new Vector3(
        pose.target.x - pose.position.x,
        pose.target.y - pose.position.y,
        pose.target.z - pose.position.z,
      ).normalize();
      const right = new Vector3().crossVectors(f, new Vector3(0, 1, 0)).normalize();
      const toC = new Vector3(
        c.x - pose.position.x,
        c.y + 1.3 - pose.position.y,
        c.z - pose.position.z,
      );
      return (
        0.5 + toC.dot(right) / toC.dot(f) / (Math.tan((pose.fov * Math.PI) / 360) * aspect) / 2
      );
    };
    expect(across(16 / 9)).toBeGreaterThan(0.55);
    expect(across(16 / 9)).toBeLessThan(0.8);
    expect(Math.abs(across(390 / 664) - 0.5)).toBeLessThan(0.08);
  });

  it('falls back to the leader when there is no moto', () => {
    const b = bunch(940);
    const pose = flybyPose(track, 'moto', 1, b, planShot('moto', b, 6));
    expect(Number.isFinite(pose.position.x + pose.position.y + pose.position.z)).toBe(true);
  });
});

describe('the director', () => {
  it('holds one shot, cuts on schedule and plans each new shot from the bunch as it is then', () => {
    const director = createFlybyDirector();
    const b0 = bunch(300);
    const first = director.pose(track, 0, b0);
    const same = director.pose(track, 1, bunch(312));
    expect(same.position).toEqual(first.position); // the roadside camera is fixed
    const cut = director.pose(track, SHOT_SECONDS[0]! + 0.1, bunch(380));
    expect(cut.position).not.toEqual(first.position);
    expect(director.shot().name).toBe('head-on');
  });
});
