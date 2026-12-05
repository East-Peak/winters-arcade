import { describe, expect, it } from 'vitest';
import {
  farButTall,
  farLimit,
  flickers,
  inside,
  onScreen,
  pixelHeight,
  summary,
  vanished,
  violations,
  type Frame,
  type Obj,
} from '../../scripts/lib/popout.mjs';

const SCREEN = { width: 960, height: 540 };
const obj = (id: string, model: Obj['model'], box: Obj['box'], kind = 'people'): Obj => ({
  id,
  kind,
  model,
  box,
});
const frame = (s: number, ...objects: Obj[]): Frame => ({ s, objects });
const mid = [400, 200, 420, 260] as const; // 60 px tall, in the middle of the screen

describe('where a box is on the screen', () => {
  it('knows its height, whether any of it shows, and whether all of it does', () => {
    expect(pixelHeight(mid)).toBe(60);
    expect(pixelHeight(null)).toBe(0);
    expect(onScreen(mid, SCREEN)).toBe(true);
    expect(onScreen([-50, 10, -5, 80], SCREEN)).toBe(false);
    expect(onScreen([-10, 10, 20, 80], SCREEN)).toBe(true);
    expect(onScreen(null, SCREEN)).toBe(false);
    expect(inside(mid, SCREEN)).toBe(true);
    expect(inside([-10, 10, 20, 80], SCREEN)).toBe(false);
    expect(inside([940, 10, 970, 80], SCREEN)).toBe(false);
  });
});

describe('an object that vanishes while it is in view', () => {
  it('is caught: drawn and on screen one step, hidden the next with its box still wholly inside', () => {
    const prev = frame(100, obj('a', 'near', mid));
    const cur = frame(105, obj('a', 'hidden', mid));
    const v = vanished(prev, cur, SCREEN);
    expect(v).toHaveLength(1);
    expect(v[0]).toMatchObject({ rule: 'vanished', s: 105, id: 'a' });
  });

  it('is not caught when it has left the screen, was not drawn before, or is still drawn', () => {
    const edge = [-30, 100, -5, 160] as const;
    expect(
      vanished(frame(1, obj('a', 'near', mid)), frame(2, obj('a', 'hidden', edge)), SCREEN),
    ).toEqual([]);
    expect(
      vanished(frame(1, obj('a', 'hidden', mid)), frame(2, obj('a', 'hidden', mid)), SCREEN),
    ).toEqual([]);
    expect(
      vanished(frame(1, obj('a', 'near', mid)), frame(2, obj('a', 'far', mid)), SCREEN),
    ).toEqual([]);
    // Dropping off an edge of the screen while hidden is the camera moving, not a pop.
    expect(
      vanished(
        frame(1, obj('a', 'far', [900, 100, 960, 160])),
        frame(2, obj('a', 'hidden', [930, 100, 990, 160])),
        SCREEN,
      ),
    ).toEqual([]);
  });
});

describe('a far model that is too big on the screen', () => {
  it('is caught when a person or vehicle drawn as the far model is taller than its limit, and not below it', () => {
    expect(farLimit('people')).toBe(24);
    const tall = [400, 100, 420, 100 + 25] as const;
    const small = [400, 100, 420, 100 + 20] as const;
    const f = frame(
      300,
      obj('p', 'far', tall),
      obj('q', 'far', small),
      obj('r', 'near', tall),
      obj('d', 'distant', tall),
    );
    const v = farButTall(f, SCREEN);
    expect(v.map((x) => x.id).sort()).toEqual(['d', 'p']);
    expect(v[0]).toMatchObject({ rule: 'far-but-tall', s: 300 });
  });

  it('has its own limit for each kind, and ignores what is off the screen', () => {
    const tall = [400, 100, 440, 200] as const; // 100 px
    expect(farLimit('buildings')).toBeGreaterThan(farLimit('people'));
    const f = frame(
      1,
      obj('h', 'far', tall, 'buildings'),
      obj('m', 'far', tall, 'farm machines'),
      obj('o', 'far', [-200, 100, -150, 200]),
    );
    expect(farButTall(f, SCREEN).map((x) => x.id)).toEqual(['h', 'm']);
  });
});

describe('an object that flickers between near and far', () => {
  const seq = (models: Obj['model'][], kind = 'people'): Frame[] =>
    models.map((m, i) => frame(i * 5, obj('a', m, mid, kind)));

  it('is caught when it changes model twice within a few steps', () => {
    const v = flickers(seq(['near', 'near', 'far', 'near', 'near']));
    expect(v).toHaveLength(1);
    expect(v[0]).toMatchObject({ rule: 'flicker', id: 'a' });
  });

  it('is not caught for one change (near to far as the camera leaves), or two changes far apart', () => {
    expect(flickers(seq(['near', 'near', 'near', 'far', 'far', 'far']))).toEqual([]);
    expect(
      flickers(seq(['near', 'far', 'far', 'far', 'far', 'far', 'far', 'far', 'near'])),
    ).toEqual([]);
  });

  it('ignores kinds that are meant to change (trees) and steps where it is hidden', () => {
    expect(flickers(seq(['near', 'far', 'near', 'far'], 'trees'))).toEqual([]);
    expect(flickers(seq(['near', 'hidden', 'near', 'hidden', 'near']))).toEqual([]);
  });
});

describe('the whole ride', () => {
  it('gathers every rule over a list of frames, in order, by s and id', () => {
    const frames = [
      frame(0, obj('a', 'near', mid)),
      frame(5, obj('a', 'hidden', mid)),
      frame(10, obj('b', 'far', [400, 100, 420, 140])),
    ];
    const v = violations(frames, SCREEN);
    expect(v.map((x) => `${x.rule}@${x.s}:${x.id}`)).toEqual(['vanished@5:a', 'far-but-tall@10:b']);
  });
});

describe('what a ride followed', () => {
  it('counts the objects of each kind and the sightings near, far and hidden, and the tallest far one on screen', () => {
    const frames = [
      frame(0, obj('a', 'near', mid), obj('b', 'far', [400, 100, 420, 130])),
      frame(
        5,
        obj('a', 'far', [400, 100, 420, 120]),
        obj('b', 'hidden', mid),
        obj('c', 'far', [-300, 0, -200, 400], 'trees'),
      ),
    ];
    const kinds = summary(frames, SCREEN);
    expect(kinds.get('people')).toEqual({ objects: 2, near: 1, far: 2, hidden: 1, tallestFar: 30 });
    // A far tree wholly off the screen is not a sighting that counts toward the tallest.
    expect(kinds.get('trees')).toMatchObject({ objects: 1, far: 1, tallestFar: 0 });
  });
});

describe('riders are followed too', () => {
  const tall = [400, 100, 440, 260] as const; // 160 px tall
  it('lets a far rider be as tall as a near one in a tight bunch (the cap sends it far), and no taller', () => {
    expect(farLimit('riders')).toBe(150);
    expect(farButTall(frame(0, obj('rider 7', 'far', mid, 'riders')), SCREEN)).toEqual([]);
    expect(farButTall(frame(0, obj('rider 7', 'far', tall, 'riders')), SCREEN)).toHaveLength(1);
    expect(farButTall(frame(0, obj('rider 7', 'near', tall, 'riders')), SCREEN)).toEqual([]);
  });

  it('fails a rider that flips between near and far and back within a few steps', () => {
    const ride = ['near', 'far', 'near', 'near'].map((model, i) =>
      frame(i * 5, obj('rider 3', model as Obj['model'], mid, 'riders')),
    );
    expect(flickers(ride).map((v) => v.rule)).toEqual(['flicker']);
  });

  it('passes a rider that goes far once and stays far', () => {
    const ride = ['near', 'near', 'far', 'far', 'far'].map((model, i) =>
      frame(i * 5, obj('rider 3', model as Obj['model'], mid, 'riders')),
    );
    expect(flickers(ride)).toEqual([]);
  });
});
