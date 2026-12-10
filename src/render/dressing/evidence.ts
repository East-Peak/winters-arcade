import type { DressingSource } from './compile';
function keys(
  value: unknown,
  allowed: readonly string[],
): asserts value is Record<string, unknown> {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.keys(value).some((k) => !allowed.includes(k))
  )
    throw new Error('forbidden dressing content field');
}
/** No prose or arbitrary payloads at the reference-to-asset boundary. Identifiers only
 * link existing records; they are never displayed, used as textures, or asset prompts. */
export function lintDressingContent(source: DressingSource) {
  keys(source, ['schema', 'id', 'route', 'stretches', 'anchors', 'layers']);
  keys(source.route, ['id', 'sha256', 'frameSha256', 'direction', 'startAnchor', 'lengthM']);
  for (const s of source.stretches) keys(s, ['id', 'fromM', 'toM', 'wrap']);
  for (const a of source.anchors) keys(a, ['id', 'stretch', 'positionsM', 'order', 'critical']);
  keys(source.layers, ['generated', 'reference', 'owner']);
  for (const rows of Object.values(source.layers))
    for (const row of rows) {
      keys(row, ['target', 'side', 'properties']);
      for (const [property, cell] of Object.entries(row.properties)) {
        keys(cell, cell.state === 'value' ? ['state', 'value', 'confidence', 'basis'] : ['state']);
        if (property === 'frontage' && cell.state === 'value' && Array.isArray(cell.value))
          for (const interval of cell.value) keys(interval, ['fromM', 'toM', 'class']);
      }
    }
}
const vocabulary = {
  architecture: ['porch', 'gable', 'bay', 'cottage', 'turret', 'picket', 'retaining-wall'],
  materials: ['wood', 'stone', 'brick', 'concrete', 'asphalt'],
  vegetation: ['broadleaf', 'bare-tree', 'conifer', 'hedge', 'grass'],
} as const;
/** Sanitized factual lap sheets only. The original narrative/evidence stays outside assets. */
export function lintLapSheet(rows: unknown, stretches: readonly string[]): void {
  if (!Array.isArray(rows) || !rows.length) throw new Error('lap content must be factual rows');
  const covered = new Set<string>();
  for (const row of rows) {
    keys(row, [
      'stretch',
      'frames',
      'confidence',
      'architecture',
      'materials',
      'vegetation',
      'side',
    ]);
    if (
      !stretches.includes(String(row.stretch)) ||
      !['left', 'right', 'both'].includes(String(row.side)) ||
      !['high', 'medium', 'low'].includes(String(row.confidence)) ||
      !Array.isArray(row.frames) ||
      row.frames.length !== 2 ||
      !row.frames.every((n) => Number.isInteger(n) && n > 0) ||
      row.frames[0] > row.frames[1]
    )
      throw new Error('invalid lap content location');
    for (const side of row.side === 'both' ? ['left', 'right'] : [row.side]) {
      const key = `${row.stretch}:${side}`;
      if (covered.has(key)) throw new Error('overlapping lap coverage');
      covered.add(key);
    }
    for (const [key, allowed] of Object.entries(vocabulary)) {
      const values = row[key];
      if (
        !Array.isArray(values) ||
        values.some((v) => typeof v !== 'string' || !(allowed as readonly string[]).includes(v))
      )
        throw new Error(`forbidden lap content: ${key}`);
    }
  }
  if (stretches.some((id) => !covered.has(`${id}:left`) || !covered.has(`${id}:right`)))
    throw new Error('incomplete lap coverage');
}
