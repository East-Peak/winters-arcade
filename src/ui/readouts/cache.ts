/**
 * Write-on-change setters. `update` runs every frame; each setter remembers what it last
 * wrote and touches the DOM only when the value differs (the first call always writes).
 */

/** One Text node per cell, made here at build time; updates only ever set its `data`. */
export function textSetter(node: Node): (value: string) => void {
  const text = document.createTextNode('');
  node.appendChild(text);
  let last: string | null = null;
  return (value) => {
    if (value === last) return;
    last = value;
    text.data = value;
  };
}

/**
 * Text driven by a number: compare a quantised key first and only format when it moves, so a
 * steady frame builds no strings. NaN keys compare equal to themselves.
 */
export function keyedText<T>(
  node: Node,
  key: (value: T) => number,
  format: (value: T) => string,
): (value: T) => void {
  const set = textSetter(node);
  let last = Number.NaN;
  let primed = false;
  return (value) => {
    const k = key(value);
    if (primed && Object.is(k, last)) return;
    primed = true;
    last = k;
    set(format(value));
  };
}

export function flagSetter(node: Element, className: string): (on: boolean) => void {
  let last: boolean | null = null;
  return (on) => {
    if (on === last) return;
    last = on;
    node.classList.toggle(className, on);
  };
}

export function attrSetter(node: Element, name: string): (value: string) => void {
  let last: string | null = null;
  return (value) => {
    if (value === last) return;
    last = value;
    node.setAttribute(name, value);
  };
}

export function hiddenSetter(node: HTMLElement): (hidden: boolean) => void {
  let last: boolean | null = null;
  return (hidden) => {
    if (hidden === last) return;
    last = hidden;
    node.hidden = hidden;
  };
}

/**
 * Moves a full-size pin layer by percentages of its own box, which is the lane's box, so no
 * pixel size is ever needed. Positions are quantised to 0.1% so sub-pixel jitter writes nothing.
 */
export function pinSetter(node: HTMLElement): (xPct: number, yPct: number) => void {
  let lastX = Number.NaN;
  let lastY = Number.NaN;
  return (x, y) => {
    // Compare the quantised numbers first; only a real move builds a string.
    const qx = Math.round(x * 10) / 10;
    const qy = Math.round(y * 10) / 10;
    if (qx === lastX && qy === lastY) return;
    lastX = qx;
    lastY = qy;
    node.style.transform = `translate(${qx}%, ${qy}%)`;
  };
}

/** A CSS custom property holding a number, written only when it changes. */
export function numVarSetter(node: HTMLElement, name: string): (value: number) => void {
  let last = Number.NaN;
  return (value) => {
    if (value === last) return;
    last = value;
    node.style.setProperty(name, String(value));
  };
}

export function colorSetter(node: HTMLElement): (color: string) => void {
  let last: string | null = null;
  return (color) => {
    if (color === last) return;
    last = color;
    node.style.backgroundColor = color;
  };
}

export function orderSetter(node: HTMLElement): (order: number) => void {
  let last: number | null = null;
  return (order) => {
    if (order === last) return;
    last = order;
    node.style.order = String(order);
  };
}
