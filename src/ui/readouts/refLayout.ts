/** CSS pixels; barBottom includes the desktop effort row or the phone's top strip. */
export function refLayout(stageWidth: number, compact: boolean, barBottom: number, boxed = false) {
  const width = (compact ? 192 : 248) + (boxed ? 94 : 0);
  return { left: (stageWidth - width) / 2, top: barBottom + 6, width, height: compact ? 56 : 72 };
}
