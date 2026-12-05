import { describe, expect, it, vi } from 'vitest';
import { applyReaction, type EffectPorts } from './applyReaction';

function ports() {
  const log: string[] = [];
  const p: EffectPorts = {
    audio: {
      event: (name) => void log.push(`sound:${name}`),
      setHurry: (on) => void log.push(`hurry:${on}`),
    },
    tracker: { track: (name) => void log.push(`track:${name}`) },
    bubble: {
      yell: (n, repeat) => void log.push(repeat ? `yell:${n}:repeat` : `yell:${n}`),
      release: () => void log.push('bubble:release'),
    },
    presenter: {
      cancel: (reason) => void log.push(`cancel:${reason}`),
      present: (popup, at) => void log.push(`popup:${popup.text}:${popup.tone ?? 'good'}@${at}`),
    },
    now: () => 4200,
  };
  return { p, log };
}

describe('applying a reaction', () => {
  it('passes the repeat flag of a yell on to the bubble', () => {
    const { p, log } = ports();
    applyReaction({ effects: [{ kind: 'refYell', busts: 1, repeat: true }], popups: [] }, p);
    expect(log).toEqual(['yell:1:repeat']);
  });

  it('does every effect, in order, then shows the pop-ups', () => {
    const { p, log } = ports();
    applyReaction(
      {
        effects: [
          { kind: 'track', name: 'bust' },
          { kind: 'refYell', busts: 2 },
          { kind: 'refRelease' },
          { kind: 'sound', name: 'bust' },
          { kind: 'music', change: 'hurry' },
          { kind: 'clearPopups' },
        ],
        popups: [
          { key: 'grab', source: 'race', text: 'a' },
          { key: 'yellowLine', source: 'coach', rider: 0, text: 'b', tone: 'warn' },
        ],
      },
      p,
    );
    expect(log).toEqual([
      'track:bust',
      'yell:2',
      'bubble:release',
      'sound:bust',
      'hurry:true',
      'cancel:dq',
      'popup:a:good@4200',
      'popup:b:warn@4200',
    ]);
  });

  it('effects never wait on the presentation: a pop-up that throws still lets them all happen', () => {
    const { p, log } = ports();
    const failing: EffectPorts = {
      ...p,
      presenter: {
        ...p.presenter,
        present: vi.fn(() => {
          throw new Error('director down');
        }),
      },
    };
    expect(() =>
      applyReaction(
        {
          effects: [{ kind: 'sound', name: 'grab' }],
          popups: [{ key: 'grab', source: 'race', text: 'x' }],
        },
        failing,
      ),
    ).toThrow();
    expect(log).toEqual(['sound:grab']);
  });
});
