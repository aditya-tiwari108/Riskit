export const tokens = [
  { id: 'ember', name: 'Ember', color: '#e97765' },
  { id: 'lagoon', name: 'Lagoon', color: '#45c2cf' },
  { id: 'orchid', name: 'Orchid', color: '#c695ef' },
  { id: 'honey', name: 'Honey', color: '#efba58' },
  { id: 'fern', name: 'Fern', color: '#8acb78' },
  { id: 'ink', name: 'Ink', color: '#7b98f2' },
  { id: 'mandarin', name: 'Mandarin', color: '#f79a5d' },
  { id: 'rose', name: 'Rose', color: '#ea81ad' },
  { id: 'mint', name: 'Mint', color: '#7ad8b2' },
  { id: 'sand', name: 'Sand', color: '#d1ac8e' },
  { id: 'lilac', name: 'Lilac', color: '#aba5fa' },
  { id: 'ice', name: 'Ice', color: '#9fcee9' },
] as const;

export type TokenId = typeof tokens[number]['id'];

export function tokenColors(seats: ReadonlyArray<{ id: string; token?: TokenId }>) {
  const assigned = new Map<string, string>();
  const available = new Set(tokens.map((token) => token.id));
  for (const seat of seats) {
    const token = tokens.find((item) => item.id === seat.token);
    if (token && available.delete(token.id)) assigned.set(seat.id, token.color);
  }
  // Older rooms and bots get an unused color even when other seats chose tokens.
  for (const seat of seats) {
    if (assigned.has(seat.id)) continue;
    const token = tokens.find((item) => available.has(item.id));
    if (!token) break;
    available.delete(token.id);
    assigned.set(seat.id, token.color);
  }
  return assigned;
}
