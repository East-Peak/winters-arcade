import { catsHillFacts } from './catsHillFacts';
import { lintLapSheet } from './evidence';
import mapped from '../../../courses-src/cats-hill-classic/out/frontage.json';
import { type DressingSource, type Observation } from './compile';

// Real-route positions frozen by inverse mapping the a538894 placement baseline ONCE.
// Evidence: workspace docs/specs/cats-hill-lap-reference-2026-12-10.md.
// Regeneration must preserve this source and owner layer; route edits require explicit remapping.
const route = {
  id: 'cats-hill-classic/route-v1',
  sha256: 'e5096dfb7b2590a695932df4ba98651bdc06e34d82312cd0696d3a615fe0a472',
  frameSha256: 'a3135d0a36856b9476e3a49d779d872dec20b64d03caee2047ed37c72591cbf5',
  direction: 'forward' as const,
  startAnchor: 'tait-start-line',
  lengthM: 1469,
};
// prettier-ignore
const rows = [
  ["lower-straight",0,215.78869979577942,"high","dressingBareTree",43.95695736580692,"concrete","dressingPicket",43.95695736580692,0,87.91391473161384],
  ["first-link",215.78869979577942,310.97774412692235,"high","dressingTree",44.08560036676349,"concrete","dressingPicket",44.08560036676349,0,88.17484613995359],
  ["hill-approach",310.97774412692235,533.4259457356802,"high","dressingBareTree",44.08924577319016,"concrete","dressingPicket",44.08924577319016,0,88.17849154638031],
  ["hill-wall",533.4259457356802,660.0639816276304,"medium","dressingBareTree",65.81189266825754,"asphalt","dressingPicket",43.87459511217173,1,87.74919022434347],
  ["crest",660.0639816276304,734.8502232961048,"low","dressingTree",43.87459511217173,"asphalt","dressingPicket",43.87459511217173,0,87.74919022434335],
  ["wooded-link",734.8502232961048,788.6963172974065,"low","dressingTree",21.937297556085923,"asphalt","dressingWoodFence",43.87459511217173,0,87.74919022434347],
  ["upper-avenue",788.6963172974065,995.8670372266511,"medium","dressingBareTree",43.90845122449798,"asphalt","dressingPicket",43.90845122449798,-1,87.97924768467499],
  ["upper-descent",995.8670372266511,1119.901428195917,"medium","dressingTree",44.0378957445223,"asphalt","dressingPicket",44.0378957445223,0,88.03596811813122],
  ["lower-descent",1119.901428195917,1320.8926224480856,"high","dressingBareTree",43.99807237360892,"concrete","dressingPicket",43.99807237360892,0,87.99614474721807],
  ["finish",1320.8926224480856,1469,"high","dressingBareTree",44.016353531686946,"concrete","dressingPicket",21.999036186804688,0,88.05486369409095],
] as const;
// prettier-ignore
const anchors = [
  ["anchor-0","finish",1449.9833706116892,"dressingOfficialTent",10.5,[-1]],
  ["anchor-1","lower-straight",7.99217406651035,"dressingBanner",4.25,[-1,1]],
  ["anchor-2","lower-straight",13.486793737236214,"dressingBanner",4.25,[-1,1]],
  ["anchor-3","lower-straight",18.98141340796208,"dressingBanner",4.25,[-1,1]],
  ["anchor-4","lower-straight",24.476033078687944,"dressingBanner",4.25,[-1,1]],
  ["anchor-5","lower-straight",29.97065274941381,"dressingBanner",4.25,[-1,1]],
  ["anchor-6","lower-straight",35.46527242013968,"dressingBanner",4.25,[-1,1]],
  ["anchor-7","lower-straight",40.959892090865544,"dressingBanner",4.25,[-1,1]],
  ["anchor-8","lower-straight",46.454511761591405,"dressingBanner",4.25,[-1,1]],
  ["anchor-9","lower-straight",51.949131432317266,"dressingBanner",4.25,[-1,1]],
  ["anchor-10","lower-straight",57.44375110304314,"dressingBanner",4.25,[-1,1]],
  ["anchor-11","lower-straight",62.938370773768995,"dressingBanner",4.25,[-1,1]],
  ["anchor-12","finish",1337.8918776833439,"dressingBanner",4.25,[-1,1]],
  ["anchor-13","finish",1343.3916367300449,"dressingBanner",4.25,[-1,1]],
  ["anchor-14","finish",1348.894972284353,"dressingBanner",4.25,[-1,1]],
  ["anchor-15","finish",1354.3997860546535,"dressingBanner",4.25,[-1,1]],
  ["anchor-16","finish",1359.904599824954,"dressingBanner",4.25,[-1,1]],
  ["anchor-17","finish",1365.4094135952544,"dressingBanner",4.25,[-1,1]],
  ["anchor-18","finish",1370.914227365555,"dressingBanner",4.25,[-1,1]],
  ["anchor-19","finish",1376.4190411358554,"dressingBanner",4.25,[-1,1]],
  ["anchor-20","finish",1381.9238549061558,"dressingBanner",4.25,[-1,1]],
  ["anchor-21","finish",1387.4286686764565,"dressingBanner",4.25,[-1,1]],
  ["anchor-22","finish",1392.933482446757,"dressingBanner",4.25,[-1,1]],
  ["anchor-23","finish",1398.4382962170573,"dressingBanner",4.25,[-1,1]],
  ["anchor-24","finish",1403.943109987358,"dressingBanner",4.25,[-1,1]],
  ["anchor-25","finish",1409.4479237576584,"dressingBanner",4.25,[-1,1]],
  ["anchor-26","finish",1414.9527375279588,"dressingBanner",4.25,[-1,1]],
  ["anchor-27","finish",1420.4575512982594,"dressingBanner",4.25,[-1,1]],
  ["anchor-28","finish",1425.9623650685598,"dressingBanner",4.25,[-1,1]],
  ["anchor-29","finish",1431.4671788388603,"dressingBanner",4.25,[-1,1]],
  ["anchor-30","finish",1436.9719926091607,"dressingBanner",4.25,[-1,1]],
  ["anchor-31","finish",1442.4768063794613,"dressingBanner",4.25,[-1,1]],
  ["anchor-32","finish",1447.9816201497617,"dressingBanner",4.25,[-1,1]],
  ["anchor-33","finish",1453.4864339200622,"dressingBanner",4.25,[-1,1]],
  ["anchor-34","finish",1458.9912476903628,"dressingBanner",4.25,[-1,1]],
  ["anchor-35","lower-straight",7.99217406651035,"spectator:clapping",5.8,[-1,1]],
  ["anchor-36","lower-straight",37.96282681592416,"spectator:clapping",5.8,[-1,1]],
  ["anchor-37","lower-straight",203.80043869601388,"spectator:clapping",5.8,[-1]],
  ["anchor-38","hill-approach",512.3854350453591,"spectator:clapping",5.8,[1]],
  ["anchor-39","hill-approach",532.4260013059002,"spectator:clapping",5.8,[1]],
  ["anchor-40","hill-wall",560.3489927363311,"spectator:clapping",5.8,[1]],
  ["anchor-41","hill-wall",600.2349882928507,"spectator:clapping",5.8,[1]],
  ["anchor-42","hill-wall",646.1038831828484,"spectator:clapping",5.8,[-1,1]],
  ["anchor-43","lower-descent",1299.8935424515903,"spectator:clapping",5.8,[-1]],
  ["anchor-44","finish",1329.8922281608693,"spectator:clapping",5.8,[-1]],
  ["anchor-45","finish",1429.9658659924148,"spectator:clapping",5.8,[-1,1]],
  ["anchor-46","finish",1454.9877467665078,"spectator:clapping",5.8,[-1,1]],
  ["anchor-47","lower-straight",26.973587474472428,"spectator:standing",5.8,[1]],
  ["anchor-48","lower-straight",28.971630991100014,"dressingFlag",5.8,[1]],
  ["anchor-49","first-link",222.7992525805421,"spectator:standing",5.8,[1]],
  ["anchor-50","first-link",224.80330920659617,"dressingFlag",5.8,[1]],
  ["anchor-51","hill-approach",317.9919423181117,"spectator:standing",5.8,[1]],
  ["anchor-52","hill-approach",319.9959989441658,"dressingFlag",5.8,[1]],
  ["anchor-53","hill-wall",540.4059949580712,"spectator:standing",5.8,[1]],
  ["anchor-54","hill-wall",542.4002947358972,"dressingFlag",5.8,[1]],
  ["anchor-55","upper-avenue",795.6763665197974,"spectator:standing",5.8,[1]],
  ["anchor-56","upper-avenue",797.6706662976235,"dressingFlag",5.8,[1]],
  ["anchor-57","upper-descent",1002.878300299861,"spectator:standing",5.8,[1]],
  ["anchor-58","upper-descent",1004.8815183207782,"dressingFlag",5.8,[1]],
  ["anchor-59","finish",1327.8923157802508,"spectator:standing",5.8,[1]],
  ["anchor-60","finish",1329.8922281608693,"dressingFlag",5.8,[1]],
] as const;
const cell = (
  value: unknown,
  confidence: 'high' | 'medium' | 'low' = 'high',
  basis: 'observation' | 'art-direction' = 'observation',
) => ({ state: 'value' as const, value, confidence, basis });
lintLapSheet(
  catsHillFacts,
  rows.map((r) => r[0]),
);
const reference: Observation[] = [],
  owner: Observation[] = [];
for (const [
  id,
  ,
  ,
  confidence,
  ,
  treeEveryM,
  ,
  fence,
  flagsEveryM,
  wallSide,
  utilityEveryM,
] of rows) {
  for (const side of [-1, 1] as const) {
    const fact = catsHillFacts.find(
      (f) => f.stretch === id && f.side === (side === -1 ? 'left' : 'right'),
    )!;
    reference.push({
      target: id,
      side,
      properties: {
        fence: cell(fence, confidence),
        tree: cell(
          fact.vegetation.includes('bare-tree') ? 'dressingBareTree' : 'dressingTree',
          fact.confidence,
        ),
        treeEveryM: cell(treeEveryM, confidence),
        surface: cell(
          fact.materials.find((m) => m === 'asphalt' || m === 'concrete'),
          fact.confidence,
        ),
        utilityEveryM: cell(utilityEveryM, confidence),
        wall: cell(wallSide === side, confidence),
      },
    });
    owner.push({
      target: id,
      side,
      properties: {
        houses: cell(
          [
            'dressingVictorian',
            'dressingBayHouse',
            'dressingBungalow',
            'dressingCottage',
            'dressingTurret',
          ],
          'high',
          'art-direction',
        ),
        flagsEveryM: cell(flagsEveryM, 'high', 'art-direction'),
        // Explicit owner art direction replaces uncertain green classifications in these
        // residential links. The upper avenue's park and actual mapped facilities stay.
        ...(['crest', 'wooded-link', 'upper-descent'].includes(id)
          ? { frontage: cell('residential', confidence, 'art-direction') }
          : {}),
      },
    });
  }
}
for (const [id, , , asset, lateral, sides] of anchors)
  for (const side of sides) {
    const art = asset === 'dressingFlag';
    (art ? owner : reference).push({
      target: id,
      side,
      properties: {
        asset: cell(asset, 'medium', art ? 'art-direction' : 'observation'),
        lateral: cell(lateral, 'medium'),
      },
    });
  }
export const catsHillSource: DressingSource = {
  schema: 1,
  id: 'cats-hill-classic',
  route,
  stretches: rows.map(([id, fromM, toM]) => ({ id, fromM, toM })),
  anchors: anchors.map(([id, stretch, atM], order) => ({
    id,
    stretch,
    positionsM: [atM],
    order,
    ...(['anchor-0', 'anchor-54'].includes(id) ? { critical: true } : {}),
  })),
  layers: {
    generated: rows.flatMap(([target, fromM, toM]) =>
      ([-1, 1] as const).map((side) => ({
        target,
        side,
        properties: {
          frontage: cell(
            mapped.runs
              .filter(
                (r) =>
                  r.side === (side === -1 ? 'left' : 'right') && r.toM > fromM && r.fromM < toM,
              )
              .map((r) => ({
                fromM: Math.max(fromM, r.fromM),
                toM: Math.min(toM, r.toM),
                class: r.class,
              })),
            'medium',
          ),
        },
      })),
    ),
    reference,
    owner,
  },
};
export const lapReferenceSha256 =
  '1a5a99cb102d06882cb93125eaca43503d10e85f32ee74fe20192f35f2f447c2';
