// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { createRefBubble } from './bubble';
import { REF_YELL_REPEAT } from './copy';

describe("the ref's bubble once the player's race is over", () => {
  it('settle keeps the ref’s last line readable but takes the argument away', () => {
    const bubble = createRefBubble(vi.fn());
    bubble.yell(3);
    bubble.settle();
    expect(bubble.root.hidden).toBe(false);
    expect(bubble.root.querySelector('button')!.hidden).toBe(true);
    expect(bubble.canArgue).toBe(false);
    expect(bubble.argue()).toBe(false);
  });

  it('clicking the hidden argue button does nothing after settle', () => {
    const onArgue = vi.fn();
    const bubble = createRefBubble(onArgue);
    bubble.yell(1);
    bubble.settle();
    bubble.root.querySelector('button')!.click();
    expect(onArgue).not.toHaveBeenCalled();
  });

  it('a bust for a third close call in a minute says why in plain words', () => {
    const bubble = createRefBubble(vi.fn());
    bubble.yell(1, true);
    const said = bubble.root.querySelector('span')!.textContent!;
    expect(said).toBe(REF_YELL_REPEAT);
    expect(said).toMatch(/three/i);
    expect(said).toMatch(/minute/i);
    bubble.yell(1);
    expect(bubble.root.querySelector('span')!.textContent).not.toBe(REF_YELL_REPEAT);
  });

  it('a new yell brings the argue button back', () => {
    const bubble = createRefBubble(vi.fn());
    bubble.yell(1);
    bubble.settle();
    bubble.yell(2);
    expect(bubble.canArgue).toBe(true);
    expect(bubble.root.querySelector('button')!.hidden).toBe(false);
  });
});
