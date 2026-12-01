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
