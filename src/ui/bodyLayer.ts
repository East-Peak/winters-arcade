/**
 * The body layer: one decorative element between the 3D view and every HUD panel. It takes
 * no pointer events and says nothing to a screen reader. What it shows is driven entirely by
 * CSS custom properties (fixed gradients whose opacity changes: no animated gradient geometry,
 * no blur, no backdrop filter), so a frame costs a compositor opacity change and nothing more.
 */

export interface BodyLayerPaint {
  readonly visible: boolean;
  readonly tunnel: number;
}

export interface BodyLayer {
  readonly root: HTMLElement;
  paint(paint: BodyLayerPaint): void;
}

/** Opacity written to the page: three decimals are finer than an eye can tell and spare the style engine. */
const quantize = (x: number): string => (Math.round(x * 1000) / 1000).toString();

export function createBodyLayer(doc: Document = document): BodyLayer {
  const root = doc.createElement('div');
  root.className = 'body-layer';
  root.setAttribute('aria-hidden', 'true');
  root.hidden = true;
  const tunnel = doc.createElement('div');
  tunnel.className = 'body-tunnel';
  root.append(tunnel);

  const written = new Map<string, string>();
  const set = (name: string, value: string): void => {
    if (written.get(name) === value) return;
    written.set(name, value);
    root.style.setProperty(name, value);
  };

  return {
    root,
    paint({ visible, tunnel: strength }) {
      if (root.hidden === visible) root.hidden = !visible;
      if (!visible) return;
      set('--body-tunnel', quantize(strength));
    },
  };
}
