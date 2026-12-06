import { Box3, type BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { ANIMAL_DATA } from './animals.generated';
import {
  ANIMAL_COLORS,
  animalProps,
  cow,
  dog,
  headTurned,
  horse,
  llama,
  pig,
  sheepDetail,
} from './animals';
import { boundsOf, centroidOfColor, countColor, describeProps } from './propHarness';
import { PropBuilder } from './propKit';
import { PROP } from './propPalette';
import { CATTLE } from './ranchKit';
import { flatGeometry, plantSmooth, SMOOTH_PROPS } from './smoothProps';

describeProps('animals', animalProps);

const drawn = (draw: (b: PropBuilder) => void): PropBuilder => {
  const b = new PropBuilder();
  draw(b);
  return b;
};

describe('the animals', () => {
  it('are the six of the pack, in the game under their own names (no zebra)', () => {
    expect(animalProps.map((p) => p.id).sort()).toEqual([
      'cow',
      'dog',
      'horse',
      'llama',
      'pig',
      'sheepDetail',
    ]);
  });

  it('stated sizes are the real ones: a cow and a horse 2.4 m long, a sheep 1.2 m, a pig 1.3 m, a llama 1.7 m tall, a pug 0.3 m tall', () => {
    const size = (id: string): readonly number[] => animalProps.find((p) => p.id === id)!.size;
    expect(size('cow')[2]).toBeCloseTo(2.4, 1);
    expect(size('horse')[2]).toBeCloseTo(2.4, 1);
    expect(size('sheepDetail')[2]).toBeCloseTo(1.2, 1);
    expect(size('pig')[2]).toBeCloseTo(1.3, 1);
    expect(size('llama')[1]).toBeCloseTo(1.7, 1);
    expect(size('dog')[1]).toBeCloseTo(0.3, 2);
    // A pug is longer than it is tall.
    expect(size('dog')[2]).toBeGreaterThan(size('dog')[1]!);
  });

  it('have a palette color for every color of their data, and no two are the same', () => {
    for (const [name, data] of Object.entries(ANIMAL_DATA)) {
      const colors = ANIMAL_COLORS[name]!;
      expect(colors, name).toHaveLength(data.colors.length);
      expect(new Set(colors).size, name).toBe(colors.length);
    }
  });

  it('draw every triangle of their data (a flat sliver is dropped, nothing else)', () => {
    for (const [draw, name] of [
      [cow, 'cow'],
      [horse, 'horse'],
      [sheepDetail, 'sheep'],
      [pig, 'pig'],
      [llama, 'llama'],
      [dog, 'pug'],
    ] as const) {
      const want = ANIMAL_DATA[name]!.tris.length / 3;
      const got = drawn(draw).triangleCount;
      expect(got, name).toBeLessThanOrEqual(want);
      expect(got, name).toBeGreaterThan(want * 0.97);
    }
  });

  it('face +z: the end with the head and neck stands higher on average than the rump and legs', () => {
    for (const draw of [cow, horse, sheepDetail, pig, llama, dog]) {
      const b = drawn(draw);
      const p = b.build().getAttribute('position');
      const { min, max } = boundsOf(b);
      const reach = (max.z - min.z) * 0.2;
      const mean = (inside: (z: number) => boolean): number => {
        let [sum, n] = [0, 0];
        for (let i = 0; i < p.count; i++)
          if (inside(p.getZ(i))) {
            sum += p.getY(i);
            n++;
          }
        return sum / n;
      };
      expect(mean((z) => z > max.z - reach)).toBeGreaterThan(mean((z) => z < min.z + reach));
    }
  });

  it('wear the colors of their kind', () => {
    expect(countColor(drawn(cow), PROP.cowBlack)).toBeGreaterThan(30);
    expect(countColor(drawn(cow), PROP.cowWhite)).toBeGreaterThan(30);
    expect(countColor(drawn(horse), PROP.horseBay)).toBeGreaterThan(30);
    expect(countColor(drawn(sheepDetail), PROP.wool)).toBeGreaterThan(30);
    expect(countColor(drawn(pig), PROP.pigPink)).toBeGreaterThan(30);
    expect(countColor(drawn(llama), PROP.llamaBrown)).toBeGreaterThan(30);
    expect(countColor(drawn(dog), PROP.pugFawn)).toBeGreaterThan(30);
  });

  it('keep the dark of a sheep’s face where its head is, at the front', () => {
    expect(centroidOfColor(drawn(sheepDetail), PROP.sheepFace)[2]).toBeGreaterThan(0);
  });
});

describe('the cow and horse at the road', () => {
  const geometryOf = (name: 'cow' | 'horse'): BufferGeometry =>
    flatGeometry(name === 'cow' ? cow : horse);

  it('turn their heads, as the range cattle do: only the head and neck move, toward +x', () => {
    for (const name of ['cow', 'horse'] as const) {
      const base = geometryOf(name);
      const g = headTurned(base, name);
      const motion = g.getAttribute('motion');
      const p = g.getAttribute('position');
      expect(motion.count, name).toBe(p.count);
      let moving = 0;
      for (let i = 0; i < p.count; i++) {
        const [dx, dy, dz] = [motion.getX(i), motion.getY(i), motion.getZ(i)];
        const reach = Math.hypot(dx, dy, dz);
        if (reach > 0) {
          moving++;
          // Only the head end moves, and never a leg or the back.
          expect(p.getZ(i), name).toBeGreaterThan(0.4);
          expect(p.getY(i), name).toBeGreaterThan(0.7);
          expect(reach, name).toBeLessThan(0.8);
        }
      }
      expect(moving, name).toBeGreaterThan(20);
      // The nose goes to the +x side.
      let nose = 0;
      for (let i = 0; i < p.count; i++) if (p.getZ(i) > p.getZ(nose)) nose = i;
      expect(motion.getX(nose), name).toBeGreaterThan(0.2);
    }
  });

  it('stand in the scene as smooth figures with that motion near, a far copy of the same animal without it', () => {
    for (const name of ['cow', 'horse'] as const) {
      expect(SMOOTH_PROPS[name], name).toBe(1);
      const b = new PropBuilder();
      plantSmooth(b, { prop: name, x: 0, y: 0, z: 0, yaw: 0, s: 0, lateral: 12 }, []);
      expect(b.figures, name).toHaveLength(1);
      const figure = b.figures[0]!;
      expect(figure.geometry.hasAttribute('motion'), name).toBe(true);
      expect(figure.far?.hasAttribute('motion'), name).toBe(false);
      expect(figure.far!.getIndex()!.count).toBeLessThan(figure.geometry.getIndex()!.count / 5);
    }
  });
});

describe('the pack animals as the scene’s cattle, sheep and horses', () => {
  const stand = (prop: string, variant?: number): PropBuilder => {
    const b = new PropBuilder();
    plantSmooth(
      b,
      {
        prop,
        x: 0,
        y: 0,
        z: 0,
        yaw: 0,
        s: 0,
        lateral: 12,
        ...(variant === undefined ? {} : { variant }),
      },
      [],
    );
    return b;
  };
  const tris = (g: BufferGeometry | undefined): number => (g?.getIndex()?.count ?? 0) / 3;
  const box = (g: BufferGeometry): Box3 =>
    new Box3().setFromBufferAttribute(g.getAttribute('position') as never);

  it('draw every cattle placement as the pack cow, near, and a 60 to 120 triangle copy of it, far', () => {
    for (const id of CATTLE) {
      const b = stand(id);
      expect(b.figures, id).toHaveLength(1);
      const f = b.figures[0]!;
      expect(tris(f.geometry), id).toBeGreaterThan(700);
      expect(tris(f.far), id).toBeGreaterThanOrEqual(60);
      expect(tris(f.far), id).toBeLessThanOrEqual(120);
      // 2.6 m nose to tail at the riders' scale, as the cattle it replaces; the far copy is the same animal's size.
      const [near, far] = [box(f.geometry), box(f.far!)];
      expect((near.max.z - near.min.z) * f.scale).toBeCloseTo(2.6, 1);
      expect(Math.abs(far.max.z - far.min.z - (near.max.z - near.min.z))).toBeLessThan(0.3);
      expect(Math.abs(far.min.y)).toBeLessThan(0.01);
      expect(f.geometry.hasAttribute('motion'), id).toBe(true);
      expect(f.far!.hasAttribute('motion'), id).toBe(false);
    }
  });

  it('give the three coats three looks, and a grazing cow its head down', () => {
    const sum = (id: string): string =>
      Array.from(stand(id).figures[0]!.geometry.getAttribute('color').array).slice(0, 4000).join();
    expect(new Set(CATTLE.map(sum)).size).toBe(3);
    // The head and neck are the vertices that carry the turn: how high they stand on average.
    const headTop = (g: BufferGeometry): number => {
      const [p, m] = [g.getAttribute('position'), g.getAttribute('motion')];
      let [sum, n] = [0, 0];
      for (let i = 0; i < p.count; i++)
        if (Math.hypot(m.getX(i), m.getY(i), m.getZ(i)) > 0) {
          sum += p.getY(i);
          n++;
        }
      return sum / n;
    };
    const up = headTop(stand('cattle:red', 0).figures[0]!.geometry);
    const down = headTop(stand('cattle:red', 1).figures[0]!.geometry);
    expect(down).toBeLessThan(up - 0.15);
  });

  it('draw every sheep as the pack sheep with a far copy, and the horse with one too', () => {
    const sheep = stand('sheep').figures[0]!;
    expect(tris(sheep.geometry)).toBeGreaterThan(550);
    expect(tris(sheep.far)).toBeGreaterThanOrEqual(60);
    expect(tris(sheep.far)).toBeLessThanOrEqual(120);
    const horse = stand('horse').figures[0]!;
    expect(tris(horse.far)).toBeLessThanOrEqual(120);
    expect(tris(horse.far)).toBeGreaterThanOrEqual(60);
  });
});
