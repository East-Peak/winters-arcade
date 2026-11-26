// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { createRefBubble } from './bubble';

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

  it('a new yell brings the argue button back', () => {
    const bubble = createRefBubble(vi.fn());
    bubble.yell(1);
    bubble.settle();
    bubble.yell(2);
    expect(bubble.canArgue).toBe(true);
    expect(bubble.root.querySelector('button')!.hidden).toBe(false);
  });
});
