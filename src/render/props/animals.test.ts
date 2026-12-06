import { describe, expect, it } from 'vitest';
import { ANIMAL_DATA } from './animals.generated';
import { ANIMAL_COLORS, animalProps, cow, dog, horse, llama, pig, sheepDetail } from './animals';
import { boundsOf, centroidOfColor, countColor, describeProps } from './propHarness';
import { PropBuilder } from './propKit';
import { PROP } from './propPalette';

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

  it('stated sizes are the real ones: a cow and a horse 2.4 m long, a sheep 1.2 m, a pig 1.3 m, a llama 1.7 m tall, a pug 0.55 m', () => {
    const size = (id: string): readonly number[] => animalProps.find((p) => p.id === id)!.size;
    expect(size('cow')[2]).toBeCloseTo(2.4, 1);
    expect(size('horse')[2]).toBeCloseTo(2.4, 1);
    expect(size('sheepDetail')[2]).toBeCloseTo(1.2, 1);
    expect(size('pig')[2]).toBeCloseTo(1.3, 1);
    expect(size('llama')[1]).toBeCloseTo(1.7, 1);
    expect(size('dog')[2]).toBeCloseTo(0.55, 2);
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
