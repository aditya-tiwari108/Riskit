import { classicMap } from './classic-map';
import type { BoardMap } from './types';
import india from './presets/india.json';
import asia from './presets/asia.json';
import uttarPradesh from './presets/uttar-pradesh.json';
import gorakhpur from './presets/gorakhpur.json';
import { districtSiege, fortuneCircuit, globalExchange, monumentSprint } from './preset-boards';

type CatalogMap = { id: string; map: BoardMap };

export const mapPresets: readonly CatalogMap[] = [
  { id: 'global-exchange', map: globalExchange },
  { id: 'district-siege', map: districtSiege },
  { id: 'fortune-circuit', map: fortuneCircuit },
  { id: 'monument-sprint', map: monumentSprint },
];

export const featuredCommunityMaps: readonly CatalogMap[] = [
  { id: 'india', map: india as BoardMap },
  { id: 'asia', map: asia as BoardMap },
  { id: 'uttar-pradesh', map: uttarPradesh as BoardMap },
  { id: 'gorakhpur', map: gorakhpur as BoardMap },
  { id: 'grand-tour', map: classicMap },
];
