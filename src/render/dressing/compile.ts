import { lintDressingContent } from './evidence';
import { FRONTAGE_CLASSES } from '../../courseSheet/character';
import type { FrontageInterval } from '../courseDressing';
import { realToGame } from '../../courseDraft/mapping';
import type { SectorConfig } from '../../track/types';
import type { CourseDressing, DressingStretch } from '../courseDressing';

export interface RouteIdentity {
  id: string;
  sha256: string;
  frameSha256: string;
  direction: 'forward' | 'reverse';
  startAnchor: string;
  lengthM: number;
}
type Cell =
  | { state: 'none' | 'unknown' | 'inherit' }
  | {
      state: 'value';
      value: unknown;
      confidence: 'high' | 'medium' | 'low';
      basis: 'observation' | 'art-direction';
    };
export interface Observation {
  target: string;
  side: -1 | 1;
  properties: Record<string, Cell>;
}
export interface DressingSource {
  schema: 1;
  id: string;
  route: RouteIdentity;
  stretches: { id: string; fromM: number; toM: number; wrap?: boolean }[];
  /** Explicit real-route positions keep spacing across nonuniform sector compression. */
  anchors: {
    id: string;
    stretch: string;
    positionsM: number[];
    order: number;
    critical?: boolean;
  }[];
  layers: Record<'generated' | 'reference' | 'owner', Observation[]>;
}
const houseIds = [
  'dressingVictorian',
  'dressingSageVictorian',
  'dressingBungalow',
  'dressingBayHouse',
  'dressingCottage',
  'dressingTurret',
];
const assetIds = [
  ...houseIds,
  'dressingPicket',
  'dressingWoodFence',
  'dressingTree',
  'dressingBareTree',
  'dressingFlag',
  'dressingBanner',
  'dressingOfficialTent',
  'dressingWall',
  'dressingUtility',
  'spectator:clapping',
  'spectator:standing',
];
const spacing = ['treeEveryM', 'flagsEveryM', 'utilityEveryM'];
const stretchProps = ['frontage', 'houses', 'fence', 'tree', 'surface', 'wall', ...spacing];
const anchorProps = ['asset', 'lateral', 'enabled'];
const positive = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;
function validValue(key: string, v: unknown): boolean {
  if (key === 'frontage')
    return typeof v === 'string'
      ? (FRONTAGE_CLASSES as readonly string[]).includes(v)
      : Array.isArray(v) &&
          v.every(
            (r) =>
              r &&
              Number.isFinite(r.fromM) &&
              Number.isFinite(r.toM) &&
              r.fromM < r.toM &&
              FRONTAGE_CLASSES.includes(r.class),
          );
  if (spacing.includes(key) || key === 'lateral') return positive(v);
  if (key === 'houses')
    return (
      Array.isArray(v) &&
      v.length > 0 &&
      v.every((id) => houseIds.includes(id)) &&
      new Set(v).size === v.length
    );
  if (key === 'fence')
    return typeof v === 'string' && ['dressingPicket', 'dressingWoodFence'].includes(String(v));
  if (key === 'tree')
    return typeof v === 'string' && ['dressingTree', 'dressingBareTree'].includes(String(v));
  if (key === 'asset') return typeof v === 'string' && assetIds.includes(String(v));
  if (key === 'surface') return v === 'concrete' || v === 'asphalt';
  return typeof v === 'boolean';
}
type Resolved = Cell & { layer: keyof DressingSource['layers'] };
export function compileDressing(
  source: DressingSource,
  route: RouteIdentity,
  sectors: readonly SectorConfig[],
): CourseDressing & { resolved: Record<string, Record<string, Resolved>> } {
  const fail = (why: string): never => {
    throw new Error(`dressing ${source.id}: ${why}`);
  };
  lintDressingContent(source);
  if (source.schema !== 1) fail('schema');
  for (const key of ['id', 'sha256', 'frameSha256', 'direction', 'startAnchor', 'lengthM'] as const)
    if (source.route[key] !== route[key])
      fail(`route ${key} changed; explicitly remap observations`);
  if (
    !route.id ||
    !route.startAnchor ||
    !/^[a-f0-9]{64}$/.test(route.sha256) ||
    !/^[a-f0-9]{64}$/.test(route.frameSha256) ||
    !positive(route.lengthM) ||
    !['forward', 'reverse'].includes(route.direction)
  )
    fail('route identity');
  const ordered = [...sectors].sort((a, b) => a.realStartM - b.realStartM);
  if (
    !ordered.length ||
    ordered[0]!.realStartM !== 0 ||
    ordered[0]!.gameStart !== 0 ||
    ordered.at(-1)!.realEndM !== route.lengthM
  )
    fail('mapping extent');
  ordered.forEach((s, i) => {
    if (
      ![s.realStartM, s.realEndM, s.gameStart, s.gameEnd].every(Number.isFinite) ||
      s.realEndM <= s.realStartM ||
      s.gameEnd <= s.gameStart ||
      (i && (ordered[i - 1]!.realEndM !== s.realStartM || ordered[i - 1]!.gameEnd !== s.gameStart))
    )
      fail('mapping continuity');
  });
  const game = (m: number) => Math.round(realToGame(ordered, m) * 1e9) / 1e9;
  const ids = new Set<string>();
  for (const row of [...source.stretches, ...source.anchors]) {
    if (!/^[a-z0-9-]+$/.test(row.id) || ids.has(row.id)) fail('duplicate or invalid id');
    ids.add(row.id);
  }
  const ranges = source.stretches
    .flatMap((r) => {
      if (
        ![r.fromM, r.toM].every(Number.isFinite) ||
        r.fromM < 0 ||
        r.fromM >= route.lengthM ||
        r.toM < 0 ||
        r.toM > route.lengthM ||
        (r.wrap ? r.toM >= r.fromM : r.toM <= r.fromM)
      )
        fail('range / lap wrap');
      return r.wrap
        ? [
            { ...r, fromM: 0 },
            { ...r, toM: route.lengthM },
          ]
        : [r];
    })
    .filter((r) => r.fromM < r.toM)
    .sort((a, b) => a.fromM - b.fromM || a.id.localeCompare(b.id));
  ranges.forEach((r, i) => {
    if (i && ranges[i - 1]!.toM > r.fromM) fail('overlapping stretches');
  });
  const orders = new Set<number>();
  for (const a of source.anchors) {
    if (
      !source.stretches.some((r) => r.id === a.stretch) ||
      !Number.isInteger(a.order) ||
      a.order < 0 ||
      orders.has(a.order)
    )
      fail('anchor target/order');
    orders.add(a.order);
    if (
      !a.positionsM.length ||
      new Set(a.positionsM).size !== a.positionsM.length ||
      a.positionsM.some(
        (m) =>
          !Number.isFinite(m) ||
          !ranges.some((r) => r.id === a.stretch && m >= r.fromM && m < r.toM),
      )
    )
      fail('anchor range');
  }
  const resolved: Record<string, Record<string, Resolved>> = {};
  for (const id of [...ids].sort()) for (const side of [-1, 1]) resolved[`${id}:${side}`] = {};
  for (const layer of ['generated', 'reference', 'owner'] as const) {
    const seen = new Set<string>();
    for (const row of [...source.layers[layer]].sort(
      (a, b) => a.target.localeCompare(b.target) || a.side - b.side,
    )) {
      if (!ids.has(row.target) || ![-1, 1].includes(row.side)) fail('correction target/side');
      const allowed = source.stretches.some((r) => r.id === row.target)
        ? stretchProps
        : anchorProps;
      for (const [key, cell] of Object.entries(row.properties).sort(([a], [b]) =>
        a.localeCompare(b),
      )) {
        const slot = `${row.target}:${row.side}`;
        if (!allowed.includes(key) || seen.has(`${slot}:${key}`))
          fail('unknown property or overlapping observations');
        seen.add(`${slot}:${key}`);
        if (!cell || !['value', 'none', 'unknown', 'inherit'].includes(cell.state))
          fail('cell state');
        if (
          cell.state === 'value' &&
          (!validValue(key, cell.value) ||
            !['high', 'medium', 'low'].includes(cell.confidence) ||
            !['observation', 'art-direction'].includes(cell.basis) ||
            (cell.basis === 'art-direction' && layer !== 'owner'))
        )
          fail(`invalid ${key} value/basis`);
        if (key === 'frontage' && cell.state === 'value' && Array.isArray(cell.value)) {
          const intervals = [...(cell.value as FrontageInterval[])].sort(
            (a, b) => a.fromM - b.fromM,
          );
          if (
            intervals.some(
              (r, i) =>
                !ranges.some((s) => s.id === row.target && r.fromM >= s.fromM && r.toM <= s.toM) ||
                (i > 0 && intervals[i - 1]!.toM > r.fromM),
            )
          )
            fail('frontage range/overlap');
          resolved[slot]![key] = { ...cell, value: intervals, layer };
        } else if (cell.state !== 'inherit') resolved[slot]![key] = { ...cell, layer };
      }
    }
  }
  const value = (id: string, side: number, key: string) => {
    const cell = resolved[`${id}:${side}`]![key];
    return cell?.state === 'value' ? cell.value : undefined;
  };
  const stretches: DressingStretch[] = [];
  for (const r of ranges)
    for (const side of [-1, 1] as const) {
      const v = (key: string) => value(r.id, side, key);
      const surface = resolved[`${r.id}:${side}`]!.surface;
      const frontageCell = resolved[`${r.id}:${side}`]!.frontage;
      const frontage =
        typeof v('frontage') === 'string'
          ? [{ fromM: r.fromM, toM: r.toM, class: v('frontage') }]
          : (v('frontage') ?? []);
      // Density is real-meter spacing; anchors above carry exact individual positions.
      const spacingAt = (key: string) => {
        const distance = Number(v(key) ?? 0);
        if (!distance) return 0;
        if (distance > route.lengthM) fail('spacing exceeds lap');
        const end = r.fromM + distance;
        return (
          Math.round(
            (end <= route.lengthM
              ? game(end) - game(r.fromM)
              : game(route.lengthM) - game(r.fromM) + game(end - route.lengthM)) * 1e9,
          ) / 1e9
        );
      };
      stretches.push({
        ...(frontageCell
          ? {
              frontage: (frontage as FrontageInterval[])
                .filter((f) => f.toM > r.fromM && f.fromM < r.toM)
                .map((f) => ({
                  ...f,
                  fromM: game(Math.max(f.fromM, r.fromM)),
                  toM: game(Math.min(f.toM, r.toM)),
                })),
              frontageOverride: frontageCell.layer !== 'generated',
            }
          : {}),
        id: r.id,
        side,
        fromM: game(r.fromM),
        toM: game(r.toM),
        confidence: surface?.state === 'value' ? surface.confidence : 'low',
        houses: (v('houses') ?? []) as DressingStretch['houses'],
        fence: (v('fence') ?? null) as DressingStretch['fence'],
        tree: (v('tree') ?? null) as DressingStretch['tree'],
        surface: (v('surface') ?? null) as DressingStretch['surface'],
        treeEveryM: spacingAt('treeEveryM'),
        flagsEveryM: spacingAt('flagsEveryM'),
        utilityEveryM: spacingAt('utilityEveryM'),
        ...(v('wall') === true ? { wallSide: side } : {}),
      });
    }
  const fixtures: CourseDressing['fixtures'][number][] = [];
  for (const a of [...source.anchors].sort((a, b) => a.order - b.order))
    for (const m of [...a.positionsM].sort((a, b) => a - b))
      for (const side of [-1, 1] as const) {
        const asset = value(a.id, side, 'asset'),
          lateral = value(a.id, side, 'lateral');
        const enabled = resolved[`${a.id}:${side}`]!.enabled;
        if (enabled && (enabled.state !== 'value' || !enabled.value)) continue;
        if (asset === undefined) continue;
        if (!positive(lateral)) fail('anchor needs lateral');
        fixtures.push({
          id: a.id,
          ...(a.critical ? { critical: true } : {}),
          stretch: a.stretch,
          prop: String(asset),
          atM: game(m),
          side,
          lateral: lateral as number,
        });
      }
  for (const a of source.anchors)
    if (a.critical && !fixtures.some((f) => f.id === a.id))
      fail(`critical anchor ${a.id} has no enabled asset`);
  return { id: source.id, stretches, fixtures, resolved };
}
