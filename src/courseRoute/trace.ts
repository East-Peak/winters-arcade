import { haversineM, makeRoute, pointAt } from '../courseSheet/geo';
import { parseRecording } from './recording';
import { rideConfidence, roadsFromMap, snapToRoads } from './lapSnap';
import { assemble, parseRecipe, toGpx, type Shape } from './route';
import {
  cleanLine,
  detectionSamples,
  direction,
  dropStops,
  findLaps,
  medianLap,
} from './traceGeometry';

export interface TraceOptions {
  name?: string;
  lap?: number;
  single?: boolean;
  heightOffset?: number;
  shape?: Shape;
  note?: string;
  /** A local OpenStreetMap extract (XML text). The lap is snapped to its roads. */
  mapXml?: string;
}
export function traceRecording(text: string, options: TraceOptions = {}) {
  const heightOffset = options.heightOffset ?? 0;
  if (!Number.isFinite(heightOffset) || Math.abs(heightOffset) >= 1e21)
    throw new Error('height offset must be finite and representable in route GPX');
  const raw = parseRecording(text);
  const suspect = raw.some((p) => p.ele !== undefined && p.ele < -5);
  const recording = dropStops(raw);
  if (recording.length < 2) throw new Error('recording has no length');
  const input = detectionSamples(recording);
  if (input.length < 2) throw new Error('recording has no length');
  const laps =
    options.shape && options.shape !== 'loop'
      ? [{ start: 0, end: input.length - 1, lengthM: makeRoute(input).length }]
      : findLaps(input);
  const middle = laps
    .map((lap, i) => ({ ...lap, index: i }))
    .filter((_, i) => laps.length < 3 || (i > 0 && i < laps.length - 1));
  const sorted = laps.map((lap) => lap.lengthM).sort((a, b) => a - b);
  const median =
    (sorted[Math.floor((sorted.length - 1) / 2)]! + sorted[Math.floor(sorted.length / 2)]!) / 2;
  middle.sort(
    (a, b) =>
      Math.abs(a.lengthM - median) - Math.abs(b.lengthM - median) ||
      Math.abs(a.index - (laps.length - 1) / 2) - Math.abs(b.index - (laps.length - 1) / 2),
  );
  const chosenLap = options.lap ?? middle[0]!.index + 1;
  if (!Number.isInteger(chosenLap) || chosenLap < 1 || chosenLap > laps.length)
    throw new Error('lap must be an available 1-based lap number');
  const lap = laps[chosenLap - 1]!;
  const cleanLaps = laps.filter((l) => Math.abs(l.lengthM - median) <= median * 0.02);
  const useMedian = laps.length >= 5 && options.lap === undefined && !options.single;
  if (useMedian && !cleanLaps.length)
    throw new Error('no clean laps within 2 percent of median length');
  const method = useMedian
    ? `median of ${cleanLaps.length} clean laps`
    : options.lap !== undefined
      ? 'explicit single lap'
      : 'single middle lap';
  const selected = useMedian ? medianLap(input, cleanLaps) : input.slice(lap.start, lap.end + 1);
  const gap = haversineM(selected[0]!, selected.at(-1)!);
  const shape = options.shape ?? (laps.length > 1 || gap <= 30 ? 'loop' : 'point-to-point');
  if (!['loop', 'out-and-back', 'point-to-point'].includes(shape)) throw new Error('invalid shape');
  if (shape === 'loop' && gap > 30) throw new Error('loop endpoints are more than 30 m apart');
  const contributors = useMedian
    ? cleanLaps.flatMap((l) => input.slice(l.start, l.end + 1))
    : selected;
  const missing = contributors.filter((p) => p.ele === undefined).length;
  const missingWarning =
    missing === contributors.length
      ? 'WARNING: No elevations in the contributing samples; heights set to zero before the height offset.'
      : missing
        ? 'WARNING: Missing elevations in the contributing samples set to zero.'
        : '';
  const warning = [
    missingWarning,
    suspect
      ? 'WARNING: Recorded heights below -5 m may indicate an uncalibrated device; verify local elevation. No automatic correction applied.'
      : '',
  ]
    .filter(Boolean)
    .join('\n');
  let line = selected.map((p) => ({ ...p, ele: (p.ele ?? 0) + heightOffset }));
  if (line.some((p) => !Number.isFinite(p.ele) || Math.abs(p.ele) >= 1e21))
    throw new Error('height offset produces an unrepresentable elevation');
  if (shape === 'out-and-back') {
    // The downstream ring requires an exact reverse. Keep the recorded outbound half.
    const distances = makeRoute(line);
    const half = distances.length / 2;
    let turnaround = 0;
    for (let i = 1; i < line.length; i++)
      if (Math.abs(distances.cum[i]! - half) < Math.abs(distances.cum[turnaround]! - half))
        turnaround = i;
    if (gap > 30 || turnaround === 0)
      throw new Error('out-and-back must include the recorded return to the start');
    for (let s = 0; s < half; s += 10) {
      if (haversineM(pointAt(distances, s), pointAt(distances, distances.length - s)) > 20)
        throw new Error('out-and-back return must retrace the outbound line within 20 m');
    }
    line = line.slice(0, turnaround + 1);
  }
  if (shape === 'loop') line.push({ ...line[0]! });
  let points = useMedian ? line : cleanLine(dropStops(line));
  if (shape === 'loop') points[points.length - 1] = { ...points[0]! };
  if (shape === 'out-and-back') points = assemble(points, shape);
  const snap = options.mapXml ? snapToRoads(points, roadsFromMap(options.mapXml)) : undefined;
  if (snap) points = snap.points;
  points = points.map((p) => ({
    lat: Number(p.lat.toFixed(6)),
    lon: Number(p.lon.toFixed(6)),
    ele: Number(p.ele.toFixed(1)),
  }));
  const description = `${options.name ? options.name + '. ' : ''}One lap traced from a supplied recording, not routed. Method: ${method}. ${options.heightOffset !== undefined ? `Height offset: ${heightOffset} m. ` : ''}${missing === contributors.length ? 'Heights set to zero before the height offset.' : 'Heights from the supplied file; missing heights set to zero before the height offset.'}`;
  const gpx = toGpx(points)
    .replace('creator="course-route"', 'creator="course-trace"')
    .replace(
      /<desc>[^<]*<\/desc>/,
      () =>
        `<desc>${description.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')}</desc>`,
    );
  if (gpx.length > 8_000_000) throw new Error('route GPX exceeds the downstream 8 MB limit');
  const lengthM = makeRoute(points).length;
  const confidence = rideConfidence({
    lapLengthsM: laps.map((l) => l.lengthM),
    closureGapM: gap,
    snappedFraction: snap?.snappedFraction,
  });
  const snapLine = snap
    ? `Snapped to mapped roads: ${(snap.snappedFraction * 100).toFixed(0)} percent of vertices, mean offset ${snap.meanOffsetM.toFixed(1)} m, max ${snap.maxOffsetM.toFixed(1)} m; ways ${snap.ways.map((w) => `${w.name || '(unnamed)'} [${w.id}]`).join(', ') || 'none'}`
    : 'Snapped to mapped roads: none (no map supplied)';
  const orientation = shape === 'loop' ? direction(points) : 'not applicable';
  const count = Math.min(100, points.length);
  const waypoints = Array.from({ length: count }, (_, i) => {
    const p = points[Math.round((i * (points.length - 1)) / (count - 1))]!;
    return [p.lat, p.lon];
  });
  const recipeObject = { name: options.name ?? 'Traced course', shape, waypoints };
  parseRecipe(recipeObject);
  const recipe = JSON.stringify(recipeObject, null, 2) + '\n';
  const lengthLabel = `${(lengthM / 1000).toFixed(3)} km (${(lengthM / 1609.344).toFixed(3)} mi)`;
  const heights = points.reduce(
    (range, p) => [Math.min(range[0]!, p.ele), Math.max(range[1]!, p.ele)],
    [Infinity, -Infinity],
  );
  const sources = `# ${options.name ?? 'Traced course'} sources\n\n- One lap traced from a supplied recording, not routed.\n- Lap length: ${lengthLabel}.\n- Direction: ${orientation}.\n- Laps found in the file: ${laps.length}; ${useMedian ? `median contributors: ${cleanLaps.length}` : `chosen lap: ${chosenLap}`}.\n- ${description}\n- ${snapLine}.\n- Confidence: ${confidence.level}.\n${warning ? `- ${warning}\n` : ''}- Source note: ${options.note ?? 'Not supplied.'}\n- recipe.json is a thinned reference copy and must not be re-run through \`course:route\`.\n`;
  const report = `Laps found: ${laps.length}\n${laps.map((l, i) => `  ${i + 1}: ${(l.lengthM / 1000).toFixed(3)} km`).join('\n')}\nMethod: ${method}\n${useMedian ? '' : `Chosen lap: ${chosenLap}\n`}Length: ${lengthLabel}\nDirection: ${orientation}\n${snapLine}\nConfidence: ${confidence.level}${confidence.reasons.length ? ` (${confidence.reasons.join('; ')})` : ''}\nHeight range: ${heights[0]!.toFixed(1)} to ${heights[1]!.toFixed(1)} m\n${warning ? warning + '\n' : ''}`;
  return {
    gpx,
    recipe,
    sources,
    report,
    laps,
    chosenLap: useMedian ? undefined : chosenLap,
    lengthM,
    direction: orientation,
    shape,
    snap,
    confidence,
  };
}
