import { expect, it } from 'vitest';
import { requestedDistSize } from '../scripts/lib/size.mjs';

it('counts every locally requested file, including boot-time dynamic imports, once', () => {
  const rows = [
    { file: 'index.html', gz: 10 },
    { file: 'assets/main.js', gz: 100 },
    { file: 'assets/lazy.js', gz: 500 },
  ];
  expect(
    requestedDistSize(
      rows,
      [
        'http://localhost:4173/',
        'http://localhost:4173/assets/main.js',
        'http://localhost:4173/assets/main.js?v=1',
        'https://fonts.example/font.woff2',
      ],
      'http://localhost:4173',
    ),
  ).toEqual({ total: 110, files: ['index.html', 'assets/main.js'] });
  expect(
    requestedDistSize(rows, ['http://localhost:4173/assets/lazy.js'], 'http://localhost:4173')
      .total,
  ).toBe(500);
});
it('fails closed on an unaccounted local download', () => {
  expect(() =>
    requestedDistSize([], ['http://localhost:4173/assets/missing.js'], 'http://localhost:4173'),
  ).toThrow(/missing/);
});

it('does not mistake generated same-origin audio blobs for downloaded dist files', () => {
  expect(
    requestedDistSize(
      [],
      ['blob:http://localhost:4173/generated-audio', 'data:text/javascript,export default 1'],
      'http://localhost:4173',
    ),
  ).toEqual({ total: 0, files: [] });
});

it('accounts for the preview server analytics response instead of assuming it is a dist file', async () => {
  const { serverResponseSize } = await import('../scripts/lib/size.mjs');
  const response = {
    url: () => 'http://localhost:4173/_vercel/insights/script.js',
    status: () => 200,
    body: async () => Buffer.from(''),
  };
  expect(await serverResponseSize(response, 'http://localhost:4173')).toEqual({
    file: '_vercel/insights/script.js',
    gz: 20,
  });
  expect(
    await serverResponseSize(
      { ...response, url: () => 'http://localhost:4173/assets/unknown.js' },
      'http://localhost:4173',
    ),
  ).toBeNull();
  await expect(
    serverResponseSize({ ...response, status: () => 404 }, 'http://localhost:4173'),
  ).rejects.toThrow(/404/);
});
