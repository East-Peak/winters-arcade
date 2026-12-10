import { touchLayout } from '../input/touchLayout';
import { expect, it } from 'vitest';
import { LESSONS } from './director';
import { TUTORIAL_COPY as COPY } from '../ui/copy';
import { briefingBox, panelBox, overlaps } from './layout';

it.each([
  [1280, 720],
  [1383, 868],
  [390, 844],
  [320, 568],
])(
  'keeps the card clear of HUD, race panel, minimap, controls and spotlight at %s×%s',
  (width, height) => {
    const phone = width < 600;
    const controls = touchLayout(width, height, { top: 0, left: 0, right: 0, bottom: 0 });
    const controlsTop = phone
      ? Math.min(controls.steer.t, controls.action.t, controls.push.t, controls.ease.t)
      : height;
    const hud = {
      left: phone ? 10 : 340,
      top: phone ? 10 : 24,
      width: phone ? width - 20 : width - 680,
      height: phone ? 106 : 156,
    };
    const sheet = panelBox(width, height, [], controlsTop, hud.top + hud.height);
    const radar = phone
      ? { left: width - 98, top: 122, width: 88, height: Math.max(0, sheet.top - 134) }
      : { left: width - 274, top: 24, width: 256, height: height - 244 };
    const minimap = phone
      ? { left: 0, top: 0, width: 0, height: 0 }
      : { left: 24, top: height - 284, width: 256, height: 264 };
    const target = phone
      ? { left: 20, top: 70, width: 100, height: 30 }
      : { left: 440, top: 135, width: 200, height: 28 };
    const obstacles = [hud, radar, minimap, target];
    const box = panelBox(width, height, obstacles, controlsTop, hud.top + hud.height);
    for (const obstacle of obstacles)
      expect(overlaps({ ...box, height: box.maxHeight }, obstacle)).toBe(false);
    expect(box.left).toBeGreaterThanOrEqual(12);
    expect(box.left + box.width).toBeLessThanOrEqual(width - 12);
    expect(box.top + box.maxHeight).toBeLessThanOrEqual(controlsTop - 12);
    expect(box.maxHeight).toBeGreaterThanOrEqual(phone ? 160 : 180);
    if (!phone) expect(box.top).toBeGreaterThan(height * 0.45);
  },
);
it('moves away from a projected road spotlight instead of painting over it', () => {
  const target = { left: 500, top: 430, width: 120, height: 120 };
  const box = panelBox(1383, 868, [target]);
  expect(overlaps({ ...box, height: box.maxHeight }, target)).toBe(false);
});

it.each([
  [1280, 720],
  [1383, 868],
  [390, 844],
  [320, 568],
])('avoids the moving road spotlight at %s×%s', (width, height) => {
  const controls = touchLayout(width, height, { top: 0, left: 0, right: 0, bottom: 0 });
  const bottom = width < 600 ? Math.min(controls.steer.t, controls.action.t) : height;
  const target = { left: width / 2 - 60, top: height * 0.48, width: 120, height: 120 };
  const box = panelBox(width, height, [target], bottom);
  expect(overlaps({ ...box, height: box.maxHeight }, target)).toBe(false);
});
it('uses the remaining free rectangle when a road spotlight fills the usual small-phone slot', () => {
  const target = { left: 100, top: 180, width: 120, height: 120 };
  const pips = { left: 210, top: 348, width: 88, height: 20 };
  const box = panelBox(320, 568, [target, pips], 312, 116, true);
  expect(overlaps({ ...box, height: box.maxHeight }, target)).toBe(false);
  expect(overlaps({ ...box, height: box.maxHeight }, pips)).toBe(false);
  expect(box.width).toBeGreaterThanOrEqual(280);
  expect(box.maxHeight).toBeGreaterThanOrEqual(120);
});

it.each([
  [1280, 720],
  [1383, 868],
  [390, 844],
  [320, 568],
])(
  'fits a three-line objective and chunky meter clear of the HUD and side panels at %s×%s',
  (width, height) => {
    const phone = width < 600;
    const controls = touchLayout(width, height, { top: 0, left: 0, right: 0, bottom: 0 });
    const controlsTop = phone ? Math.min(controls.action.t, controls.steer.t) : height;
    const hudBottom = phone ? 116 : 180;
    const initial = panelBox(width, height, [], controlsTop, hudBottom, false, true);
    const obstacles = phone
      ? [{ left: width - 98, top: 122, width: 88, height: Math.max(0, initial.top - 134) }]
      : [
          { left: width - 274, top: 24, width: 256, height: height - 244 },
          { left: 24, top: height - 284, width: 256, height: 264 },
        ];
    const box = panelBox(width, height, obstacles, controlsTop, hudBottom, false, true);
    // Three 18px/1.25 lines, 8px gap, 22px meter, 16px padding, 6px border.
    const required = 3 * 18 * 1.25 + 8 + 22 + 16 + 6;
    expect(box.maxHeight).toBeGreaterThanOrEqual(required);
    expect(box.top).toBeGreaterThan(hudBottom);
    expect(box.top + box.maxHeight).toBeLessThan(controlsTop);
    for (const obstacle of obstacles)
      expect(overlaps({ ...box, height: box.maxHeight }, obstacle)).toBe(false);
  },
);

it.each([
  [320, 568],
  [390, 844],
  [430, 932],
  [568, 320],
  [844, 390],
  [932, 430],
])('fits every lesson briefing at %s×%s without shrinking its content', (width, height) => {
  const landscape = width > height;
  const hudBottom = landscape ? 62 : 120;
  const controls = touchLayout(width, height, { top: 0, left: 0, right: 0, bottom: 0 });
  for (const lesson of LESSONS)
    for (const [index, target] of lesson.cards.entries()) {
      const words = COPY.lessons[lesson.goal].cards[index]!;
      const steer = controls.steer;
      const obstacles =
        target === 'steer'
          ? [{ left: steer.l, top: steer.t, width: steer.r - steer.l, height: steer.b - steer.t }]
          : target === 'matches'
            ? [
                {
                  left: (controls.action.l + controls.action.r) / 2 - 44,
                  top: (controls.action.t + controls.action.b) / 2 - 4,
                  width: 88,
                  height: 20,
                },
              ]
            : [];
      if (target === 'road' && lesson.id === 'center-line')
        obstacles.push({ left: width / 2 - 40, top: height * 0.36 - 32, width: 80, height: 64 });
      // Conservative compact-font line budget; production measures the actual DOM at each width.
      const measure = (w: number) =>
        112 +
        Math.ceil(words.text.length / Math.floor((w - 30) / 9)) * 20 +
        Math.ceil(
          (Math.max(words.glyph.keyboard.length, words.glyph.touch.length) * 9) / (w - 30),
        ) *
          34;
      const box = briefingBox(width, height, hudBottom, obstacles, measure);
      expect(box.maxHeight, `${lesson.id}/${index}`).toBeGreaterThanOrEqual(measure(box.width));
      expect(box.top).toBeGreaterThanOrEqual(hudBottom + 12);
      expect(box.top + box.maxHeight).toBeLessThanOrEqual(height - 12);
      for (const obstacle of obstacles)
        expect(overlaps({ ...box, height: box.maxHeight }, obstacle)).toBe(false);
    }
});
it('docks the desktop objective immediately below the HUD', () => {
  expect(panelBox(1280, 720, [], 720, 180, false, true).top).toBe(192);
});
