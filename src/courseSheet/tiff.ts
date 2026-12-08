/**
 * Just enough TIFF to read the 8-bit palette images the land-cover map service writes:
 * uncompressed, one sample per pixel, one or more strips, with a color map. The bytes come from
 * the network, so every offset, count and size is checked and anything off throws; a short or
 * damaged file is never padded with zeros.
 */
export interface PalettedImage {
  readonly width: number;
  readonly height: number;
  /** One palette index per pixel, rows from the top. */
  readonly pixels: Uint8Array;
  /** 8-bit [r, g, b] for each palette index. */
  readonly palette: readonly (readonly [number, number, number])[];
}

/** No grid the sheet asks for comes near this many pixels. */
export const MAX_PIXELS = 1_000_000;
const MAX_ENTRIES = 64;
const TYPE_SIZE: Readonly<Record<number, number>> = { 3: 2, 4: 4 };

export function decodePalettedTiff(
  bytes: Uint8Array,
  expect?: { width: number; height: number },
): PalettedImage {
  const fail = (why: string): never => {
    throw new Error(`tiff: ${why}`);
  };
  if (bytes.length < 16) fail('file too short');
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const order = String.fromCharCode(bytes[0] as number, bytes[1] as number);
  if (order !== 'MM' && order !== 'II') fail('not a TIFF file');
  const le = order === 'II';
  if (v.getUint16(2, le) !== 42) fail('bad magic number');
  const within = (at: number, len: number): boolean =>
    at >= 0 && len >= 0 && at + len <= bytes.length;

  const ifd = v.getUint32(4, le);
  if (!within(ifd, 2)) fail('directory outside the file');
  const entries = v.getUint16(ifd, le);
  if (entries === 0 || entries > MAX_ENTRIES || !within(ifd + 2, entries * 12)) {
    fail('directory outside the file');
  }
  const tags = new Map<number, { type: number; count: number; at: number }>();
  for (let i = 0; i < entries; i++) {
    const o = ifd + 2 + i * 12;
    const type = v.getUint16(o + 2, le);
    if (TYPE_SIZE[type] === undefined && ![1, 2, 5, 12].includes(type))
      fail(`unknown tag type ${type}`);
    tags.set(v.getUint16(o, le), { type, count: v.getUint32(o + 4, le), at: o + 8 });
  }
  /** Values of a SHORT or LONG tag; a value that does not fit in four bytes lives at an offset. */
  const values = (tag: number, maxCount: number): number[] => {
    const t = tags.get(tag);
    if (!t) return [];
    const size = TYPE_SIZE[t.type];
    if (size === undefined) return fail(`tag ${tag} has type ${t.type}, expected a number`);
    if (t.count > maxCount) return fail(`tag ${tag} has ${t.count} values`);
    const start = t.count * size <= 4 ? t.at : v.getUint32(t.at, le);
    if (!within(start, t.count * size)) return fail(`tag ${tag} values outside the file`);
    return Array.from({ length: t.count }, (_, i) =>
      size === 2 ? v.getUint16(start + i * 2, le) : v.getUint32(start + i * 4, le),
    );
  };
  const one = (tag: number): number => {
    const got = values(tag, 1);
    return got.length === 1 ? (got[0] as number) : fail(`missing tag ${tag}`);
  };

  const width = one(256);
  const height = one(257);
  if (width < 1 || height < 1) fail('empty image');
  if (width * height > MAX_PIXELS) fail(`image too large (${width}x${height})`);
  if (expect && (width !== expect.width || height !== expect.height)) {
    fail(`image is ${width}x${height}, expected ${expect.width}x${expect.height}`);
  }
  if (one(258) !== 8 || one(259) !== 1 || one(262) !== 3) {
    fail('only uncompressed 8-bit palette images are supported');
  }
  const rowsPerStrip = tags.has(278) ? one(278) : height;
  if (rowsPerStrip < 1) fail('bad rows per strip');
  const strips = Math.ceil(height / rowsPerStrip);
  const offsets = values(273, strips);
  const counts = values(279, strips);
  if (offsets.length !== strips || counts.length !== strips)
    fail('strip tables do not match the size');
  const pixels = new Uint8Array(width * height);
  let at = 0;
  offsets.forEach((o, i) => {
    const rows = Math.min(rowsPerStrip, height - i * rowsPerStrip);
    const need = rows * width;
    if ((counts[i] as number) < need) fail('strip holds too few bytes');
    if (!within(o, need)) fail('strip outside the file');
    pixels.set(bytes.subarray(o, o + need), at);
    at += need;
  });

  const map = values(320, 768);
  if (map.length !== 768) fail('color map is not 3 x 256 entries');
  const palette = Array.from(
    { length: 256 },
    (_, i) =>
      [
        Math.round((map[i] as number) / 257),
        Math.round((map[256 + i] as number) / 257),
        Math.round((map[512 + i] as number) / 257),
      ] as const,
  );
  return { width, height, pixels, palette };
}
