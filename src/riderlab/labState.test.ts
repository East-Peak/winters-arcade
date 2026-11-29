import { describe, expect, it } from 'vitest';
import { LANDSCAPE_RIG } from '../render/camera';
import {
  advanceCrank,
  clampOrbit,
  frameHeightPx,
  labDefaults,
  nextKit,
  orbitPosition,
  parseLab,
  raceView,
  STYLE_PRESETS,
  POSES,
  riderView,
  stepCrank,
} from './labState';

const q = (s: string) => new URLSearchParams(s);

describe('parseLab', () => {
  it('starts on the round rider, seated, the default frame, paused at the top of the stroke', () => {
    const s = parseLab(q('riderlab'));
    expect(s).toEqual(labDefaults());
    expect(s.model).toBe('round');
    expect(s.pose).toBe('seated');
    expect(s.height).toBe('default');
  });
  it('reads the model, frame height, kit, pose and crank from the address', () => {
    const s = parseLab(q('riderlab&riders=fine&res=540&kit=3&pose=lean-left&crank=90'));
    expect(s.model).toBe('fine');
    expect(s.height).toBe('540');
    expect(s.kit).toBe(3);
    expect(s.pose).toBe('lean-left');
    expect(s.crank).toBeCloseTo(Math.PI / 2);
  });
  it('ignores what it does not know', () => {
    const s = parseLab(q('riderlab&riders=x&res=999&kit=99&pose=nope&crank=abc'));
    expect(s).toEqual(labDefaults());
  });
  it('reads the camera and the play flags', () => {
    const s = parseLab(q('riderlab&yaw=180&pitch=20&dist=3&play&spin'));
    expect(s.yaw).toBeCloseTo(Math.PI);
    expect(s.pitch).toBeCloseTo((20 * Math.PI) / 180);
    expect(s.distance).toBe(3);
    expect(s.playing).toBe(true);
    expect(s.spin).toBe(true);
  });
});

describe('parseLab: close-up aids', () => {
  it('reads an orbit target and a bike-only flag', () => {
    const s = parseLab(q('riderlab&tx=0.1&ty=1.5&tz=-0.4&bare'));
    expect(s.target).toEqual([0.1, 1.5, -0.4]);
    expect(s.bare).toBe(true);
    expect(parseLab(q('riderlab')).target).toEqual([0, 1, -0.05]);
    expect(parseLab(q('riderlab')).bare).toBe(false);
  });
});

describe('the orthographic side view', () => {
  it('is off by default and reads ?ortho= as the visible height in meters', () => {
    expect(parseLab(q('riderlab')).ortho).toBe(0);
    expect(parseLab(q('riderlab&ortho=2.4')).ortho).toBe(2.4);
    expect(parseLab(q('riderlab&ortho=-1')).ortho).toBe(0);
    expect(parseLab(q('riderlab&ortho=x')).ortho).toBe(0);
  });
});

describe('the crank', () => {
  it('steps by degrees and wraps into 0..2pi', () => {
    expect(stepCrank(0, 15)).toBeCloseTo((15 * Math.PI) / 180);
    expect(stepCrank(0, -15)).toBeCloseTo(2 * Math.PI - (15 * Math.PI) / 180);
    expect(stepCrank(2 * Math.PI - 0.01, 15)).toBeLessThan(0.3);
  });
  it('advances by cadence in revolutions per second', () => {
    expect(advanceCrank(0, 1.5, 0.1)).toBeCloseTo(1.5 * 2 * Math.PI * 0.1);
    expect(advanceCrank(1, 0, 1)).toBeCloseTo(1);
    expect(advanceCrank(6, 1, 1)).toBeLessThan(2 * Math.PI);
  });
});

describe('poses', () => {
  it('lists the poses the game uses (seated, working, on the rivet, out of the saddle, both leans) and the drops and cornering', () => {
    expect(POSES.map((p) => p.id)).toEqual([
      'seated',
      'working',
      'rivet',
      'windup',
      'lean-left',
      'lean-right',
      'drops',
      'corner-left',
      'corner-right',
    ]);
  });
  it('turns a state into the view the race scene would hand the rider', () => {
    const base = labDefaults();
    expect(riderView({ ...base, pose: 'windup' }).windUp).toBe(true);
    expect(riderView({ ...base, pose: 'rivet' }).effort).toBe('rivet');
    expect(riderView({ ...base, pose: 'lean-right' }).lean).toBeGreaterThan(0);
    expect(riderView({ ...base, pose: 'lean-left' }).lean).toBeLessThan(0);
    expect(riderView({ ...base, pose: 'drops' }).grip).toBe('drops');
    expect(riderView({ ...base, pose: 'seated' }).grip).toBeUndefined();
    expect(riderView({ ...base, pose: 'corner-right' })).toMatchObject({
      grip: 'drops',
      lean: 0.3,
    });
    expect(riderView({ ...base, crank: 2 }).pedal).toBe(2);
    expect(riderView({ ...base, wake: true }).wakeHeat).toBeGreaterThan(0);
  });
});

describe('pose crank', () => {
  it('puts the outside pedal down for a corner, and leaves the crank alone for the rest', () => {
    expect(POSES.find((p) => p.id === 'corner-right')?.crank).toBeCloseTo(Math.PI);
    expect(POSES.find((p) => p.id === 'corner-left')?.crank).toBeCloseTo(0);
    expect(POSES.find((p) => p.id === 'seated')?.crank).toBeUndefined();
  });
});

describe('kits and frame heights', () => {
  it('cycles through the six kits', () => {
    expect(nextKit(0)).toBe(1);
    expect(nextKit(5)).toBe(0);
  });
  it('maps a frame height to pixels: 360 by default, 540, 720, or the whole canvas', () => {
    expect(frameHeightPx('default', 900)).toBe(360);
    expect(frameHeightPx('540', 900)).toBe(540);
    expect(frameHeightPx('720', 900)).toBe(720);
    expect(frameHeightPx('full', 900)).toBe(900);
    expect(frameHeightPx('720', 500)).toBe(500);
  });
});

describe('the orbit camera', () => {
  it('sits behind the rider at yaw 0 and in front at yaw pi (forward is -z)', () => {
    const back = orbitPosition({ yaw: 0, pitch: 0, distance: 4 }, [0, 1, 0]);
    expect(back[2]).toBeCloseTo(4);
    expect(back[1]).toBeCloseTo(1);
    const front = orbitPosition({ yaw: Math.PI, pitch: 0, distance: 4 }, [0, 1, 0]);
    expect(front[2]).toBeCloseTo(-4);
  });
  it('goes up with pitch and keeps its distance from the target', () => {
    const p = orbitPosition({ yaw: 1, pitch: 0.8, distance: 3 }, [0, 1, 0]);
    expect(p[1]).toBeGreaterThan(1);
    expect(Math.hypot(p[0], p[1] - 1, p[2])).toBeCloseTo(3);
  });
  it('clamps pitch short of the poles and above the ground, and the zoom to a sane range', () => {
    const c = clampOrbit({ yaw: 9, pitch: 5, distance: 100 });
    expect(c.pitch).toBeLessThan(Math.PI / 2);
    expect(c.distance).toBeLessThanOrEqual(40);
    expect(clampOrbit({ yaw: 0, pitch: -5, distance: 0.1 }).distance).toBeGreaterThanOrEqual(0.3);
    expect(clampOrbit({ yaw: 0, pitch: -5, distance: 3 }).pitch).toBeGreaterThan(-0.5);
  });
});

describe('the style and the moto', () => {
  it('starts at style 0 and reads ?style= clamped, and ?riders=moto', () => {
    expect(parseLab(q('riderlab')).style).toBe(0);
    expect(parseLab(q('riderlab&style=0.6')).style).toBeCloseTo(0.6);
    expect(parseLab(q('riderlab&style=9')).style).toBe(1);
    expect(parseLab(q('riderlab&style=x')).style).toBe(0);
    expect(parseLab(q('riderlab&riders=moto')).model).toBe('moto');
  });
  it('offers Life 0, Arcade 0.5 and Toy 1 as presets', () => {
    expect(STYLE_PRESETS.map((p) => [p.label, p.style])).toEqual([
      ['Life', 0],
      ['Arcade', 0.5],
      ['Toy', 1],
    ]);
  });
});

describe('the race view', () => {
  it('puts the camera where the game chase camera sits: its height, distance and look-ahead', () => {
    const v = raceView();
    const p = orbitPosition(v, v.target);
    expect(p[1]).toBeCloseTo(LANDSCAPE_RIG.height, 5);
    expect(p[2]).toBeCloseTo(LANDSCAPE_RIG.back, 5);
    expect(p[0]).toBeCloseTo(0, 5);
    expect(v.target[2]).toBeCloseTo(-LANDSCAPE_RIG.lookAhead, 5);
    expect(v.fov).toBe(LANDSCAPE_RIG.fov);
  });
  it('is the lab camera when ?cam=race is in the address', () => {
    const s = parseLab(q('riderlab&cam=race'));
    expect(s.fov).toBe(LANDSCAPE_RIG.fov);
    expect(s.target[2]).toBeCloseTo(-LANDSCAPE_RIG.lookAhead);
    expect(s.height).toBe('540');
  });
  it('leaves the orbit camera at its default field of view without it', () => {
    expect(parseLab(q('riderlab')).fov).toBe(38);
  });
});
