/** Eye coordinates: phone bar's right/bottom in stage pixels, or four pixels beyond the desktop 60px lane. */
export function refLayout(barRight: number, compact: boolean, barBottom: number) {
  return compact
    ? { left: barRight - 36, top: barBottom - 32, width: 28, height: 28 }
    : { left: 64, top: -12, width: 24, height: 24 };
}
