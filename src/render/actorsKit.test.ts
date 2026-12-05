import { Mesh } from 'three';
import { describe, expect, it } from 'vitest';
import { createRider } from './actors';
import { pairKits, TEAM_JERSEYS } from './kits';
import { DEFAULT_STYLE } from './look';
import { KITS } from './palette';

/** The colors of the rider's body mesh (jersey, shorts and skin, vertex by vertex). */
const bodyColors = (kit: Parameters<typeof createRider>[0]): number[] => {
  const actor = createRider(kit, false, 'round', DEFAULT_STYLE);
  let body: Mesh | undefined;
  actor.root.traverse((o) => {
    if (o instanceof Mesh && o.name === 'body') body = o;
  });
  return [...(body!.geometry.getAttribute('color').array as Float32Array)];
};

describe('a rider is dressed in the kit it is given', () => {
  it('wears the palette kit of its place when given a place', () => {
    expect(bodyColors(KITS[1]!)).toEqual(bodyColors(1));
    expect(bodyColors(KITS[4]!)).toEqual(bodyColors(4));
  });

  it('wears a kit that is not one of the six', () => {
    const [first, second] = pairKits(TEAM_JERSEYS.cobalt!);
    expect(bodyColors(first)).not.toEqual(bodyColors(0));
    expect(bodyColors(first)).not.toEqual(bodyColors(1));
    // The body shows the jersey and the shorts: the pair share one and differ in the other.
    expect(bodyColors(first)).not.toEqual(bodyColors(second));
  });
});
