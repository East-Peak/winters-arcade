import { describe, expect, it } from 'vitest';
import { decodePalettedTiff } from './tiff';

/** A minimal uncompressed 8-bit palette TIFF, as the map service writes them. */
function buildTiff(
  width: number,
  height: number,
  pixels: number[],
  palette: [number, number, number][],
  le = false,
): Uint8Array {
  const entries = 9;
  const ifdSize = 2 + entries * 12 + 4;
  const mapOffset = 8 + ifdSize;
  const dataOffset = mapOffset + 768 * 2;
  const buf = new ArrayBuffer(dataOffset + pixels.length);
  const v = new DataView(buf);
  const w16 = (o: number, x: number): void => v.setUint16(o, x, le);
  const w32 = (o: number, x: number): void => v.setUint32(o, x, le);
  v.setUint8(0, le ? 0x49 : 0x4d);
  v.setUint8(1, le ? 0x49 : 0x4d);
  w16(2, 42);
  w32(4, 8);
  w16(8, entries);
  const tags: [number, number, number, number][] = [
    [256, 3, 1, width],
    [257, 3, 1, height],
    [258, 3, 1, 8],
    [259, 3, 1, 1],
    [262, 3, 1, 3],
    [273, 4, 1, dataOffset],
    [278, 3, 1, height],
    [279, 4, 1, pixels.length],
    [320, 3, 768, mapOffset],
  ];
  tags.forEach(([tag, type, count, value], i) => {
    const o = 10 + i * 12;
    w16(o, tag);
    w16(o + 2, type);
    w32(o + 4, count);
    if (type === 3 && count === 1) w16(o + 8, value);
    else w32(o + 8, value);
  });
  palette.forEach(([r, g, b], i) => {
    w16(mapOffset + i * 2, r * 257);
    w16(mapOffset + 512 + i * 2, g * 257);
    w16(mapOffset + 1024 + i * 2, b * 257);
  });
  pixels.forEach((p, i) => v.setUint8(dataOffset + i, p));
  return new Uint8Array(buf);
}

/** Rewrites one field of one directory entry in a big-endian file built by buildTiff. */
function patch(
  bytes: Uint8Array,
  tag: number,
  field: { type?: number; count?: number; value?: number },
): Uint8Array {
  const out = bytes.slice();
  const v = new DataView(out.buffer);
  const n = v.getUint16(8, false);
  for (let i = 0; i < n; i++) {
    const o = 10 + i * 12;
    if (v.getUint16(o, false) !== tag) continue;
    if (field.type !== undefined) v.setUint16(o + 2, field.type, false);
    if (field.count !== undefined) v.setUint32(o + 4, field.count, false);
    if (field.value !== undefined) {
      if (v.getUint16(o + 2, false) === 3 && v.getUint32(o + 4, false) === 1)
        v.setUint16(o + 8, field.value, false);
      else v.setUint32(o + 8, field.value, false);
    }
    return out;
  }
  throw new Error(`no tag ${tag}`);
}

describe('palette TIFF decoding', () => {
  const palette: [number, number, number][] = [
    [255, 255, 255],
    [10, 20, 30],
    [40, 50, 60],
  ];
  it('reads size, pixels and palette colors (big endian)', () => {
    const t = decodePalettedTiff(buildTiff(3, 2, [0, 1, 2, 2, 1, 0], palette));
    expect(t.width).toBe(3);
    expect(t.height).toBe(2);
    expect([...t.pixels]).toEqual([0, 1, 2, 2, 1, 0]);
    expect(t.palette[1]).toEqual([10, 20, 30]);
    expect(t.palette[2]).toEqual([40, 50, 60]);
  });
  it('reads little endian too', () => {
    const t = decodePalettedTiff(buildTiff(2, 2, [1, 2, 0, 1], palette, true));
    expect([...t.pixels]).toEqual([1, 2, 0, 1]);
  });
  it('rejects what it cannot read', () => {
    expect(() => decodePalettedTiff(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]))).toThrow(/tiff/i);
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0]);
    expect(() => decodePalettedTiff(png)).toThrow(/tiff/i);
  });
});

describe('a TIFF that is not what we asked for is refused, never zero-filled', () => {
  const palette: [number, number, number][] = [
    [255, 255, 255],
    [10, 20, 30],
  ];
  const good = buildTiff(3, 2, [0, 1, 1, 1, 0, 0], palette);
  it('accepts the size it was asked for', () => {
    expect(decodePalettedTiff(good, { width: 3, height: 2 }).pixels).toHaveLength(6);
  });
  it('refuses another size than the request named', () => {
    expect(() => decodePalettedTiff(good, { width: 4, height: 2 })).toThrow(/3x2/);
  });
  it('refuses a file cut short', () => {
    expect(() => decodePalettedTiff(good.slice(0, good.length - 2))).toThrow();
  });
  it('refuses dimensions too big to allocate', () => {
    const huge = patch(patch(good, 256, { value: 60000 }), 257, { value: 60000 });
    expect(() => decodePalettedTiff(huge)).toThrow(/large/i);
  });
  it('refuses strips that point outside the file or hold too few bytes', () => {
    expect(() => decodePalettedTiff(patch(good, 273, { value: good.length + 10 }))).toThrow();
    expect(() => decodePalettedTiff(patch(good, 279, { value: 3 }))).toThrow();
  });
  it('refuses a color map of the wrong length and unknown tag types', () => {
    expect(() => decodePalettedTiff(patch(good, 320, { count: 300 }))).toThrow(/color map/i);
    expect(() => decodePalettedTiff(patch(good, 256, { type: 99 }))).toThrow(/type/i);
  });
  it('refuses a directory that runs past the end of the file', () => {
    const v = good.slice();
    new DataView(v.buffer).setUint32(4, v.length - 4, false);
    expect(() => decodePalettedTiff(v)).toThrow();
  });
});
