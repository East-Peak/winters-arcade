/** Shared query semantics; formatting fields preserve existing cache identities. */
export interface LayerSpec {
  name: string;
  radiusM: number;
  spacingM: number;
  selectors: {
    element: 'node' | 'way' | 'rel' | 'nwr';
    filters: { key: string; op: 'exists' | '=' | '~'; value?: string }[];
  }[];
  output: 'geom' | 'center' | 'geom-nodes-body';
  filterOrder: 'tags-first' | 'around-first';
  union: boolean;
  timeout: number;
}
type Filter = LayerSpec['selectors'][number]['filters'][number];
const exists = (key: string): Filter => ({ key, op: 'exists' });
const eq = (key: string, value: string): Filter => ({ key, op: '=', value });
const match = (key: string, value: string): Filter => ({ key, op: '~', value });
const select = (
  element: LayerSpec['selectors'][number]['element'],
  ...filters: Filter[]
): LayerSpec['selectors'][number] => ({ element, filters });
export const LAYER_SPECS: readonly LayerSpec[] = [
  {
    name: 'water',
    radiusM: 1000,
    spacingM: 500,
    selectors: [
      select('way', eq('natural', 'water')),
      select('rel', eq('natural', 'water')),
      select('way', match('waterway', '^(river|canal)$')),
      select('way', eq('natural', 'coastline')),
    ],
    output: 'geom',
    filterOrder: 'tags-first',
    union: true,
    timeout: 180,
  },
  {
    name: 'sea',
    radiusM: 5000,
    spacingM: 500,
    selectors: [select('way', eq('natural', 'coastline'))],
    output: 'geom',
    filterOrder: 'tags-first',
    union: false,
    timeout: 180,
  },
  {
    name: 'roads',
    radiusM: 30,
    spacingM: 100,
    selectors: [select('way', exists('highway'))],
    output: 'geom',
    filterOrder: 'tags-first',
    union: false,
    timeout: 180,
  },
  {
    name: 'near',
    radiusM: 300,
    spacingM: 500,
    selectors: [
      select(
        'nwr',
        match(
          'man_made',
          'water_tower|tower|silo|windmill|bridge|dam|mast|chimney|storage_tank|water_works|water_well|lighthouse|communications_tower|pumping_station',
        ),
      ),
      select('nwr', eq('power', 'generator')),
      select('nwr', eq('waterway', 'dam')),
      select('nwr', exists('bridge'), exists('highway')),
      select('nwr', exists('tunnel'), exists('highway')),
      select('nwr', match('railway', 'station|halt|level_crossing')),
      select('nwr', exists('historic')),
      select('nwr', match('tourism', 'viewpoint|attraction|picnic_site|camp_site|museum')),
      select('nwr', eq('highway', 'trailhead')),
      select(
        'nwr',
        match(
          'amenity',
          'place_of_worship|school|fire_station|fuel|restaurant|cafe|pub|bar|community_centre|townhall|library|police|hospital',
        ),
      ),
      select('nwr', exists('shop')),
      select(
        'nwr',
        match(
          'building',
          'barn|farm|church|stable|chapel|cathedral|greenhouse|farm_auxiliary|silo',
        ),
      ),
      select('nwr', exists('building'), exists('name')),
      select('nwr', match('natural', 'peak|cliff|rock|saddle|spring')),
      select('nwr', eq('natural', 'water'), eq('water', 'reservoir')),
      select('nwr', match('landuse', 'orchard|vineyard|cemetery|quarry')),
      select('nwr', match('leisure', 'park|golf_course|nature_reserve|stadium|sports_centre')),
      select('nwr', match('boundary', 'protected_area|national_park')),
      select('nwr', match('barrier', 'cattle_grid|toll_booth')),
      select('nwr', match('place', 'town|village|hamlet|suburb|neighbourhood|locality')),
      select('nwr', exists('wikidata')),
    ],
    output: 'geom-nodes-body',
    filterOrder: 'around-first',
    union: true,
    timeout: 180,
  },
  {
    name: 'far',
    radiusM: 2000,
    spacingM: 500,
    selectors: [
      select(
        'nwr',
        match('man_made', 'water_tower|tower|mast|chimney|silo|communications_tower|dam|windmill'),
      ),
      select('nwr', eq('power', 'generator'), eq('generator:source', 'wind')),
      select('nwr', match('natural', 'peak|saddle')),
      select('nwr', match('place', 'town|village|hamlet|suburb')),
      select('nwr', match('tourism', 'attraction|viewpoint')),
      select('nwr', match('leisure', 'golf_course|nature_reserve'), exists('name')),
      select('nwr', match('boundary', 'protected_area|national_park'), exists('name')),
      select('nwr', eq('natural', 'water'), eq('water', 'reservoir')),
      select('nwr', eq('waterway', 'dam')),
      select('nwr', exists('historic'), exists('name')),
      select('nwr', exists('wikidata'), exists('name')),
    ],
    output: 'center',
    filterOrder: 'around-first',
    union: true,
    timeout: 180,
  },
  {
    name: 'rail',
    radiusM: 300,
    spacingM: 500,
    selectors: [select('way', match('railway', '^(rail|light_rail)$'))],
    output: 'geom',
    filterOrder: 'around-first',
    union: false,
    timeout: 180,
  },
];

export function renderQuery(spec: LayerSpec, line: string): string {
  const around = `(around:${spec.radiusM},${line})`;
  const body = spec.selectors
    .map((s) => {
      const tags = s.filters
        .map(
          (f) =>
            `[${JSON.stringify(f.key)}${f.op === 'exists' ? '' : f.op + JSON.stringify(f.value)}]`,
        )
        .join('');
      return `${s.element}${spec.filterOrder === 'tags-first' ? tags + around : around + tags};`;
    })
    .join('');
  const selection = spec.union ? `(${body})` : body;
  const output =
    spec.output === 'geom-nodes-body'
      ? '->.a;(way.a;rel.a;);out geom tags;node.a;out body;'
      : `${spec.union ? ';' : ''}out ${spec.output === 'center' ? 'center tags' : 'tags geom'};`;
  return `[out:json][timeout:${spec.timeout}];${selection}${output}`;
}
export function layerQuery(name: string, line: string): string {
  const spec = LAYER_SPECS.find((s) => s.name === name);
  if (!spec) throw new Error(`Unknown layer: ${name}`);
  return renderQuery(spec, line);
}
