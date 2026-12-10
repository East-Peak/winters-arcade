// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadTrack } from '../track';
import { createStageView } from './stageView';

function rig(touchDevice: boolean, withStage = false, trainingNew = false) {
  const screens = document.createElement('div');
  document.body.append(screens);
  const calls = {
    hud: vi.fn(),
    hudReset: vi.fn(),
    readouts: vi.fn(),
    reset: vi.fn(),
    touch: vi.fn(),
    announce: vi.fn(),
    pause: vi.fn(),
    hide: vi.fn(),
    settle: vi.fn(),
    fresh: vi.fn(),
    tutorial: vi.fn(),
  };
  const stage = {
    show: vi.fn(),
    frame: vi.fn(),
    hide: vi.fn(),
  };
  const view = createStageView({
    ...(withStage ? { stage } : {}),
    screens,
    hud: { setVisible: calls.hud, reset: calls.hudReset },
    readouts: { setVisible: calls.readouts, reset: calls.reset },
    touch: { setVisible: calls.touch, announce: calls.announce },
    pauseButton: { setVisible: calls.pause },
    bubble: { hide: calls.hide, settle: calls.settle },
    touchDevice,
    onNewRace: calls.fresh,
    onTutorial: calls.tutorial,
    tutorialNew: trainingNew,
    trainingNew,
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
    music: {
      label: () => 'Music on',
      off: () => false,
      toggle: vi.fn(),
      subscribe: () => () => undefined,
    },
  };
  return { view, screens, calls, handlers, pause, stage };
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

  it('a new race on a phone shows the start instruction; a resume and a desktop race do not', () => {
    const phone = rig(true);
    phone.view.race();
    expect(phone.calls.announce).toHaveBeenCalledOnce();
    phone.view.pauseMenu(phone.pause);
    phone.view.racing();
    expect(phone.calls.announce).toHaveBeenCalledOnce();
    const desk = rig(false);
    desk.view.race();
    expect(desk.calls.announce).not.toHaveBeenCalled();
  });

  it('a new race and the title both make the HUD forget the tag it was holding', () => {
    const { view, calls, handlers } = rig(false);
    view.title(handlers);
    expect(calls.hudReset).toHaveBeenCalledTimes(1);
    view.race();
    expect(calls.hudReset).toHaveBeenCalledTimes(2);
  });

  it('on a desktop there are no thumbs or on-screen pause button', () => {
    const { view, calls } = rig(false);
    view.race();
    expect(calls.touch).toHaveBeenLastCalledWith(false);
    expect(calls.pause).toHaveBeenLastCalledWith(false);
    view.racing();
    expect(calls.pause).toHaveBeenLastCalledWith(false);
  });

  it('the pause menu goes over the race (the HUD stays), and the thumbs let go', () => {
    const { view, screens, calls, pause } = rig(true);
    view.race();
    calls.hud.mockClear();
    view.pauseMenu(pause);
    expect(screens.textContent).toBe('ResumeRestartSound onMusic onQuit to title');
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

describe('the podium in the scene', () => {
  const ids = ['you', 'a', 'b', 'c', 'd', 'e'];
  const race = { riders: ids.map((id) => ({ profile: { id } })) } as never;
  const table = ids.map((id, i) => ({
    id,
    name: id === 'you' ? 'You' : id,
    isPlayer: id === 'you',
    place: i + 1,
    totalTime: 80 + i,
    penaltySeconds: 0,
    status: 'finished' as const,
  }));

  it('stands the first three on it, each by the rider’s place in the race, 2nd first', () => {
    const { view, stage } = rig(false, true);
    view.podium(table, race, vi.fn());
    expect(stage.show).toHaveBeenCalledOnce();
    expect(stage.show.mock.calls[0]?.[0]).toEqual([
      { rider: 1, place: 2 },
      { rider: 0, place: 1 },
      { rider: 2, place: 3 },
    ]);
  });

  it('starts with the picture whole: the card has not come up yet', () => {
    const { view, stage } = rig(false, true);
    view.podium(table, race, vi.fn());
    expect(stage.frame).toHaveBeenLastCalledWith(false);
  });

  it('does not stand anyone up for a rider who did not finish', async () => {
    const { view, stage } = rig(false, true);
    const dq = table.map((r) =>
      r.isPlayer ? { ...r, status: 'dq' as const, totalTime: null } : r,
    );
    view.podium(dq, race, vi.fn());
    expect(stage.show).not.toHaveBeenCalled();
  });

  it('keeps the podium behind the results, and takes it away for the next race or the title', () => {
    const { view, screens, stage, handlers } = rig(false, true);
    view.podium(table, race, vi.fn());
    view.results(table, handlers, null);
    expect(stage.hide).not.toHaveBeenCalled();
    expect(screens.querySelector('.screen')?.classList.contains('over-podium')).toBe(true);
    view.race();
    expect(stage.hide).toHaveBeenCalledOnce();
    view.title(handlers);
    expect(stage.hide).toHaveBeenCalledTimes(2);
  });

  it('puts the results over the plain view when there was no ceremony', () => {
    const { view, screens, handlers } = rig(false, true);
    view.results(table, handlers, null);
    expect(screens.querySelector('.screen')?.classList.contains('over-podium')).toBe(false);
  });
});

it('forwards tutorial entry and returning-player state from the stage', () => {
  const { view, screens, calls, handlers } = rig(false);
  view.title(handlers);
  expect(screens.querySelector('.menu-new')).toBeNull();
  screens.querySelector<HTMLButtonElement>('[data-menu-id="single-race"]')!.click();
  screens.querySelector<HTMLButtonElement>('[data-race="early-birds"]')!.click();
  screens.querySelector<HTMLButtonElement>('.race-play')!.click();
  expect(calls.tutorial).toHaveBeenCalledOnce();
});

it('forwards newcomer discovery from the production stage into menu and picker', () => {
  const { view, screens, handlers } = rig(false, false, true);
  view.title(handlers);
  expect(screens.querySelector('.menu-new')?.textContent).toBe('NEW: TRAINING');
  screens.querySelector<HTMLButtonElement>('[data-menu-id="single-race"]')!.click();
  expect(screens.querySelector('.race-training .training-badge')?.textContent).toBe('START HERE');
});
