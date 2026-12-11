/** A feedback controller that returns keyboard keys, never game controls or state writes. */
export function keysForLesson(snapshot) {
  const { state, observation: o, riders, road, length } = snapshot;
  if (state.phase === 'card') return ['Enter'];
  if (state.phase !== 'live') return [];
  const keys = [];
  const memory = state.memory;
  let lane = riders[1]?.d ?? road.offset ?? 1;
  switch (state.id) {
    case 'line':
      if (!memory.left) lane = state.initial.d - 0.65;
      else if (!memory.right) lane = state.initial.d + 0.65;
      break;
    case 'wind':
      keys.push(memory.drained ? 'ArrowDown' : 'ArrowUp');
      break;
    case 'matches':
      lane = memory.earned ? lane : -1.4;
      if (memory.earned && !memory.burned) keys.push('Space');
      break;
    case 'boost':
      if (o.boosted && !memory.burned) keys.push('Space');
      break;
    case 'center-line':
      lane = Math.max(1, lane);
      break;
    case 'move-up':
      lane = -0.8;
      keys.push('ArrowUp');
      break;
    case 'sprint':
    case 'graduation': {
      // Pass on an open lane; recover legs rather than holding Push through exhaustion.
      const ahead = riders.slice(1).filter((r) => r.s > o.s && r.s - o.s < 10);
      lane = ahead.some((r) => Math.abs(r.d - o.d) < 0.8) ? -0.8 : 0.9;
      if (o.legs > 0.3) keys.push('ArrowUp');
      if (state.id === 'sprint' && o.s % length > length * 0.75) keys.push('Space');
      break;
    }
  }
  lane = Math.max(road.left + 0.65, Math.min(road.right - 0.65, lane));
  if (o.d < lane - 0.12) keys.push('ArrowRight');
  else if (o.d > lane + 0.12) keys.push('ArrowLeft');
  return keys;
}

export function outcome(snapshot, id) {
  const s = snapshot.state;
  if (s.skipped.includes(id)) return 'skipped';
  if (s.completed.includes(id) || (s.id === id && s.phase === 'nice')) return 'completed';
  if (s.id !== id || s.phase === 'done') return 'missing completion';
  if (s.phase === 'retry') return 'retry';
  return null;
}

/** Use traveled distance, not the speed gauge: a collision can pin s while v stays positive. */
export function rideMetrics() {
  let previous = null;
  let seconds = 0;
  let distance = 0;
  let stall = 0;
  let maxStall = 0;
  return {
    sample(snapshot) {
      if (snapshot.state.phase !== 'live') {
        previous = null;
        return;
      }
      const now = snapshot.observation;
      if (previous) {
        const dt = now.time - previous.time;
        if (dt > 0) {
          const ds = Math.max(0, now.s - previous.s);
          seconds += dt;
          distance += ds;
          stall = ds / dt < 0.5 ? stall + dt : 0;
          maxStall = Math.max(maxStall, stall);
        }
      }
      previous = { ...now };
    },
    result() {
      return {
        seconds,
        meanKph: seconds ? (distance / seconds) * 3.6 : 0,
        maxStall,
        stalled: maxStall >= 3,
      };
    },
  };
}

/** Deliberately slow public-key input. Retries remain in the same lesson; never skip. */
export function slowKeys(snapshot) {
  if (snapshot.state.phase === 'card' || snapshot.state.phase === 'retry') return ['Enter'];
  if (snapshot.state.phase !== 'live') return [];
  if (['line', 'wind', 'matches', 'boost', 'move-up'].includes(snapshot.state.id)) return [];
  if (snapshot.state.id === 'draft') return ['ArrowUp'];
  if (snapshot.state.id === 'corners') return ['ArrowRight'];
  return ['ArrowDown'];
}
