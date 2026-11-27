// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadTrack } from '../track';
import { createStageView } from './stageView';

function rig(touchDevice: boolean) {
  const screens = document.createElement('div');
  document.body.append(screens);
  const calls = {
    hud: vi.fn(),
    hudReset: vi.fn(),
    readouts: vi.fn(),
    reset: vi.fn(),
    touch: vi.fn(),
    pause: vi.fn(),
    hide: vi.fn(),
    settle: vi.fn(),
    fresh: vi.fn(),
  };
  const view = createStageView({
    screens,
    hud: { setVisible: calls.hud, reset: calls.hudReset },
    readouts: { setVisible: calls.readouts, reset: calls.reset },
    touch: { setVisible: calls.touch },
    pauseButton: { setVisible: calls.pause },
    bubble: { hide: calls.hide, settle: calls.settle },
    touchDevice,
    onNewRace: calls.fresh,
  });
  const handlers = {
    courses: [{ id: 'slice' as const, labels: loadTrack('slice').course.labels }],
    selected: () => 'slice' as const,
    onStart: vi.fn(),
    onReplay: vi.fn(),
    onRegister: vi.fn(),
  };
  const pause = {
    onResume: vi.fn(),
    onRestart: vi.fn(),
    onQuit: vi.fn(),
    sound: {
      label: () => 'Sound on',
      off: () => false,
      toggle: vi.fn(),
      subscribe: () => () => undefined,
    },
  };
  return { view, screens, calls, handlers, pause };
}
afterEach(() => document.body.replaceChildren());

describe('the stage as the game changes screen', () => {
  it('title: no race chrome, the title screen up', () => {
    const { view, screens, calls, handlers } = rig(true);
    view.title(handlers);
    expect(calls.hud).toHaveBeenLastCalledWith(false);
    expect(calls.readouts).toHaveBeenLastCalledWith(false);
    expect(calls.touch).toHaveBeenLastCalledWith(false);
    expect(calls.pause).toHaveBeenLastCalledWith(false);
    expect(screens.textContent).toContain('Winters');
  });

  it('a new race on a phone: chrome, thumbs and the pause button on; screens clear', () => {
    const { view, screens, calls, handlers } = rig(true);
    view.title(handlers);
    view.race();
    expect(screens.childElementCount).toBe(0);
    expect(calls.hud).toHaveBeenLastCalledWith(true);
    expect(calls.touch).toHaveBeenLastCalledWith(true);
    expect(calls.pause).toHaveBeenLastCalledWith(true);
    expect(calls.fresh).toHaveBeenCalledOnce();
  });

  it('a new race and the title both make the HUD forget the tag it was holding', () => {
    const { view, calls, handlers } = rig(false);
    view.title(handlers);
    expect(calls.hudReset).toHaveBeenCalledTimes(1);
    view.race();
    expect(calls.hudReset).toHaveBeenCalledTimes(2);
  });

  it('on a desktop there are no thumbs and no pause button', () => {
    const { view, calls } = rig(false);
    view.race();
    expect(calls.touch).toHaveBeenLastCalledWith(false);
    expect(calls.pause).toHaveBeenLastCalledWith(false);
  });

  it('the pause menu goes over the race (the HUD stays), and the thumbs let go', () => {
    const { view, screens, calls, pause } = rig(true);
    view.race();
    calls.hud.mockClear();
    view.pauseMenu(pause);
    expect(screens.textContent).toBe('ResumeRestartSound onQuit to title');
    expect(calls.hud).not.toHaveBeenCalled();
    expect(calls.touch).toHaveBeenLastCalledWith(false);
    expect(calls.pause).toHaveBeenLastCalledWith(false);
    view.racing();
    expect(screens.childElementCount).toBe(0);
    expect(calls.touch).toHaveBeenLastCalledWith(true);
    expect(calls.pause).toHaveBeenLastCalledWith(true);
  });

  it('the end of a race: thumbs off; the ref keeps the last word only after a disqualification', () => {
    const { view, calls } = rig(true);
    view.finished(false);
    expect(calls.hide).toHaveBeenCalledOnce();
    expect(calls.settle).not.toHaveBeenCalled();
    view.finished(true);
    expect(calls.settle).toHaveBeenCalledOnce();
    expect(calls.touch).toHaveBeenLastCalledWith(false);
  });
});
