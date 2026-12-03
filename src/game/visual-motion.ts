/** Return entries added since the last state, including when the server trims its log. */
export function newLogEntries(previous: string[], current: string[]): string[] {
  for (let overlap = Math.min(previous.length, current.length); overlap > 0; overlap--) {
    if (previous.slice(-overlap).every((entry, index) => entry === current[index])) return current.slice(overlap);
  }
  return current;
}

/** Animate only a roll whose destination agrees with the server's dice. */
export function rollPath(from: number, to: number, dice: [number, number], boardSize: number): number[] {
  const steps = dice[0] + dice[1];
  if ((from + steps) % boardSize !== to) return [];
  return Array.from({ length: steps }, (_, index) => (from + index + 1) % boardSize);
}

/** Follow a card's direction only when its effect agrees with the authoritative destination. */
export function cardPath(from: number, to: number, boardSize: number, effect: { type: string; spaces?: number }): number[] {
  if (!['move-to', 'move-by', 'move-nearest'].includes(effect.type)) return [];
  const direction = effect.type === 'move-by' && (effect.spaces ?? 0) < 0 ? -1 : 1;
  const steps = direction === 1 ? (to - from + boardSize) % boardSize : (from - to + boardSize) % boardSize;
  if (effect.type === 'move-by' && Math.abs(effect.spaces ?? 0) !== steps) return [];
  return Array.from({ length: steps }, (_, index) => (from + direction * (index + 1) + boardSize) % boardSize);
}

/** A jail transfer follows the shorter route along the board, with ties going forward. */
export function jailPath(from: number, jail: number, boardSize: number): number[] {
  const forward = (jail - from + boardSize) % boardSize;
  const backward = (from - jail + boardSize) % boardSize;
  const direction = forward <= backward ? 1 : -1;
  return Array.from({ length: Math.min(forward, backward) }, (_, index) => (from + direction * (index + 1) + boardSize) % boardSize);
}

/** Build a continuous slide through board-space centers at a constant speed. */
export function slideKeyframes(points: Array<{ x: number; y: number }>): Keyframe[] {
  if (points.length < 2) return [];
  const distances = [0];
  for (let i = 1; i < points.length; i++) distances.push(distances[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y));
  const total = distances[distances.length - 1];
  if (total < 1) return [];
  const destination = points[points.length - 1];
  return points.map((point, i) => ({ transform: `translate(${point.x - destination.x}px, ${point.y - destination.y}px)`, offset: distances[i] / total }));
}
export function readRoll(entry: string) {
  const match = /^(.+) rolled ([1-6]) and ([1-6])( for the utility)?\.$/.exec(entry);
  if (!match) return null;
  const dice: [number, number] = [Number(match[2]), Number(match[3])];
  return { player: match[1], dice, utility: Boolean(match[4]) };
}

export function slideDuration(steps: number) {
  return Math.min(1280, Math.max(440, steps * 108));
}
