import type { CourseCharacter, FrontageClass } from './character';
// Kept independent of sheetHtml so it can also be used by the batch report.
const escape = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const value = (n: number | null): string => (n === null ? 'unknown' : n.toFixed(1));
export function characterHtml(c: CourseCharacter): string {
  return `<h2>Roadside character</h2><p>${escape(c.summary)}</p>
${c.warnings.map((w) => `<p>Source warning: ${escape(w)}</p>`).join('')}
<p>${escape(c.method)}</p><p>${escape(c.source)}</p>
<p>Median centerline-to-building setback: ${value(c.medianSetbackM)} m. Tagged levels: ${c.taggedLevels.count} buildings, median ${value(c.taggedLevels.median)}. Tagged heights: ${c.taggedHeightM.count} buildings, median ${value(c.taggedHeightM.median)} m.</p>
<table><tr><th>Class</th><th>Both sides, by distance</th></tr>${Object.entries(c.shares)
    .map(([k, v]) => `<tr><td>${escape(k)}</td><td>${(100 * v).toFixed(1)}%</td></tr>`)
    .join('')}</table>
<details><summary>Sequence around the lap (route meters)</summary><table><tr><th>Side</th><th>Start m</th><th>End m</th><th>Frontage</th></tr>${c.runs.map((r) => `<tr><td>${r.side}</td><td>${r.fromM.toFixed(1)}</td><td>${r.toM.toFixed(1)}</td><td>${escape(r.class)}${r.footprintsUnmapped ? ', footprints unmapped' : ''}</td></tr>`).join('')}</table></details>`;
}
const compatible: Record<string, FrontageClass[]> = {
  'city-streets': ['main-street/retail'],
  'business-park': ['commercial/office-park', 'industrial/warehouse'],
  'airport-flat-open': ['open/grassland', 'farmland/orchard/vineyard'],
  'valley-farmland': ['farmland/orchard/vineyard'],
  'dry-foothill-oak': ['open/grassland', 'woodland'],
  'wooded-foothill-pine': ['woodland'],
  redwood: ['woodland'],
  coast: ['open/grassland', 'woodland'],
};
interface AssignedLook {
  biome: string;
  lengthM: number;
  stretches: { fromM: number; toM: number; biome: string }[];
}
/** Same explicit urban variants as defaultLook; these override every stretch today. */
function effectiveBiome(id: string, biome: string): string {
  return [
    'golden-state-criterium',
    'golden-state-circuit-race',
    'dash-for-cash',
    'shea-center-criterium',
  ].includes(id)
    ? 'business-park'
    : id === 'uc-davis-flatlands-circuit'
      ? 'airport-flat-open'
      : biome;
}
export function characterComparison(id: string, look: string | AssignedLook, c: CourseCharacter) {
  const handmade =
    id === 'berkeley-hills'
      ? 'handcrafted Berkeley'
      : id === 'pescadero'
        ? 'handcrafted Pescadero'
        : undefined;
  const stretches =
    typeof look === 'string'
      ? [{ fromM: 0, toM: c.lengthM, biome: effectiveBiome(id, look) }]
      : look.stretches.map((s) => ({
          fromM: (s.fromM * c.lengthM) / look.lengthM,
          toM: (s.toM * c.lengthM) / look.lengthM,
          biome: effectiveBiome(id, s.biome),
        }));
  const assigned = handmade ?? [...new Set(stretches.map((s) => s.biome))].join(' / ');
  let disagreementShare = 0;
  for (const s of c.segments)
    for (const a of stretches) {
      const overlap = Math.max(0, Math.min(s.toM, a.toM) - Math.max(s.fromM, a.fromM));
      for (const side of ['left', 'right'] as const)
        if (s[side].class !== 'unknown' && !(compatible[a.biome] ?? []).includes(s[side].class))
          disagreementShare += overlap / (2 * c.lengthM);
    }
  const flag = handmade
    ? 'handcrafted: inspect manually'
    : c.shares.unknown >= 0.5
      ? 'insufficient evidence'
      : disagreementShare >= 0.25 * (1 - c.shares.unknown)
        ? 'DISAGREES'
        : 'compatible';
  return { id, assigned, measured: c.summary, flag, disagreementShare };
}
