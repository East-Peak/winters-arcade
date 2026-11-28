import { describe, expect, it } from 'vitest';
import type { Race } from '../game/types';
import {
  createBodyController,
  type BodyMode,
  type BodyPaint,
  type BodyPorts,
} from './bodyController';
import { FEEL, heartBpm } from './bodyFeel';

const FRAME = 1000 / 60;

function race(legs: number, over: { pushing?: boolean; held?: boolean } = {}): Race {
  return {
    phase: 'racing',
    time: 0,
    events: [],
    riders: [
      {
        s: 100,
        pushing: over.pushing ?? false,
        effort: { legs, matches: 3, attackTimeLeft: 0, stack: 0 },
        penalty: { holdTimeLeft: over.held ? 5 : 0 },
      },
    ],
  } as unknown as Race;
}

interface Beat {
  /** Presentation time (ms) the sound is booked for: now plus the delay it was given. */
  at: number;
  delay: number;
  loudness: number;
  period: number;
}

function setup(extra: Partial<BodyPorts> = {}) {
  const paints: { at: number; paint: BodyPaint }[] = [];
  const beats: Beat[] = [];
  const log: string[] = [];
  let now = 0;
  const ports: BodyPorts = {
    paint: (paint) => paints.push({ at: now, paint }),
    floor: 0.03,
    compact: false,
    padAt: () => false,
    audio: {
      heartbeat: (delay, loudness, period) => {
        beats.push({ at: now + delay * 1000, delay, loudness, period });
        log.push('beat');
      },
      hush: () => void log.push('hush'),
      event: () => undefined,
    },
    ...extra,
  };
  const body = createBodyController(ports);
  const feed = (legs: number, over: { pushing?: boolean; held?: boolean } = {}) => {
    const r = race(legs, over);
    body.step(r, r, false);
  };
  const frames = (n: number, mode: BodyMode = 'racing') => {
    for (let i = 0; i < n; i++) {
      now += FRAME;
      body.frame(now, mode);
    }
  };
  const seconds = (s: number, mode: BodyMode = 'racing') =>
    frames(Math.round((s * 1000) / FRAME), mode);
  return {
    body,
    feed,
    frames,
    seconds,
    beats,
    log,
    paints,
    clock: () => now,
    jump: (ms: number) => {
      now += ms;
      body.frame(now, 'racing');
    },
  };
}

/** The frame times at which the swell starts rising from nothing: one per beat on the screen. */
function swellOnsets(paints: { at: number; paint: BodyPaint }[]): number[] {
  const onsets: number[] = [];
  let before = 0;
  for (const { at, paint } of paints) {
    if (before === 0 && paint.swell > 0) onsets.push(at);
    before = paint.swell;
  }
  return onsets;
}

describe('the heart thumps while the player burns Legs under the line', () => {
  it('is silent above the line, however hard the player pushes', () => {
    const t = setup();
    t.feed(0.9, { pushing: true });
    t.seconds(5);
    expect(t.beats).toEqual([]);
    expect(Math.max(...t.paints.map((p) => p.paint.swell))).toBe(0);
  });

  it('beats at the rate the Legs call for', () => {
    const t = setup();
    t.feed(0.1, { pushing: true });
    t.seconds(10);
    const expected = (heartBpm(0.1) / 60) * 10;
    expect(t.beats.length).toBeGreaterThanOrEqual(expected - 2);
    expect(t.beats.length).toBeLessThanOrEqual(expected + 2);
    const quick = setup();
    quick.feed(0.01, { pushing: true });
    quick.seconds(10);
    expect(quick.beats.length).toBeGreaterThan(t.beats.length);
  });

  it('boosting alone (not pushing) also drives it', () => {
    const t = setup();
    const r = race(0.1);
    const boosting = {
      ...r,
      riders: [
        { ...r.riders[0]!, effort: { ...r.riders[0]!.effort, attackTimeLeft: 3, stack: 1 } },
      ],
    } as Race;
    t.body.step(boosting, boosting, false);
    t.seconds(3);
    expect(t.beats.length).toBeGreaterThan(2);
  });

  it('books each sound a few milliseconds ahead and the swell starts at the same instant', () => {
    const t = setup();
    t.feed(0.05, { pushing: true });
    t.seconds(8);
    const onsets = swellOnsets(t.paints);
    expect(t.beats.length).toBeGreaterThan(8);
    for (const beat of t.beats) {
      expect(beat.delay).toBeGreaterThanOrEqual(0);
      expect(beat.delay).toBeLessThan(0.1);
      // One frame after the booked time the swell is rising: eye and ear agree to a frame.
      const onset = onsets.find((o) => Math.abs(o - beat.at) <= FRAME * 2.05);
      expect(onset, `no swell near ${beat.at}`).toBeDefined();
    }
  });

  it('is one swell per beat, and never faster than the flash bound allows', () => {
    const t = setup();
    t.feed(0, { pushing: false });
    // Boost down to empty: the quickest heart.
    const r = race(0);
    const burn = {
      ...r,
      riders: [{ ...r.riders[0]!, pushing: true }],
    } as Race;
    t.body.step(burn, burn, false);
    t.seconds(10);
    const onsets = swellOnsets(t.paints);
    expect(onsets.length).toBeLessThanOrEqual(t.beats.length + 1);
    expect(onsets.length).toBeGreaterThanOrEqual(t.beats.length - 1);
    // In any one second, no more than 3 swells begin.
    for (let i = 0; i + 3 < onsets.length; i++) {
      expect(onsets[i + 3]! - onsets[i]!).toBeGreaterThan(1000);
    }
  });
});

describe('the heart settles when the player stops pushing', () => {
  it('slows, softens and falls silent over about three seconds', () => {
    const t = setup();
    t.feed(0.1, { pushing: true });
    t.seconds(3);
    t.beats.length = 0;
    const stoppedAt = t.clock();
    t.feed(0.1, { pushing: false });
    t.seconds(5);
    const last = t.beats[t.beats.length - 1]!;
    expect(last.at - stoppedAt).toBeLessThan(3200);
    const loudness = t.beats.map((b) => b.loudness);
    expect(loudness[0]!).toBeGreaterThan(loudness[loudness.length - 1]!);
    const periods = t.beats.map((b) => b.period);
    expect(periods[periods.length - 1]!).toBeGreaterThan(periods[0]!);
    // And then nothing: no persistent thumping.
    t.beats.length = 0;
    t.seconds(10);
    expect(t.beats).toEqual([]);
    expect(t.paints[t.paints.length - 1]!.paint.swell).toBe(0);
  });

  it('a rider sitting at empty, not pushing, hears and sees no heart but keeps the narrow tunnel', () => {
    const t = setup();
    t.feed(0, { pushing: false });
    t.seconds(8);
    expect(t.beats).toEqual([]);
    const shown = t.paints[t.paints.length - 1]!.paint;
    expect(shown.swell).toBe(0);
    expect(shown.tunnel).toBeGreaterThan(0.7);
  });

  it('starts again at once on a fresh push', () => {
    const t = setup();
    t.feed(0.1, { pushing: false });
    t.seconds(5);
    t.feed(0.1, { pushing: true });
    t.seconds(2);
    expect(t.beats.length).toBeGreaterThan(2);
  });
});

describe('a stall drops the beats it missed and never replays them', () => {
  it('after a three-second hiccup there is at most one new beat, and sound and picture still agree', () => {
    const t = setup();
    t.feed(0.05, { pushing: true });
    t.seconds(2);
    const before = t.beats.length;
    t.jump(3000);
    const during = t.beats.length - before;
    expect(during).toBeLessThanOrEqual(1);
    t.seconds(0.5);
    // No catch-up burst: half a second back on the grid holds about a beat or two, not the eight missed.
    expect(t.beats.length - before).toBeLessThanOrEqual(4);
    // Whatever is booked next lines up with a swell onset, as before the stall.
    const afterStall = t.beats.slice(before);
    t.seconds(3);
    const onsets = swellOnsets(t.paints.filter((p) => p.at > t.clock() - 6000));
    const fresh = t.beats.slice(before + afterStall.length);
    expect(fresh.length).toBeGreaterThan(2);
    for (const beat of fresh) {
      expect(onsets.some((o) => Math.abs(o - beat.at) <= FRAME * 2.05)).toBe(true);
    }
  });

  it('the picture of a missed beat is not replayed either: the first frame back has no swell', () => {
    const t = setup();
    t.feed(0.05, { pushing: true });
    t.seconds(1.1);
    t.jump(5000);
    const back = t.paints[t.paints.length - 1]!;
    expect(back.paint.swell).toBe(0);
  });
});

describe('the heart is silenced and cancelled whenever it should be', () => {
  const going = () => {
    const t = setup();
    t.feed(0.05, { pushing: true });
    t.seconds(2);
    t.log.length = 0;
    return t;
  };

  it('on pause, and it does not come back as a burst on resume', () => {
    const t = going();
    t.body.pause();
    expect(t.log).toEqual(['hush']);
    t.body.resume();
    t.beats.length = 0;
    t.jump(1_000_000);
    expect(t.beats.length).toBeLessThanOrEqual(1);
  });

  it('while the ref has the rider', () => {
    const t = going();
    t.feed(0.05, { pushing: true, held: true });
    t.seconds(0.1);
    expect(t.log).toContain('hush');
    t.beats.length = 0;
    t.seconds(4);
    expect(t.beats).toEqual([]);
    expect(t.paints[t.paints.length - 1]!.paint.swell).toBe(0);
  });

  it('at the finish, even though race time has stopped', () => {
    const t = going();
    t.frames(1, 'over');
    expect(t.log).toContain('hush');
    t.beats.length = 0;
    t.seconds(3, 'over');
    expect(t.beats).toEqual([]);
  });

  it('on the title and on a new race', () => {
    const t = going();
    t.frames(1, 'off');
    expect(t.log).toContain('hush');
    const u = going();
    u.body.reset();
    expect(u.log).toContain('hush');
    u.beats.length = 0;
    u.seconds(2);
    expect(u.beats).toEqual([]);
  });
});

describe('without sound', () => {
  it('the picture beats on with no audio port at all (muted or unavailable)', () => {
    const t = setup({ audio: undefined });
    t.feed(0.05, { pushing: true });
    t.seconds(5);
    expect(swellOnsets(t.paints).length).toBeGreaterThan(5);
  });

  it('the swell is bounded by the flash bound', () => {
    const t = setup();
    t.feed(0.05, { pushing: true });
    t.seconds(5);
    expect(Math.max(...t.paints.map((p) => p.paint.swell))).toBeLessThanOrEqual(1);
    expect(FEEL.swellMax).toBeLessThanOrEqual(0.2);
  });
});
