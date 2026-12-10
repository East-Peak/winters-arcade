import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { sha256 } from '../coursePipeline/manifest.ts';
/** Validate the exact successful request alias before the existing fetcher consumes it.
 * A bad current copy cannot shadow a valid legacy response. No network or writes. */
export function verifiedAerialRead(current: string, legacy: string, key: string) {
  const dirs = [...new Set([current, legacy])].filter(existsSync);
  const request = key.replace(/\.body$/, '');
  const receipts = dirs.flatMap((dir) =>
    readdirSync(dir)
      .filter((n) => n.startsWith(`${request}.`) && n.endsWith('.receipt.json'))
      .map((n) => `${dir}/${n}`),
  );
  let found = false;
  for (const dir of dirs) {
    const path = `${dir}/${key}`;
    if (!existsSync(path)) continue;
    found = true;
    const body = readFileSync(path),
      hash = sha256(body);
    for (const path of receipts) {
      let r;
      try {
        r = JSON.parse(readFileSync(path, 'utf8'));
      } catch {
        continue;
      }
      if (!r || typeof r !== 'object') continue;
      const archived = path.replace(/\.receipt\.json$/, '.body');
      if (
        r.status >= 200 &&
        r.status < 300 &&
        r.bytes === body.length &&
        r.sha256 === hash &&
        typeof r.url === 'string' &&
        sha256(r.url) === request &&
        Number.isFinite(Date.parse(r.retrieved)) &&
        existsSync(archived) &&
        sha256(readFileSync(archived)) === hash
      )
        return body;
    }
  }
  if (found) throw Error(`No matching successful receipt for ${key}`);
  return undefined;
}
export function sheetRecovery(args: string[], hasPrevious: boolean, hasBuilt: boolean) {
  const full = args.includes('--full'),
    maps = args.includes('--maps-only'),
    missing = args.includes('--only-missing');
  if (full && (maps || missing)) throw Error('--full conflicts with recovery options');
  return !full && (missing || ((maps || hasBuilt) && hasPrevious));
}
export function matchingTile(current: string, legacy: string, name: string, hash: string) {
  return [legacy, current]
    .map((dir) => `${dir}/${name}`)
    .find((path) => existsSync(path) && sha256(readFileSync(path)) === hash);
}
