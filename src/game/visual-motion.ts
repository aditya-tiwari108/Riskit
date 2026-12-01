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
