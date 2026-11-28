/**
 * The body layer: one decorative element between the 3D view and every HUD panel. It takes
 * no pointer events and says nothing to a screen reader. What it shows is driven entirely by
 * CSS custom properties (fixed gradients whose opacity changes: no animated gradient geometry,
 * no blur, no backdrop filter), so a frame costs a compositor opacity change and nothing more.
 */

export interface BodyLayerPaint {
  readonly visible: boolean;
  readonly tunnel: number;
  readonly glow: number;
  /** The glow is the launch-pad orange, not gold. */
  readonly padTone: boolean;
  readonly streaks: number;
  /** The heartbeat's red swell, an opacity. */
  readonly swell: number;
  /** The cold swell of a press at empty, an opacity. */
  readonly cold: number;
  /** Reduced motion's still cue on the Legs bar: 1 while it shows. */
  readonly legsCue: number;
}

export interface BodyLayer {
  readonly root: HTMLElement;
  paint(paint: BodyLayerPaint): void;
  /** The game is held under the pause menu: the streaks' CSS animation stands still. */
  setHeld(held: boolean): void;
}

/** Opacity written to the page: three decimals are finer than an eye can tell and spare the style engine. */
const quantize = (x: number): string => (Math.round(x * 1000) / 1000).toString();

/**
 * `cueTarget` is where the Legs-bar cue's custom property goes: the HUD's bars are not inside
 * this layer, so it is set on an ancestor they share (the stage).
 */
export function createBodyLayer(doc: Document = document, cueTarget?: HTMLElement): BodyLayer {
  const root = doc.createElement('div');
  root.className = 'body-layer';
  root.setAttribute('aria-hidden', 'true');
  root.hidden = true;
  // Bottom to top: the glow, its streaks, the tunnel over both (gold inside the red), the heart's swell.
  const parts = ['body-glow', 'body-streaks', 'body-tunnel', 'body-beat', 'body-cold'].map(
    (name) => {
      const part = doc.createElement('div');
      part.className = name;
      return part;
    },
  );
  root.append(...parts);

  const written = new Map<string, string>();
  const set = (name: string, value: string): void => {
    if (written.get(name) === value) return;
    written.set(name, value);
    root.style.setProperty(name, value);
  };

  return {
    root,
    setHeld(held) {
      root.dataset['held'] = held ? '1' : '0';
    },
    paint({ visible, tunnel, glow, padTone, streaks, swell, cold, legsCue }) {
      if (root.hidden === visible) root.hidden = !visible;
      if (!visible) return;
      set('--body-tunnel', quantize(tunnel));
      set('--body-glow', quantize(glow));
      set('--body-streaks', quantize(streaks));
      set('--body-swell', quantize(swell));
      set('--body-cold', quantize(cold));
      const cue = legsCue > 0 ? '1' : '0';
      if (cueTarget && cueTarget.style.getPropertyValue('--body-legs-cue') !== cue)
        cueTarget.style.setProperty('--body-legs-cue', cue);
      const tone = padTone ? 'pad' : 'gold';
      if (root.dataset['tone'] !== tone) root.dataset['tone'] = tone;
      // Streaks that are not showing are not animated either.
      const rush = streaks > 0.001 ? 'on' : 'off';
      if (root.dataset['rush'] !== rush) root.dataset['rush'] = rush;
    },
  };
}
