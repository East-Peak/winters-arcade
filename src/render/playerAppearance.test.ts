import { describe, expect, it } from 'vitest';
import { fieldPlan } from '../game/field';
import { appearanceForField, appearanceHelmet } from './riderAppearance';
import { KITS } from './palette';
import {
  DEFAULT_RACER,
  RACER_ROWS,
  RACER_KEY,
  cycleRacer,
  randomizeRacer,
  decodeRacer,
  loadRacer,
  saveRacer,
  dressRacer,
} from './playerAppearance';

describe('player appearance stays in rendering', () => {
  it('defaults to the current canonical player, including the existing kit', () => {
    const ids = fieldPlan(20).map((r) => r.id);
    const look = appearanceForField(ids).get(ids[0]!)!;
    const dressed = dressRacer(DEFAULT_RACER, 'winters');
    expect(dressed.kit.jersey).toBe(KITS[0]!.jersey);
    expect(dressed.kit.shorts).toBe(KITS[0]!.shorts);
    expect(appearanceHelmet(dressed.appearance, dressed.kit.helmet)).toBe(
      appearanceHelmet(look, KITS[0]!.helmet),
    );
    expect({ ...dressed.appearance, helmet: look.helmet }).toEqual(look);
  });
  it('offers only supported options and cycles every row in both directions without mutation', () => {
    for (const row of RACER_ROWS) {
      let next = DEFAULT_RACER;
      for (let i = 0; i < row.options.length; i++) next = cycleRacer(next, row.key, 1);
      expect(next).toEqual(DEFAULT_RACER);
      expect(cycleRacer(cycleRacer(next, row.key, -1), row.key, 1)).toEqual(DEFAULT_RACER);
      expect(row.options.some((o) => o.value === next[row.key])).toBe(true);
    }
    expect(RACER_ROWS.map((r) => r.key)).toEqual([
      'skin',
      'hair',
      'hairShape',
      'facialHair',
      'helmet',
      'glasses',
      'frame',
      'lens',
      'sock',
      'shoe',
      'jersey',
      'shorts',
    ]);
  });
  it('randomizes deterministically without race entropy and validates every generated choice', () => {
    expect(randomizeRacer(42)).toEqual(randomizeRacer(42));
    expect(randomizeRacer(42)).not.toEqual(randomizeRacer(43));
    for (let seed = 0; seed < 100; seed++) {
      const racer = randomizeRacer(seed);
      expect(decodeRacer(JSON.stringify({ version: 1, racer }))).toEqual(racer);
    }
  });
  it.each([
    null,
    '',
    '{',
    'null',
    '[]',
    '{}',
    '{"version":0}',
    '{"version":2}',
    JSON.stringify({ version: 1, racer: { ...DEFAULT_RACER, skin: 123 } }),
    JSON.stringify({ version: 1, racer: { ...DEFAULT_RACER, lens: '1' } }),
    JSON.stringify({ version: 1, racer: { ...DEFAULT_RACER, extra: true } }),
  ])('falls back for invalid or obsolete data: %s', (raw) => {
    expect(decodeRacer(raw)).toEqual(DEFAULT_RACER);
  });
  it('persists the versioned shape and tolerates denied reads and writes', () => {
    const data = new Map<string, string>();
    const store = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => {
        data.set(k, v);
      },
    };
    const racer = randomizeRacer(9);
    expect(saveRacer(racer, store)).toBe(true);
    expect(data.has(RACER_KEY)).toBe(true);
    expect(loadRacer(store)).toEqual(racer);
    const denied = {
      getItem: () => {
        throw Error();
      },
      setItem: () => {
        throw Error();
      },
    };
    expect(loadRacer(denied)).toEqual(DEFAULT_RACER);
    expect(saveRacer(racer, denied)).toBe(false);
  });
  it('overrides only jersey and shorts on Winters Road Race, including return trips', () => {
    const racer = randomizeRacer(321);
    for (const course of ['berkeley', 'cantelow', 'pescadero', 'winters-criterium']) {
      expect(dressRacer(racer, course).kit).toEqual({
        jersey: racer.jersey,
        shorts: racer.shorts,
        helmet: racer.helmet,
      });
      expect(dressRacer(racer, course).appearance).toEqual(dressRacer(racer, 'winters').appearance);
    }
    expect(dressRacer(racer, 'winters').kit).toEqual({ ...KITS[0], helmet: racer.helmet });
  });
});

it('inspection uses a default visit-only racer without saving over the player choice', async () => {
  const { inspectRacer, currentRacer } = await import('./playerAppearance');
  inspectRacer();
  expect(currentRacer()).toEqual(DEFAULT_RACER);
});
