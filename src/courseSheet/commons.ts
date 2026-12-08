/**
 * Wikimedia Commons photo references. Only the page id, position and license are kept: no title
 * and no author are stored anywhere, and the link goes to the page by id, where the credit lives.
 */
import type { LatLon } from './geo';

const decode = (raw: Uint8Array): Record<string, unknown> => {
  const text = new TextDecoder().decode(raw);
  if (!text.trimStart().startsWith('{'))
    throw new Error('commons answered with something other than JSON');
  const j = JSON.parse(text) as Record<string, unknown>;
  if (j['error'])
    throw new Error(`commons returned an error: ${JSON.stringify(j['error']).slice(0, 120)}`);
  return j;
};

export function commonsGeosearchUrl(p: LatLon): string {
  const q = new URLSearchParams({
    action: 'query',
    list: 'geosearch',
    gsnamespace: '6',
    gsradius: '1000',
    gslimit: '500',
    format: 'json',
    gscoord: `${p.lat.toFixed(5)}|${p.lon.toFixed(5)}`,
  });
  return `https://commons.wikimedia.org/w/api.php?${q.toString()}`;
}

/** [pageid, lat, lon] for each file near the point; an explicit empty list is a valid answer. */
export function reduceGeosearch(raw: Uint8Array): string {
  const list = (decode(raw)['query'] as { geosearch?: unknown } | undefined)?.geosearch;
  if (!Array.isArray(list)) throw new Error('commons geosearch answer has no result list');
  return JSON.stringify(
    list.map((g: { pageid: number; lat: number; lon: number }) => [g.pageid, g.lat, g.lon]),
  );
}

export function commonsInfoUrl(pageIds: readonly number[]): string {
  const q = new URLSearchParams({
    action: 'query',
    prop: 'imageinfo',
    iiprop: 'extmetadata',
    iiextmetadatafilter: 'LicenseShortName',
    format: 'json',
    pageids: pageIds.join('|'),
  });
  return `https://commons.wikimedia.org/w/api.php?${q.toString()}`;
}

/** License short name by page id ('' where the file has none). */
export function reduceImageInfo(raw: Uint8Array): string {
  const pages = (decode(raw)['query'] as { pages?: unknown } | undefined)?.pages;
  if (!pages || typeof pages !== 'object') throw new Error('commons info answer has no pages');
  const out: Record<string, string> = {};
  for (const [id, p] of Object.entries(
    pages as Record<
      string,
      { imageinfo?: { extmetadata?: Record<string, { value?: unknown }> }[] }
    >,
  )) {
    const v = p.imageinfo?.[0]?.extmetadata?.['LicenseShortName']?.value;
    out[id] = typeof v === 'string' ? v.replace(/<[^>]+>/g, '').trim() : '';
  }
  return JSON.stringify(out);
}

export const isFreeLicense = (license: string): boolean =>
  /^(CC|Public domain|PD|GFDL)/i.test(license) || /cc0/i.test(license);

export const commonsPageUrl = (pageId: number): string =>
  `https://commons.wikimedia.org/?curid=${pageId}`;
