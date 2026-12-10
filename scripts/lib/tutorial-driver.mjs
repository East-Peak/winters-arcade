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
