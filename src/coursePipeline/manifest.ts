import { createHash } from 'node:crypto';
export interface Stage {
  id: string;
  inputs: string[];
  outputs: string[];
  versions: Record<string, string>;
  dependsOn: string[];
}
type Receipt = Omit<Stage, 'id' | 'inputs' | 'outputs'> & {
  verified: boolean;
  inputs: Record<string, string>;
  outputs: Record<string, string>;
};
export interface Manifest {
  schema: 1;
  course: string;
  stages: Record<string, Receipt>;
}
type Read = (path: string) => string | Uint8Array | undefined;
export const sha256 = (bytes: string | Uint8Array) =>
  createHash('sha256').update(bytes).digest('hex');
const sorted = <T>(r: Record<string, T>) =>
  Object.fromEntries(Object.entries(r).sort(([a], [b]) => a.localeCompare(b)));
function order(stages: Stage[]): Stage[] {
  const byId = new Map(stages.map((s) => [s.id, s]));
  const outputs = stages.flatMap((s) => s.outputs);
  if (byId.size !== stages.length || new Set(outputs).size !== outputs.length)
    throw new Error('duplicate stage/output');
  const done = new Set<string>(),
    visiting = new Set<string>(),
    result: Stage[] = [];
  const visit = (id: string) => {
    if (done.has(id)) return;
    const s = byId.get(id);
    if (!s || visiting.has(id)) throw new Error(`missing/cyclic dependency: ${id}`);
    visiting.add(id);
    [...s.dependsOn].sort().forEach(visit);
    visiting.delete(id);
    done.add(id);
    result.push(s);
  };
  [...byId.keys()].sort().forEach(visit);
  return result;
}
export function makeManifest(
  course: string,
  stages: Stage[],
  read: Read,
  verified = true,
): Manifest {
  const hashes = (paths: string[]) =>
    Object.fromEntries(
      [...paths].sort().map((path) => {
        const bytes = read(path);
        if (bytes === undefined && verified) throw new Error(`missing input/output: ${path}`);
        return [path, bytes === undefined ? 'missing' : sha256(bytes)];
      }),
    );
  return {
    schema: 1,
    course,
    stages: sorted(
      Object.fromEntries(
        order(stages).map((s) => [
          s.id,
          {
            verified,
            inputs: hashes(s.inputs),
            outputs: hashes(s.outputs),
            versions: sorted(s.versions),
            dependsOn: [...s.dependsOn].sort(),
          },
        ]),
      ),
    ),
  };
}
/** Read-only and fail-closed: deleting a source/output never makes a receipt current. */
export function staleStages(manifest: Manifest | undefined, stages: Stage[], read: Read) {
  const stale: { id: string; reasons: string[] }[] = [];
  for (const s of order(stages)) {
    const before = manifest?.schema === 1 ? manifest.stages[s.id] : undefined;
    const reasons: string[] = [];
    if (!before) reasons.push('missing receipt');
    else if (!before.verified) reasons.push('regeneration not attested');
    for (const [kind, paths] of [
      ['input', s.inputs],
      ['output', s.outputs],
    ] as const) {
      const previous = before?.[kind === 'input' ? 'inputs' : 'outputs'];
      for (const path of [...paths].sort()) {
        const bytes = read(path);
        if (bytes === undefined) reasons.push(`${kind} missing: ${path}`);
        else if (previous && previous[path] !== sha256(bytes))
          reasons.push(`${kind} changed: ${path}`);
      }
      if (previous && Object.keys(previous).some((p) => !paths.includes(p)))
        reasons.push(`${kind} contract changed`);
    }
    if (before && JSON.stringify(sorted(before.versions)) !== JSON.stringify(sorted(s.versions)))
      reasons.push('versions changed');
    if (
      before &&
      JSON.stringify([...before.dependsOn].sort()) !== JSON.stringify([...s.dependsOn].sort())
    )
      reasons.push('dependencies changed');
    for (const id of [...s.dependsOn].sort())
      if (stale.some((r) => r.id === id)) reasons.push(`upstream stale: ${id}`);
    if (reasons.length) stale.push({ id: s.id, reasons });
  }
  return stale;
}
