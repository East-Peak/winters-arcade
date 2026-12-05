import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { touchLayout } from '../input/touchLayout';
import { loadTrack, sampleAt, toWorld, type Track } from '../track';
import {
  cameraPose,
  flatRoadDown,
  LANDSCAPE_RIG,
  PHONE_LANDSCAPE_RIG,
  PORTRAIT_RIG,
  rigForAspect,
  type CameraRig,
} from './camera';

const track = loadTrack('slice');

describe('chase camera', () => {
  it('uses the portrait rig on tall screens and the landscape rig otherwise', () => {
    expect(rigForAspect(390 / 844)).toBe(PORTRAIT_RIG);
    expect(rigForAspect(16 / 9)).toBe(LANDSCAPE_RIG);
  });

  it('sits above and behind the rider, looking up the road', () => {
    for (const rig of [LANDSCAPE_RIG, PORTRAIT_RIG]) {
      for (const s of [50, 700, 1340, 1800]) {
        const pose = cameraPose(track, s, 1.8, rig);
        const rider = toWorld(track, s, 1.8);
        const { heading } = sampleAt(track, s);
        const forward = { x: Math.sin(heading), z: -Math.cos(heading) };
        const behind =
          (rider.x - pose.position.x) * forward.x + (rider.z - pose.position.z) * forward.z;
        const ahead = (pose.target.x - rider.x) * forward.x + (pose.target.z - rider.z) * forward.z;
        expect(pose.position.y).toBeGreaterThan(rider.y + 5);
        expect(behind).toBeGreaterThan(3);
        expect(ahead).toBeGreaterThan(5);
      }
    }
  });

  it('turns with the road before the rider reaches the bend', () => {
    // On the descent's left sweep the camera's yaw leads the rider's own heading.
    const s = 1300;
    const pose = cameraPose(track, s, 1.8, LANDSCAPE_RIG);
    const rider = toWorld(track, s, 1.8 * LANDSCAPE_RIG.lateralFollow);
    const yaw = Math.atan2(rider.x - pose.position.x, -(rider.z - pose.position.z));
    const lead = yaw - sampleAt(track, s).heading;
    expect(sampleAt(track, s + LANDSCAPE_RIG.yawLead).curvature).toBeLessThan(0);
    expect(lead).toBeLessThan(0);
  });

  it('follows the rider across the road only partially, so steering reads on screen', () => {
    const left = cameraPose(track, 500, -3, LANDSCAPE_RIG);
    const right = cameraPose(track, 500, 3, LANDSCAPE_RIG);
    const shift = Math.hypot(
      right.position.x - left.position.x,
      right.position.z - left.position.z,
    );
    expect(shift).toBeGreaterThan(1);
    expect(shift).toBeLessThan(6 * 0.8);
  });

  it('stays valid past the end of the course', () => {
    const pose = cameraPose(track, track.length + 50, 0, PORTRAIT_RIG);
    expect(Object.values(pose.position).every(Number.isFinite)).toBe(true);
    expect(Object.values(pose.target).every(Number.isFinite)).toBe(true);
  });
});

/** A flat, straight road due north: the framing's own numbers, with no hill or bend in them. */
const flat: Track = {
  ...track,
  samples: track.samples.map((sample, i) => ({
    s: sample.s,
    x: 0,
    y: 0,
    z: -i * track.step,
    heading: 0,
    curvature: 0,
    grade: 0,
  })),
};
const AT = 500;

/** The race camera behind a rider in the middle of that road, as the renderer sets it up. */
function lens(rig: CameraRig, aspect: number): PerspectiveCamera {
  const pose = cameraPose(flat, AT, 0, rig);
  const camera = new PerspectiveCamera(pose.fov, aspect, 0.1, 600);
  camera.position.set(pose.position.x, pose.position.y, pose.position.z);
  camera.lookAt(pose.target.x, pose.target.y, pose.target.z);
  camera.updateMatrixWorld();
  return camera;
}

/** How far down the screen (0 top, 1 bottom) a point `ahead` metres up the road and `up` metres above it is drawn. */
function down(rig: CameraRig, aspect: number, ahead: number, up: number): number {
  const camera = lens(rig, aspect);
  const road = toWorld(flat, AT + ahead, 0);
  return (1 - new Vector3(road.x, road.y + up, road.z).project(camera).y) / 2;
}

/** The share of the screen's width that one metre across the road at the rider takes. */
function metreAcross(rig: CameraRig, aspect: number): number {
  const camera = lens(rig, aspect);
  const [left, right] = [-0.5, 0.5].map((d) => {
    const p = toWorld(flat, AT, d);
    return new Vector3(p.x, p.y + RIDER.middle, p.z).project(camera).x;
  }) as [number, number];
  return (right - left) / 2;
}

/** The farthest road ahead of the rider, metres, drawn below a line `line` of the way down the screen. */
function roadAheadBelow(rig: CameraRig, aspect: number, line: number): number {
  let ahead = 0;
  while (ahead < 400 && down(rig, aspect, ahead + 1, 0) >= line) ahead++;
  return ahead;
}

/** The rider is about this tall on the bike, metres, and their middle is about a metre up. */
const RIDER = { tall: 1.7, middle: 1 };
/** The portrait rig the game had until December 2026: it drew the rider 84% of the way down. */
const OLD_PORTRAIT: CameraRig = { ...PORTRAIT_RIG, back: 9, height: 15, lookAhead: 11, fov: 62 };

describe('where the portrait camera puts the rider on a phone', () => {
  const phones = [
    // The top bars' share of the height is measured off the running game at each size.
    {
      name: 'iPhone 13',
      width: 390,
      height: 844,
      insets: { top: 47, right: 0, bottom: 34, left: 0 },
      hud: 0.17,
    },
    {
      name: 'iPhone SE',
      width: 375,
      height: 667,
      insets: { top: 20, right: 0, bottom: 0, left: 0 },
      hud: 0.23,
    },
  ];

  it.each(phones)('$name: about two thirds of the way down, above the thumbs', (phone) => {
    const aspect = phone.width / phone.height;
    const middle = down(PORTRAIT_RIG, aspect, 0, RIDER.middle);
    expect(middle).toBeGreaterThanOrEqual(0.62);
    expect(middle).toBeLessThanOrEqual(0.68);
    // The thumbs rest on the steering pad and on PUSH: the rider's middle is above the first and
    // the tires are above the second.
    const layout = touchLayout(phone.width, phone.height, phone.insets);
    expect(middle * phone.height).toBeLessThan(layout.steer.t);
    expect(down(PORTRAIT_RIG, aspect, 0, 0) * phone.height).toBeLessThan(layout.push.t);
  });

  it.each(phones)('$name: is not drawn noticeably smaller for it', (phone) => {
    const aspect = phone.width / phone.height;
    // Seen from lower down the rider stands taller on the screen; a metre across the road at
    // their wheel is the true scale, and it gives up no more than a tenth.
    const tall = (rig: CameraRig): number =>
      down(rig, aspect, 0, 0) - down(rig, aspect, 0, RIDER.tall);
    expect(tall(PORTRAIT_RIG)).toBeGreaterThanOrEqual(tall(OLD_PORTRAIT));
    expect(metreAcross(PORTRAIT_RIG, aspect)).toBeGreaterThanOrEqual(
      0.9 * metreAcross(OLD_PORTRAIT, aspect),
    );
  });

  it.each(phones)('$name: the road ahead still shows under the top bars', (phone) => {
    const aspect = phone.width / phone.height;
    const ahead = roadAheadBelow(PORTRAIT_RIG, aspect, phone.hud);
    // No less than nine tenths of what the old rig showed, and never under 35 m: about 3 s at race pace.
    expect(ahead).toBeGreaterThanOrEqual(0.9 * roadAheadBelow(OLD_PORTRAIT, aspect, phone.hud));
    expect(ahead).toBeGreaterThanOrEqual(35);
  });

  it('shows 40 m and more of flat road ahead on an iPhone 13', () => {
    expect(roadAheadBelow(PORTRAIT_RIG, 390 / 844, 0.17)).toBeGreaterThanOrEqual(40);
  });

  it('keeps the riders bunched just behind in the picture', () => {
    // The bottom edge of the screen is at least 5 m behind the rider (the old rig stopped at 2 m).
    expect(down(PORTRAIT_RIG, 390 / 844, -5, 0)).toBeLessThan(1);
  });
});

describe('the flat-road rule of thumb the layout uses', () => {
  it('says where a point is drawn, the same as the camera itself does', () => {
    for (const rig of [PORTRAIT_RIG, LANDSCAPE_RIG, OLD_PORTRAIT])
      for (const [ahead, up] of [
        [0, 0],
        [0, 1],
        [0, 2],
        [30, 0],
        [-4, 1],
      ] as const)
        expect(flatRoadDown(rig, ahead, up)).toBeCloseTo(down(rig, 0.5, ahead, up), 9);
  });
});

describe('the landscape camera', () => {
  it('is as it was: the portrait framing is the phone held upright, nothing else', () => {
    expect(LANDSCAPE_RIG).toEqual({
      back: 12,
      height: 10.5,
      lookAhead: 12,
      yawLead: 16,
      lateralFollow: 0.5,
      fov: 50,
    });
  });
});

describe('where the camera puts the rider on a phone held sideways', () => {
  const insets = { top: 0, right: 47, bottom: 21, left: 47 };
  const phones = [
    { name: '844x390', width: 844, height: 390 },
    { name: '844x300 (browser bars)', width: 844, height: 300 },
    { name: '750x342', width: 750, height: 342 },
  ].map((phone) => ({
    ...phone,
    aspect: phone.width / phone.height,
    // The top bar is one row that ends 62 px down (style.css).
    hud: 62 / phone.height,
  }));

  it('has a rig of its own: a landscape view no taller than a phone', () => {
    for (const phone of phones)
      expect(rigForAspect(phone.aspect, phone.height)).toBe(PHONE_LANDSCAPE_RIG);
    // A desktop window, wide or ultrawide, and a tablet on its side keep the landscape rig.
    expect(rigForAspect(1280 / 720, 720)).toBe(LANDSCAPE_RIG);
    expect(rigForAspect(2560 / 1080, 1080)).toBe(LANDSCAPE_RIG);
    expect(rigForAspect(1133 / 744, 744)).toBe(LANDSCAPE_RIG);
    expect(rigForAspect(16 / 9)).toBe(LANDSCAPE_RIG);
    expect(rigForAspect(390 / 844, 844)).toBe(PORTRAIT_RIG);
    expect(rigForAspect(320 / 480, 480)).toBe(PORTRAIT_RIG);
  });

  it('about three quarters of the way down, with the whole bike in the picture', () => {
    const middle = flatRoadDown(PHONE_LANDSCAPE_RIG, 0, RIDER.middle);
    expect(middle).toBeGreaterThanOrEqual(0.72);
    expect(middle).toBeLessThanOrEqual(0.78);
    expect(flatRoadDown(PHONE_LANDSCAPE_RIG, 0, 0)).toBeLessThanOrEqual(0.82);
    // The landscape rig a phone had before drew the tires 88% down.
    expect(flatRoadDown(LANDSCAPE_RIG, 0, 0)).toBeGreaterThan(0.88);
  });

  it('shows the rider on the wheel behind whole', () => {
    // Three metres back, tires and all: the rig before cut them off under the bottom edge.
    expect(flatRoadDown(PHONE_LANDSCAPE_RIG, -3, 0)).toBeLessThanOrEqual(0.96);
    expect(flatRoadDown(LANDSCAPE_RIG, -3, 0)).toBeGreaterThan(1);
  });

  it.each(phones)('$name: is not drawn noticeably smaller, and no wider', (phone) => {
    const before = metreAcross(LANDSCAPE_RIG, phone.aspect);
    const now = metreAcross(PHONE_LANDSCAPE_RIG, phone.aspect);
    expect(now).toBeGreaterThanOrEqual(0.93 * before);
    expect(now).toBeLessThanOrEqual(before);
  });

  it.each(phones)('$name: 45 m and more of road ahead shows under the top bar', (phone) => {
    expect(roadAheadBelow(PHONE_LANDSCAPE_RIG, phone.aspect, phone.hud)).toBeGreaterThanOrEqual(45);
  });

  it.each(phones)(
    '$name: the rider is between the thumbs wherever on the road they ride, either hand',
    (phone) => {
      // Across the road at the rider, as the camera that half-follows them draws it: px from the left.
      const across = (lateral: number): number => {
        const pose = cameraPose(flat, AT, lateral, PHONE_LANDSCAPE_RIG);
        const camera = new PerspectiveCamera(pose.fov, phone.aspect, 0.1, 600);
        camera.position.set(pose.position.x, pose.position.y, pose.position.z);
        camera.lookAt(pose.target.x, pose.target.y, pose.target.z);
        camera.updateMatrixWorld();
        const p = toWorld(flat, AT, lateral);
        const x = new Vector3(p.x, p.y + RIDER.middle, p.z).project(camera).x;
        return ((x + 1) / 2) * phone.width;
      };
      const half = flat.roadWidth / 2;
      const shoulder = 0.4 * metreAcross(PHONE_LANDSCAPE_RIG, phone.aspect) * phone.width;
      const [leftmost, rightmost] = [across(-half) - shoulder, across(half) + shoulder];
      for (const hand of ['right', 'left'] as const) {
        const g = touchLayout(phone.width, phone.height, insets, hand);
        // The race rail stands 64 px wide over EASE, on the side away from the road (readouts.css).
        const [from, to] =
          hand === 'right' ? [g.steer.r, g.ease.r - 64] : [g.ease.l + 64, g.steer.l];
        expect(leftmost).toBeGreaterThanOrEqual(from);
        expect(rightmost).toBeLessThanOrEqual(to);
      }
    },
  );
});
