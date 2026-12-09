// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createFlyMode } from './flyMode';
import { loadTrack } from '../track';

it('shows course identity, supports jumps, and offers touch and keyboard course links only in fly mode', () => {
  expect(document.querySelector('.fly-courses')).toBeNull();
  const stage = document.createElement('div');
  const fly = createFlyMode(window, stage, 0, ['winters', 'crit']);
  const track = loadTrack('winters');
  fly.frame(0, track, 'winters');
  expect(document.querySelector('.fly-where')!.textContent).toContain(
    track.course.labels.choice.name,
  );
  expect(document.querySelector('.fly-where')!.textContent).toContain('winters');
  const list = document.querySelector<HTMLElement>('.fly-courses')!;
  expect(list.hidden).toBe(true);
  const toggle = document.querySelector<HTMLButtonElement>('.fly-course-toggle')!;
  toggle.click();
  expect(list.hidden).toBe(false);
  const links = [...list.querySelectorAll('a')];
  expect(links.map((a) => a.textContent)).toEqual(['winters', 'crit']);
  for (const link of links) {
    const params = new URL(link.href).searchParams;
    expect(params.has('fly')).toBe(true);
    expect(params.get('course')).toBe(link.textContent);
  }
  const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
  links[0]!.dispatchEvent(enter);
  expect(enter.defaultPrevented).toBe(false);
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'L' }));
  expect(list.hidden).toBe(true);
  const before = document.querySelector('.fly-where')!.textContent;
  window.dispatchEvent(new KeyboardEvent('keydown', { key: ']' }));
  fly.frame(16, track, 'winters');
  expect(document.querySelector('.fly-where')!.textContent).not.toBe(before);
  window.dispatchEvent(new KeyboardEvent('keydown', { key: '[' }));
  fly.frame(32, track, 'winters');
  expect(document.querySelector('.fly-help')!.textContent).toContain('L courses');
});
