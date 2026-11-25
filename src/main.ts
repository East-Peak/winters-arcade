import { combineInputs, createKeyboardInput } from './input';
import { GAME } from './game/config';
import { createRace, stepRace } from './game/race';
import type { Race } from './game/types';
import { GameScene } from './render/scene';
import type { FrameView } from './render/view';
import { loadSliceTrack } from './track';

const canvas = document.querySelector<HTMLCanvasElement>('#view');
if (!canvas) throw new Error('missing #view canvas');

const track = loadSliceTrack();
const scene = new GameScene(canvas, track, { riderCount: 6, font: 'Impact, sans-serif' });
const input = combineInputs(createKeyboardInput(window));
let race: Race = createRace();

// Dev aid: ?s=1300 fast-forwards the bunch (on autopilot) so a spot can be inspected.
const seek = Number(new URLSearchParams(location.search).get('s') ?? 0);
while (seek > 0 && race.phase === 'racing' && (race.riders[0]?.s ?? Infinity) < seek) {
  const me = race.riders[0];
  race = stepRace(race, { steer: me ? (1.8 - me.d) * 1.5 : 0, action: false }, track);
}
const frozen = new URLSearchParams(location.search).has('freeze');

function view(r: Race, time: number): FrameView {
  const leader = r.riders[0]?.leader ?? null;
  return {
    riders: r.riders.map((rider, i) => ({
      s: rider.s,
      d: rider.d,
      lean: rider.lean,
      pedal: rider.pedal,
      wakeHeat: i === leader ? (r.riders[0]?.draft ?? 0) / 0.3 : 0,
    })),
    moto: {
      s: r.moto.s,
      d: r.moto.d,
      watching: r.moto.watching,
      glare: r.moto.glareLeft > 0 ? 1 : 0,
    },
    time,
  };
}

window.addEventListener('resize', () => scene.resize());
let last = performance.now();
let bank = 0;
function frame(now: number): void {
  bank = Math.min(0.25, bank + (now - last) / 1000);
  last = now;
  while (bank >= GAME.dt) {
    const control = input.poll(GAME.dt);
    if (!frozen)
      race = stepRace(race, { steer: control.steer, action: control.actionPressed }, track);
    bank -= GAME.dt;
  }
  scene.render(view(race, now / 1000));
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
