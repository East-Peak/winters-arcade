import { expect, it } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sha256 } from '../coursePipeline/manifest';
import { verifiedAerialRead, sheetRecovery, matchingTile } from './cache';
it('validates cached body against URL, hash, size, date, successful receipt and archived response', () => {
  const dir = mkdtempSync(join(tmpdir(), 'aerial-receipt-'));
  const current = join(dir, 'current'),
    legacy = join(dir, 'legacy');
  mkdirSync(current);
  mkdirSync(legacy);
  const url =
    'https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer?f=json';
  const key = sha256(url),
    body = Buffer.from('body');
  writeFileSync(`${legacy}/${key}.body`, body);
  expect(() => verifiedAerialRead(current, legacy, `${key}.body`)).toThrow('receipt');
  const receipt = {
    url,
    status: 200,
    sha256: sha256(body),
    bytes: body.length,
    retrieved: '2026-12-10T00:00:00Z',
  };
  writeFileSync(`${legacy}/${key}.1.0.receipt.json`, JSON.stringify(receipt));
  expect(() => verifiedAerialRead(current, legacy, `${key}.body`)).toThrow('receipt');
  writeFileSync(`${legacy}/${key}.1.0.body`, body);
  expect(verifiedAerialRead(current, legacy, `${key}.body`)?.toString()).toBe('body');
  writeFileSync(`${current}/${key}.body`, 'corrupt');
  writeFileSync(`${current}/${key}.2.0.receipt.json`, '{broken');
  expect(verifiedAerialRead(current, legacy, `${key}.body`)?.toString()).toBe('body');
  for (const bad of [
    { ...receipt, status: 502 },
    { ...receipt, bytes: 2 },
    { ...receipt, url: url + 'other' },
    { ...receipt, retrieved: 'bad' },
  ]) {
    writeFileSync(`${legacy}/${key}.1.0.receipt.json`, JSON.stringify(bad));
    expect(() => verifiedAerialRead(current, legacy, `${key}.body`)).toThrow('receipt');
  }
});
it('full sheet replay cannot silently enter recovery mode, or combine conflicting flags', () => {
  expect(sheetRecovery(['--local-built'], true, true)).toBe(true);
  expect(sheetRecovery(['--full'], true, true)).toBe(false);
  expect(() => sheetRecovery(['--full', '--only-missing'], true, true)).toThrow();
  expect(() => sheetRecovery(['--full', '--maps-only'], true, true)).toThrow();
});
it('uses only a hash-matching tile and preserves a valid legacy evidence link', () => {
  const dir = mkdtempSync(join(tmpdir(), 'aerial-tile-'));
  const current = join(dir, 'current'),
    legacy = join(dir, 'legacy');
  mkdirSync(current);
  mkdirSync(legacy);
  writeFileSync(`${current}/tile.tif`, 'bad');
  writeFileSync(`${legacy}/tile.tif`, 'good');
  expect(matchingTile(current, legacy, 'tile.tif', sha256('good'))).toBe(`${legacy}/tile.tif`);
  writeFileSync(`${current}/tile.tif`, 'good');
  writeFileSync(`${legacy}/tile.tif`, 'bad');
  expect(matchingTile(current, legacy, 'tile.tif', sha256('good'))).toBe(`${current}/tile.tif`);
});
