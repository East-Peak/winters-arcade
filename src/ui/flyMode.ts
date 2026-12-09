import {
  describeFly,
  locate,
  overRoad,
  shotName,
  stepFly,
  turnFly,
  type FlyPose,
} from '../render/fly';
import { parsePicture } from '../render/picture';
import type { Track } from '../track';

/**
 * The page side of the fly camera (`?fly`, or `?fly=2340` to start at that lap distance): reads the
 * keys and the mouse, keeps them from the game, draws the readout that says where the camera is, and
 * saves a screenshot named after the place. A look-over tool, not part of the game: no title, no HUD.
 */
export interface FlyMode {
  /** The race stands still while this is true (R toggles it). */
  held(): boolean;
  /** One frame: the keys move the camera, the readout says where it is. */
  frame(now: number, track: Track, course: string): FlyPose;
  /** Straight after the frame was drawn: saves the picture if a screenshot was asked for. */
  afterRender(view: HTMLCanvasElement): void;
}

const HELP =
  'WASD fly · drag look · E/Q up/down · Shift fast · ↑/↓ 50 m along the road · [ ] 500 m · G go to · R race on/off · P screenshot · H hide · L courses · 1-4 picture (today, smooth, sharp, sharp + smoothed edges)';

/** Key to the axis it pushes and which way. */
const AXES: Record<string, readonly ['forward' | 'right' | 'up', 1 | -1]> = {
  w: ['forward', 1],
  s: ['forward', -1],
  d: ['right', 1],
  a: ['right', -1],
  e: ['up', 1],
  ' ': ['up', 1],
  q: ['up', -1],
  c: ['up', -1],
};
const JUMPS: Record<string, number> = { arrowup: 50, arrowdown: -50, ']': 500, '[': -500 };
/** Keys 1 to 4 reload the page on that picture (edge smoothing is fixed when the page starts), at the same place. */
const PICTURE_KEYS: Record<string, string> = { '1': 'a', '2': 'b', '3': 'c', '4': 'd' };

export function createFlyMode(
  win: Window,
  stage: HTMLElement,
  startAt: number,
  courseIds: readonly string[] = [],
): FlyMode {
  const doc = win.document;
  stage.classList.add('fly');

  const root = doc.createElement('div');
  root.className = 'fly-readout';
  const where = doc.createElement('div');
  where.className = 'fly-where';
  const help = doc.createElement('div');
  help.className = 'fly-help';
  help.textContent = HELP;
  const goTo = doc.createElement('input');
  goTo.className = 'fly-goto';
  goTo.type = 'text';
  goTo.inputMode = 'numeric';
  goTo.placeholder = 'go to m';
  goTo.setAttribute('aria-label', 'Go to lap distance, meters');
  const toggle = doc.createElement('button');
  toggle.className = 'fly-course-toggle';
  toggle.textContent = 'Courses (L)';
  const list = doc.createElement('nav');
  list.className = 'fly-courses';
  list.setAttribute('aria-label', 'Inspectable courses');
  list.hidden = true;
  const toggleList = () => {
    list.hidden = !list.hidden;
    toggle.setAttribute('aria-expanded', String(!list.hidden));
  };
  toggle.setAttribute('aria-expanded', 'false');
  toggle.addEventListener('click', toggleList);
  for (const id of courseIds) {
    const link = doc.createElement('a');
    const url = new URL(win.location.href);
    url.searchParams.set('fly', '');
    url.searchParams.set('course', id);
    url.searchParams.delete('laps');
    link.href = url.toString();
    link.textContent = id;
    list.append(link);
  }
  root.append(where, goTo, toggle, list, help);
  doc.body.append(root);

  const down = new Set<string>();
  let pose: FlyPose | null = null;
  let jump = 0;
  let target: number | null = startAt;
  let raceHeld = true;
  let wantShot = false;
  let last: number | null = null;
  let label = '';
  let name = 'fly.png';
  let lastS = startAt;
  // The picture the page really drew: the one asked for, else the default.
  const pictureId = parsePicture(new URL(win.location.href).searchParams).id;

  const typing = (event: Event): boolean => event.target === goTo;

  // Capture, and no further: the game behind must not steer, start, pause or wake its music.
  win.addEventListener(
    'keydown',
    (event) => {
      event.stopImmediatePropagation();
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const key = event.key.toLowerCase();
      if (typing(event)) {
        if (key === 'enter') {
          const s = Number(goTo.value.replace(/[^0-9.]/g, ''));
          if (goTo.value.trim() !== '' && Number.isFinite(s)) target = s;
          goTo.value = '';
          goTo.blur();
        } else if (key === 'escape') goTo.blur();
        return;
      }
      // Let the browser focus and activate the inspector's links and button.
      if (
        key === 'tab' ||
        ((key === 'enter' || key === ' ') &&
          event.target instanceof Element &&
          event.target.closest('a,button') &&
          root.contains(event.target))
      )
        return;
      event.preventDefault();
      if (key in AXES || key === 'shift') down.add(key);
      else if (key in JUMPS) jump += JUMPS[key]!;
      else if (key === 'r') raceHeld = !raceHeld;
      else if (key === 'p') wantShot = true;
      else if (key === 'h') root.classList.toggle('hidden');
      else if (key === 'l') toggleList();
      else if (key === 'g') goTo.focus();
      else if (key in PICTURE_KEYS) {
        const url = new URL(win.location.href);
        url.searchParams.set('picture', PICTURE_KEYS[key]!);
        url.searchParams.set('fly', String(Math.round(lastS)));
        win.location.assign(url.toString());
      }
    },
    true,
  );
  win.addEventListener(
    'keyup',
    (event) => {
      event.stopImmediatePropagation();
      down.delete(event.key.toLowerCase());
    },
    true,
  );
  win.addEventListener('blur', () => down.clear());

  let dragging = false;
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'] as const) {
    win.addEventListener(
      type,
      (event) => {
        if (event.target instanceof Node && root.contains(event.target)) return;
        event.stopImmediatePropagation();
        if (type === 'pointerdown') dragging = true;
        else if (type === 'pointermove') {
          if (dragging && pose) pose = turnFly(pose, event.movementX, event.movementY);
        } else dragging = false;
      },
      true,
    );
  }

  const axis = (which: 'forward' | 'right' | 'up'): number => {
    let sum = 0;
    for (const key of down) {
      const hit = AXES[key];
      if (hit && hit[0] === which) sum += hit[1];
    }
    return Math.max(-1, Math.min(1, sum));
  };

  return {
    held: () => raceHeld,
    frame(now, track, course) {
      const dt = last === null ? 0 : Math.min(0.1, (now - last) / 1000);
      last = now;
      if (jump !== 0 && pose) {
        target = locate(track, pose.x, pose.z).s + jump;
        jump = 0;
      }
      if (target !== null || !pose) {
        pose = overRoad(track, target ?? 0);
        target = null;
      }
      pose = stepFly(
        pose,
        {
          forward: axis('forward'),
          right: axis('right'),
          up: axis('up'),
          fast: down.has('shift'),
        },
        dt,
      );
      const spot = locate(track, pose.x, pose.z);
      // A reload on another picture comes back a little short of here, as `overRoad` stands back 12 m.
      lastS = spot.s + 12;
      const road = overRoad(track, spot.s, 0);
      label = `${track.course.labels.choice.name} · ${describeFly(course, spot, pose.y - road.y)}`;
      name = shotName(course, spot).replace('.png', `-${pictureId}.png`);
      const text = `${label} · picture ${pictureId}${raceHeld ? '' : ' · race running'}`;
      if (where.textContent !== text) where.textContent = text;
      return pose;
    },
    afterRender(view) {
      if (!wantShot) return;
      wantShot = false;
      // Twice the game's own pixels, unsmoothed, with the place written along the bottom.
      const shot = doc.createElement('canvas');
      const strip = 28;
      shot.width = view.width * 2;
      shot.height = view.height * 2 + strip;
      const ctx = shot.getContext('2d');
      if (!ctx) return;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(view, 0, 0, shot.width, view.height * 2);
      ctx.fillStyle = '#14141a';
      ctx.fillRect(0, view.height * 2, shot.width, strip);
      ctx.fillStyle = '#f4f1e8';
      ctx.font = '16px ui-monospace, Menlo, monospace';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, 10, view.height * 2 + strip / 2);
      const link = doc.createElement('a');
      link.download = name;
      link.href = shot.toDataURL('image/png');
      link.click();
    },
  };
}
