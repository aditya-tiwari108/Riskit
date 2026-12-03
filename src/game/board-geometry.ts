export const minBoardSpaces = 12;
export const maxBoardSpaces = 56;

export function validBoardSize(size: number) {
  return size >= minBoardSpaces && size <= maxBoardSpaces && size % 4 === 0;
}

export function spacesPerSide(size: number) { return size / 4; }

export function tileEdge(index: number, side: number) {
  if (index % side === 0) return 'corner';
  if (index < side) return 'edge-top';
  if (index < side * 2) return 'edge-right';
  if (index < side * 3) return 'edge-bottom';
  return 'edge-left';
}

export function tilePosition(index: number, side: number) {
  if (index <= side) return { gridColumn: index + 1, gridRow: 1 };
  if (index <= side * 2) return { gridColumn: side + 1, gridRow: index - side + 1 };
  if (index <= side * 3) return { gridColumn: side * 3 + 1 - index, gridRow: side + 1 };
  return { gridColumn: 1, gridRow: side * 4 + 1 - index };
}
