export type { InputState, InputSource } from './core';
export { steerTarget, approachSteer } from './core';
export { createKeyboardInput } from './keyboard';
export { listenForArgueKey } from './argueKey';
export { createTouchControls, isTouchDevice } from './touch';
export type { ActionLabel, TouchControls, TouchOptions } from './touch';
export { combineInputs } from './combine';
