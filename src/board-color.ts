import type { CSSProperties } from 'react';
import { spacesPerSide } from './game/board-geometry';
import type { BoardMap } from './game/types';

const usesTheme = (hex: string) => hex.toLowerCase() === '#15101f';

export function boardStyle(map: BoardMap): CSSProperties {
  return {
    background: boardBackground(map.theme.board),
    '--board-text': usesTheme(map.theme.board) ? 'var(--table-ink, #f1effb)' : boardTextColor(map.theme.board),
    '--board-interior': spacesPerSide(map.spaces.length) - 1,
    '--map-accent': map.theme.accent,
  } as CSSProperties;
}

export function boardBackground(hex: string): string {
  return usesTheme(hex) ? 'var(--table, #15101f)' : hex;
}

/** Choose readable foreground text for a user-selected solid board color. */
export function boardTextColor(hex: string): string {
  const values = [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16) / 255).map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  const luminance = values[0] * 0.2126 + values[1] * 0.7152 + values[2] * 0.0722;
  return luminance > 0.35 ? '#1b1930' : '#f1effb';
}
