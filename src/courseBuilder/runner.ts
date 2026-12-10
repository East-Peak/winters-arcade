import {
  makeManifest,
  staleStages,
  type Manifest,
  sha256,
  type Stage,
} from '../coursePipeline/manifest.ts';
export interface BuilderStage extends Stage {
  version: string;
  mode: 'automatic' | 'agent-read' | 'owner';
  requirement: string;
  /** Return a blocking requirement; only successful producers may earn a receipt. */
  run(): Promise<string | void>;
}
const contract = (s: BuilderStage): Stage => ({
  ...s,
  versions: { ...s.versions, builder: s.version, execution: s.mode },
});
export interface BuilderManifest extends Manifest {
  blocks?: Record<string, { fingerprint: string; reason: string }>;
}
const fingerprint = (course: string, stage: BuilderStage, read: Read) =>
  sha256(
    JSON.stringify(makeManifest(course, [{ ...contract(stage), dependsOn: [] }], read, false)),
  );
export type Read = (path: string) => string | Uint8Array | undefined;
export interface Row {
  id: string;
  state: 'fresh' | 'stale' | 'blocked';
  reason: string;
  coverage: string;
}
export function orderStages(stages: BuilderStage[]): BuilderStage[] {
  // Reuse the manifest's duplicate/output/dependency/cycle validation.
  makeManifest('validate', stages, () => undefined, false);
  const ordered: BuilderStage[] = [];
  const visit = (s: BuilderStage) => {
    if (ordered.includes(s)) return;
    [...s.dependsOn].sort().forEach((id) => visit(stages.find((s) => s.id === id)!));
    ordered.push(s);
  };
  [...stages].sort((a, b) => a.id.localeCompare(b.id)).forEach(visit);
  return ordered;
}
interface Selection {
  stage?: string;
  from?: string;
}
export function selectStages(stages: BuilderStage[], options: Selection): Set<string> {
  const ordered = orderStages(stages);
  if (options.stage && options.from) throw Error('--stage and --from are mutually exclusive');
  const target = options.stage ?? options.from;
  if (target && !stages.some((s) => s.id === target)) throw Error(`unknown stage: ${target}`);
  const chosen = new Set<string>();
  const ancestors = (id: string) => {
    stages.find((s) => s.id === id)!.dependsOn.forEach(ancestors);
    chosen.add(id);
  };
  if (options.stage) ancestors(options.stage);
  else
    for (const s of ordered)
      if (!options.from || s.id === options.from || s.dependsOn.some((id) => chosen.has(id)))
        chosen.add(s.id);
  return chosen;
}
export function statusRows(
  course: string,
  stages: BuilderStage[],
  manifest: BuilderManifest | undefined,
  read: Read,
): Row[] {
  if (manifest && manifest.course !== course) throw Error('manifest course mismatch');
  const stale = new Map(
    staleStages(manifest, stages.map(contract), read).map((s) => [s.id, s.reasons]),
  );
  return orderStages(stages).map((s) => {
    const reasons = stale.get(s.id) ?? [];
    const previousBlock = manifest?.blocks?.[s.id];
    const currentBlock =
      previousBlock?.fingerprint === fingerprint(course, s, read)
        ? previousBlock.reason
        : undefined;
    const blocked =
      Boolean(currentBlock) ||
      s.mode !== 'automatic' ||
      reasons.some((r) => r.includes('input missing:') || r.startsWith('upstream stale:'));
    return {
      id: s.id,
      state: !reasons.length ? 'fresh' : blocked ? 'blocked' : 'stale',
      reason: currentBlock ?? reasons.join('; '),
      coverage: `${s.inputs.filter((p) => read(p) !== undefined).length}/${s.inputs.length} inputs`,
    };
  });
}
interface Options extends Selection {
  dryRun?: boolean;
  writeBrief(stage: BuilderStage, reason: string): void;
  save(manifest: BuilderManifest): void;
}
export async function execute(
  course: string,
  stages: BuilderStage[],
  saved: BuilderManifest | undefined,
  read: Read,
  options: Options,
) {
  const selected = selectStages(stages, options);
  let manifest: BuilderManifest = saved ?? { schema: 1, course, stages: {} };
  const blocked = new Map<string, string>();
  for (const s of orderStages(stages)) {
    const rows = statusRows(course, stages, manifest, read);
    const row = rows.find((r) => r.id === s.id)!;
    if (!selected.has(s.id) || row.state === 'fresh' || options.dryRun) continue;
    if (row.state === 'blocked' && row.reason.startsWith('Candidate differs;')) {
      blocked.set(s.id, row.reason);
      continue;
    }
    const upstream = s.dependsOn.filter(
      (id) => blocked.has(id) || rows.find((r) => r.id === id)?.state !== 'fresh',
    );
    if (upstream.length) {
      blocked.set(s.id, `requires fresh: ${upstream.join(', ')}`);
      continue;
    }
    const missing = s.inputs.filter((p) => read(p) === undefined);
    let reason = missing.length
      ? `Supply ${missing.join(', ')}`
      : s.mode !== 'automatic'
        ? s.requirement
        : '';
    if (!reason) {
      try {
        reason = (await s.run()) ?? '';
        if (!reason) {
          const receipt = makeManifest(course, [{ ...contract(s), dependsOn: [] }], read).stages[
            s.id
          ]!;
          receipt.dependsOn = [...s.dependsOn].sort();
          manifest = { ...manifest, stages: { ...manifest.stages, [s.id]: receipt } };
          const blocks = { ...manifest.blocks };
          delete blocks[s.id];
          manifest = { ...manifest, blocks };
          options.save(manifest);
        }
      } catch (error) {
        reason = `Failed: ${String(error)}`;
      }
    }
    if (reason) {
      blocked.set(s.id, reason);
      manifest = {
        ...manifest,
        blocks: {
          ...manifest.blocks,
          [s.id]: { fingerprint: fingerprint(course, s, read), reason },
        },
      };
      options.save(manifest);
      options.writeBrief(s, reason);
    }
  }
  const rows = statusRows(course, stages, manifest, read).map((r) =>
    blocked.has(r.id) ? { ...r, state: 'blocked' as const, reason: blocked.get(r.id)! } : r,
  );
  return { manifest, rows };
}
