/** Offline merge only. Never fetch imagery or alter routes/automatic outputs. */
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { mergeRead, readSummary, readPinches } from '../src/aerialWidth/read.ts';
const read = (p) => JSON.parse(readFileSync(p, 'utf8'));
const hash = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');
const cache = '/private/tmp/claude-501/s/164945231030/scratchpad/aerial';
const priority = ['cats-hill-classic', 'early-birds', 'winters-criterium'];
const ids = readdirSync('courses-src')
  .filter((id) => existsSync(`courses-src/${id}/aerial-read.json`))
  .sort(
    (a, b) =>
      (priority.includes(a) ? priority.indexOf(a) : 3) -
        (priority.includes(b) ? priority.indexOf(b) : 3) || a.localeCompare(b),
  );
const table = [
  '| Course | Measured / inferred / unknown % | Median [range] m | Narrowest; widest (m along lap → width) | Pinch review crop | Alignment notes |',
  '|---|---:|---:|---|---|---:|',
];
const details = [];
for (const id of ids) {
  const dir = `courses-src/${id}`,
    autoPath = `${dir}/out/aerial-width.json`,
    inputPath = `${dir}/aerial-read.json`;
  const automatic = read(autoPath),
    visual = read(inputPath),
    length = automatic.route.lengthM;
  const owner = existsSync(`${dir}/width-corrections.json`)
    ? read(`${dir}/width-corrections.json`)
    : { route: automatic.route, stretches: [] };
  if (
    [visual.route, owner.route].some(
      (r) => JSON.stringify(r) !== JSON.stringify(automatic.route),
    ) ||
    hash(`${dir}/route.gpx`) !== automatic.route.sha256
  )
    throw new Error(`${id}: stale route evidence`);
  const course = read(`${dir}/course.json`);
  const frame = createHash('sha256')
    .update(JSON.stringify([course.route, course.start, course.units]))
    .digest('hex');
  if (frame !== automatic.route.frameSha256) throw new Error(`${id}: stale route frame`);
  for (const f of visual.alignmentFindings) {
    if (
      ![f.startM, f.endM].every(Number.isFinite) ||
      f.startM < 0 ||
      f.endM <= f.startM ||
      f.endM > length
    )
      throw new Error(`${id}: invalid alignment interval`);
    for (let at = f.startM; at < f.endM; at = Math.floor(at / 125) * 125 + 125)
      if (
        !f.crops.includes(
          `${cache}/${id}/read/${String(Math.floor(at / 125) * 125).padStart(5, '0')}.png`,
        )
      )
        throw new Error(`${id}: missing alignment crop`);
  }
  const resolved = mergeRead(
    automatic.stretches,
    visual.stretches,
    automatic.reference,
    owner.stretches,
    length,
  );
  const summary = readSummary(resolved, length);
  const median = summary.medianWidthM;
  const pinches = readPinches(resolved, median).map((r) => ({
    atM: r.startM,
    widthM: r.widthM,
    crop:
      r.crop ??
      `${cache}/${id}/read/${String(Math.floor(r.startM / 125) * 125).padStart(5, '0')}.png`,
    confidence: r.confidence,
    kind: 'visual-pinch-candidate',
  }));
  const narrow = summary.narrowest;
  if (!pinches.length && narrow)
    pinches.push({
      atM: narrow.startM,
      widthM: narrow.widthM,
      crop:
        narrow.crop ??
        `${cache}/${id}/read/${String(Math.floor(narrow.startM / 125) * 125).padStart(5, '0')}.png`,
      confidence: narrow.confidence,
      kind: 'minimum-width-review-not-local-pinch',
    });
  const output = {
    ...automatic,
    status: 'review-required',
    measurement: visual.measurement,
    provenance: {
      ...automatic.provenance,
      automaticSha256: hash(autoPath),
      visualSha256: hash(inputPath),
      method: 'manual RGB crop reading; cached imagery only',
    },
    summary,
    automaticStretches: automatic.stretches,
    stretches: visual.stretches,
    owner: owner.stretches,
    resolved,
    visualPinches: pinches,
    alignmentFindings: visual.alignmentFindings,
    dressing: visual.stretches.map(({ startM, endM, canopy, buildingSetbackM, crop }) => ({
      startM,
      endM,
      canopy,
      buildingSetbackM,
      crop,
    })),
    summaryImage: `${cache}/${id}/read/summary.png`,
  };
  writeFileSync(`${dir}/out/aerial-read-width.json`, JSON.stringify(output, null, 2) + '\n');
  const pos = (r) => (r ? `${r.startM.toFixed(0)} → ${r.widthM}` : 'unknown');
  table.push(
    `| ${id} | ${Object.values(summary.coverage)
      .map((x) => x.toFixed(1))
      .join(
        ' / ',
      )} | ${median} [${summary.minWidthM}–${summary.maxWidthM}] | ${pos(narrow)}; ${pos(summary.widest)} | ${pinches.map((p) => `[${p.atM}m / ${p.widthM}m](${p.crop})`).join(', ')} | ${visual.alignmentFindings.length} |`,
  );
  details.push(
    `### ${id}\n\n[Width summary](${output.summaryImage}) · [25 m observations](${process.cwd()}/${inputPath}) · [Merged layer](${process.cwd()}/${dir}/out/aerial-read-width.json)\n\n${visual.alignmentFindings.length ? visual.alignmentFindings.map((f) => `- ${f.startM}–${f.endM} m: ${f.finding ?? f.notes ?? f.description} ${f.crops.map((p, i) => `[crop ${i + 1}](${p})`).join(' ')}`).join('\n') : 'No clear >5 m off-pavement departure seen. This is a visual check, not a geolocation survey.'}`,
  );
}
writeFileSync(`${cache}/read-report.md`, table.join('\n') + '\n\n' + details.join('\n\n') + '\n');
console.log(`Merged ${ids.length} courses; report: ${cache}/read-report.md`);
