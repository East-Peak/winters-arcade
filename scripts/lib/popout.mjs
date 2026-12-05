// The rules of the pop-out check as pure functions of what the page reports (window.__wintersDebug.objects()):
// given the objects of a frame (stable id, kind, which model is drawn, the projected screen box in pixels),
// which ones break the rules. Tested in src/render/popout.test.ts.
//   vanished     drawn and on screen one step, hidden the next while its box is still wholly on screen
//   far-but-tall drawn as the far model while taller on screen than its kind's limit
//   flicker      a person, vehicle or building that changes model twice within a few steps

/** The most pixels (on the canvas the page draws) an object may be tall while drawn as a far model, by kind. */
export const FAR_PX = {
  people: 24,
  photo: 24,
  'farm machines': 40,
  feed: 50,
  barriers: 30,
  lamps: 60,
  buildings: 80,
  gantry: 80,
  life: 60,
  // Trees stand as the far model at any distance (only an orchard's first rows have a near one): the limit only
  // catches a far tree that is huge on screen.
  trees: 120,
  // The smooth cattle and mailboxes have a far model; the flat roadside things (signs, posts, ranch gear, the stand,
  // barns, the mast, the water towers, boulders) are one model, so their limits are what the eye may take for a
  // thing of that size standing in plain view, well past what it is.
  cattle: 36,
  mailboxes: 40,
  signs: 70,
  posts: 30,
  ranch: 40,
  stand: 60,
  barns: 90,
  mast: 220,
  tower: 160,
  boulders: 70,
  // A rider is far past 45 m (some 30 px). In a field of more than six only the four to six nearest the camera
  // are drawn in full, and one that is far stays far until it is among the nearest four (so that nobody flickers),
  // so in a tight bunch of twenty the fifth and sixth nearest can be far riders as big as near ones: boxes of up
  // to 160 px were measured on the chase camera (the box is looser than the rider, who is about 125 px). The far
  // rider is the near one's own shapes on its own joints, looked over at that size and in the sharp picture
  // (scripts/rider-lod-sheet.mjs). The limit catches one drawn bigger still: a far rider right under the camera.
  riders: 170,
};

/** The kinds that must never flicker between near and far. */
export const FLICKER_KINDS = ['people', 'photo', 'farm machines', 'buildings', 'cattle', 'riders'];

export const farLimit = (kind) => FAR_PX[kind] ?? 60;

export const pixelHeight = (box) => (box ? box[3] - box[1] : 0);

/** Any of the box is on the screen. */
export const onScreen = (box, screen) =>
  !!box && box[2] > 0 && box[0] < screen.width && box[3] > 0 && box[1] < screen.height;

/** All of the box is on the screen. */
export const inside = (box, screen) =>
  !!box && box[0] >= 0 && box[1] >= 0 && box[2] <= screen.width && box[3] <= screen.height;

const byId = (frame) => new Map(frame.objects.map((o) => [o.id, o]));

export function vanished(prev, cur, screen) {
  const before = byId(prev);
  const out = [];
  for (const o of cur.objects) {
    const was = before.get(o.id);
    if (!was || was.model === 'hidden' || !onScreen(was.box, screen)) continue;
    if (o.model === 'hidden' && inside(o.box, screen)) {
      out.push({
        rule: 'vanished',
        s: cur.s,
        id: o.id,
        kind: o.kind,
        detail: `drawn (${was.model}) at ${prev.s} m, hidden at ${cur.s} m with its ${Math.round(pixelHeight(o.box))} px box wholly on screen`,
      });
    }
  }
  return out;
}

export function farButTall(frame, screen) {
  const out = [];
  for (const o of frame.objects) {
    if (o.model !== 'far' && o.model !== 'distant') continue;
    if (!onScreen(o.box, screen)) continue;
    const px = pixelHeight(o.box);
    if (px > farLimit(o.kind)) {
      out.push({
        rule: 'far-but-tall',
        s: frame.s,
        id: o.id,
        kind: o.kind,
        detail: `the ${o.model} model is ${Math.round(px)} px tall (limit ${farLimit(o.kind)})`,
      });
    }
  }
  return out;
}

export function flickers(frames, window = 6) {
  const out = [];
  const history = new Map(); // id -> [{ i, near, kind }]
  const flagged = new Map(); // id -> the frame index it was last flagged at
  frames.forEach((frame, i) => {
    for (const o of frame.objects) {
      if (!FLICKER_KINDS.includes(o.kind) || o.model === 'hidden') continue;
      const list = history.get(o.id) ?? [];
      list.push({ i, near: o.model === 'near' });
      history.set(o.id, list);
      const recent = list.filter((e) => e.i > i - window);
      let changes = 0;
      for (let k = 1; k < recent.length; k++) if (recent[k].near !== recent[k - 1].near) changes++;
      if (changes >= 2 && i - (flagged.get(o.id) ?? -Infinity) >= window) {
        flagged.set(o.id, i);
        out.push({
          rule: 'flicker',
          s: frame.s,
          id: o.id,
          kind: o.kind,
          detail: `${changes} changes between near and far within ${window} steps`,
        });
      }
    }
  });
  return out;
}

/** Every violation of a ride, in order of s (and rule order within a step). */
export function violations(frames, screen, window = 6) {
  const out = [];
  frames.forEach((frame, i) => {
    if (i > 0) out.push(...vanished(frames[i - 1], frame, screen));
    out.push(...farButTall(frame, screen));
  });
  out.push(...flickers(frames, window));
  return out.sort((a, b) => a.s - b.s);
}

/** What was followed, by kind: how many objects, how many sightings near and far, and the tallest far sighting (px). */
export function summary(frames, screen) {
  const kinds = new Map();
  const ids = new Map();
  for (const frame of frames) {
    for (const o of frame.objects) {
      const k = kinds.get(o.kind) ?? { objects: 0, near: 0, far: 0, hidden: 0, tallestFar: 0 };
      if (!ids.has(o.id)) {
        ids.set(o.id, true);
        k.objects++;
      }
      if (o.model === 'near') k.near++;
      else if (o.model === 'hidden') k.hidden++;
      else {
        k.far++;
        if (onScreen(o.box, screen)) k.tallestFar = Math.max(k.tallestFar, pixelHeight(o.box));
      }
      kinds.set(o.kind, k);
    }
  }
  return kinds;
}
