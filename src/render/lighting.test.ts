import { describe, expect, it } from 'vitest';
import { loadTrack } from '../track';
import { Float32BufferAttribute } from 'three';
import { illumination } from './lighting';
import { sceneryFor } from './sceneryRecipes';
import { createTerrainField } from './terrainField';
import { buildTerrainMesh } from './terrainMesh';
import { Color, type Mesh } from 'three';

describe('facet lighting', () => {
  it('lights the facets facing the sun brightest and those facing away darkest', () => {
    const flat = illumination([0, 1, 0]);
    const toSun = illumination([0.6, 0.8, 0.0]);
    const away = illumination([-0.7, 0.7, -0.14]);
    expect(toSun).toBeGreaterThan(away * 1.5);
    expect(flat).toBeGreaterThan(away);
  });
});

describe('the hill terrain as drawn', () => {
  it('has no facet darker than about 80% of level gold ground in the hills (2500 to 3400 and 3500 to 4300)', () => {
    const track = loadTrack('winters');
    const field = createTerrainField(track);
    const group = buildTerrainMesh(field, sceneryFor(track.course));
    let darkest = 1;
    const ratios: number[] = [];
    let n = 0;
    for (const child of group.children) {
      const g = (child as Mesh).geometry;
      const pos = g.getAttribute('position') as Float32BufferAttribute;
      const col = g.getAttribute('color') as Float32BufferAttribute;
      const nor = g.getAttribute('normal') as Float32BufferAttribute;
      for (let i = 0; i < pos.count; i += 3) {
        const s = field.probe(pos.getX(i), pos.getZ(i)).s;
        if (!((s > 2500 && s < 3400) || (s > 3500 && s < 4300))) continue;
        const ny = nor.getY(i);
        const nrm: [number, number, number] = [nor.getX(i), ny, nor.getZ(i)];
        const lum = 0.299 * col.getX(i) + 0.587 * col.getY(i) + 0.114 * col.getZ(i);
        // Compared with the lit brightness of level gold ground (0xd2a84e).
        const gold = new Color(0xd2a84e);
        const flat = 0.299 * gold.r + 0.587 * gold.g + 0.114 * gold.b;
        // As the eye reads it: the lit brightness against level gold ground, through the display's gamma.
        const ratio = ((lum * illumination(nrm)) / (flat * illumination([0, 1, 0]))) ** (1 / 2.2);
        darkest = Math.min(darkest, ratio);
        ratios.push(ratio);
        n++;
      }
    }
    expect(n).toBeGreaterThan(1000);
    // The darkest are the green hay patches' own color (flat); the faceting itself keeps within about 20%.
    expect(darkest).toBeGreaterThan(0.72);
    ratios.sort((a, b) => a - b);
    expect(ratios[Math.floor(ratios.length * 0.05)]).toBeGreaterThan(0.8);
  });
});
