import type { Intent } from './intent';
import { ridePlan } from './ride';

/** The Legs floor of a rider whose record names none. */
const DEFAULT_FLOOR = 0.4;

/**
 * Bridge to a move: one boost, the rider's own (opportunistic, never counted against the script),
 * then push until it is on the move's wheel or out of Legs. It rides as a rider rides, comes through
 * every wheel (`comesThrough`) and keeps its script: if an attack is due on the same step, that one
 * fires and serves as the bridge's boost. A prime sprint is not allowed here (the rider's memory of
 * the prime is left as it was). The allocation sends it, and lets it go when it joins the move;
 * the exit only it can see, its Legs at the floor, is immediate. Memory: `bridged` (1 once the
 * boost has been lit).
 */
export const bridgeIntent: Intent = {
  think: (view, memory) => {
    const plan = ridePlan(view, memory, { sprint: false });
    const { me } = view;
    if (me.effort.legs <= (me.profile.tactics?.floor ?? DEFAULT_FLOOR)) {
      return { ...plan, intent: 'ride' };
    }
    const fired = memory.bridged === 1;
    const scripted = plan.control.action;
    const press = !fired && !scripted && me.effort.matches > 0 && me.windUp === 0;
    const control = {
      ...plan.control,
      push: true,
      ...(press && { action: true, opportunistic: true }),
    };
    const bridged = !fired && (scripted || press);
    return bridged
      ? { ...plan, control, memory: { ...(plan.memory ?? memory), bridged: 1 } }
      : { ...plan, control };
  },
};
