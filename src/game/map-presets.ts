import { classicMap } from './classic-map';
import type { BoardMap } from './types';
import india from './presets/india.json';
import asia from './presets/asia.json';
import uttarPradesh from './presets/uttar-pradesh.json';
import gorakhpur from './presets/gorakhpur.json';

// JSON boards are checked with the same schema and rules as player-created maps.
export const mapPresets: ReadonlyArray<{ id: string; map: BoardMap }> = [
  { id: 'grand-tour', map: classicMap },
  { id: 'india', map: india as BoardMap },
  { id: 'asia', map: asia as BoardMap },
  { id: 'uttar-pradesh', map: uttarPradesh as BoardMap },
  { id: 'gorakhpur', map: gorakhpur as BoardMap },
];
