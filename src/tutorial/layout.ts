import type { SpotlightBox } from '../render/spotlight';
export function overlaps(a: SpotlightBox, b: SpotlightBox): boolean {
  return (
    a.width > 0 &&
    a.height > 0 &&
    b.width > 0 &&
    b.height > 0 &&
    a.left < b.left + b.width &&
    a.left + a.width > b.left &&
    a.top < b.top + b.height &&
    a.top + a.height > b.top
  );
}
/** CSS-pixel placement shared by the actual panel and the viewport geometry tests. */
export function panelBox(
  width: number,
  height: number,
  obstacles: readonly SpotlightBox[] = [],
  controlsTop = height - (width < 600 ? 100 : 0),
  hudBottom = width < 600 ? 116 : 180,
  frozenRoad = false,
  objective = false,
) {
  const phone = width < 600;
  // The road briefing is frozen: its bottom sheet may cover untaught controls,
  // but the HUD (including match pips) and road spotlight remain obstacles.
  const bottom = Math.min(height - 12, (phone && frozenRoad ? height : controlsTop) - 12);
  const top = Math.min(hudBottom + 12, bottom - 72);
  const desiredWidth = Math.min(phone ? width - 24 : 560, width - 24);
  const desiredHeight = Math.min(objective ? 120 : phone ? 340 : 380, bottom - top);
  const preferredTop = phone
    ? bottom - desiredHeight
    : objective
      ? top
      : Math.max(top, Math.min(height * 0.56, bottom - desiredHeight));
  const padded = obstacles
    .filter((b) => b.width > 0 && b.height > 0)
    .map((b) => ({
      left: b.left - 10,
      top: b.top - 10,
      width: b.width + 20,
      height: b.height + 20,
    }));
  for (const h of [desiredHeight, 220, 180, 120, 72].filter((h) => h <= desiredHeight)) {
    for (const w of [desiredWidth, Math.min(400, desiredWidth), Math.min(280, desiredWidth)]) {
      const xs = [
        (width - w) / 2,
        12,
        width - w - 12,
        ...padded.flatMap((b) => [b.left - w, b.left + b.width]),
      ];
      const ys = [
        preferredTop,
        bottom - h,
        top,
        ...padded.flatMap((b) => [b.top - h, b.top + b.height]),
      ];
      for (const y of ys)
        for (const x of xs) {
          const box = { left: x, top: y, width: w, height: h };
          if (
            x >= 12 &&
            x + w <= width - 12 &&
            y >= top &&
            y + h <= bottom &&
            !padded.some((b) => overlaps(box, b))
          )
            return { left: x, top: y, width: w, maxHeight: h };
        }
    }
  }
  // A projected road patch can leave less than the preferred minimum height on a
  // small screen. Keep the card scrollable in the largest free rectangle; never
  // fall back to painting over the element being taught.
  const xs = [12, width - 12, ...padded.flatMap((b) => [b.left, b.left + b.width])]
    .filter((x) => x >= 12 && x <= width - 12)
    .sort((a, b) => a - b);
  const ys = [top, bottom, ...padded.flatMap((b) => [b.top, b.top + b.height])]
    .filter((y) => y >= top && y <= bottom)
    .sort((a, b) => a - b);
  let best = { left: 12, top, width: desiredWidth, maxHeight: 0 };
  for (const left of xs)
    for (const right of xs)
      for (const y of ys)
        for (const foot of ys) {
          const box = {
            left,
            top: y,
            width: Math.min(desiredWidth, right - left),
            height: Math.min(desiredHeight, foot - y),
          };
          if (
            box.width >= Math.min(240, desiredWidth) &&
            box.height > 0 &&
            box.width * box.height > best.width * best.maxHeight &&
            !padded.some((b) => overlaps(box, b))
          )
            best = { left, top: y, width: box.width, maxHeight: box.height };
        }
  return best;
}

/** Fit the complete measured briefing, never a guessed height that clips keycaps. */
export function briefingBox(
  width: number,
  height: number,
  hudBottom: number,
  obstacles: readonly SpotlightBox[],
  measure: (width: number) => number,
) {
  const top = hudBottom + 12;
  const bottom = height - 12;
  const padded = obstacles
    .filter((b) => b.width > 0 && b.height > 0)
    .map((b) => ({
      left: b.left - 10,
      top: b.top - 10,
      width: b.width + 20,
      height: b.height + 20,
    }));
  const widths = [
    ...new Set([
      Math.min(560, width - 24),
      400,
      320,
      280,
      ...padded.flatMap((b) => [b.left - 12, width - 12 - b.left - b.width]),
    ]),
  ]
    .filter((w) => w >= 180 && w <= width - 24)
    .sort((a, b) => b - a);
  for (const w of widths) {
    const h = Math.ceil(measure(w));
    for (const y of [top, bottom - h, ...padded.flatMap((b) => [b.top - h, b.top + b.height])])
      for (const x of [
        (width - w) / 2,
        12,
        width - w - 12,
        ...padded.flatMap((b) => [b.left - w, b.left + b.width]),
      ]) {
        const box = { left: x, top: y, width: w, height: h };
        if (
          x >= 12 &&
          x + w <= width - 12 &&
          y >= top &&
          y + h <= bottom &&
          !padded.some((b) => overlaps(box, b))
        )
          return { left: x, top: y, width: w, maxHeight: h };
      }
  }
  // Accessibility fallback for enlarged text: retain the HUD and a scrollable body.
  return panelBox(width, height, obstacles, height, hudBottom, true);
}
