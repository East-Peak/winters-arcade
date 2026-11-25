/**
 * Write-on-change setters. `update` runs every frame; each setter remembers what it last
 * wrote and touches the DOM only when the value differs (the first call always writes).
 */

export function textSetter(node: Node): (value: string) => void {
  let last: string | null = null;
  return (value) => {
    if (value === last) return;
    last = value;
    node.textContent = value;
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
  let last = '';
  return (x, y) => {
    const next = `translate(${Math.round(x * 10) / 10}%, ${Math.round(y * 10) / 10}%)`;
    if (next === last) return;
    last = next;
    node.style.transform = next;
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
