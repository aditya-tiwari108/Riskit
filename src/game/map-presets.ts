import { classicMap } from './classic-map';
import type { BoardMap } from './types';
import india from './presets/india.json';
import asia from './presets/asia.json';
import uttarPradesh from './presets/uttar-pradesh.json';
import gorakhpur from './presets/gorakhpur.json';
import faridabad from './presets/faridabad.json';
import { fortuneBelt, fourFrontiers, landmarkStakes } from './preset-boards';

type CatalogMap = { id: string; map: BoardMap };

export const mapPresets: readonly CatalogMap[] = [
  { id: 'grand-tour', map: classicMap },
  { id: 'four-frontiers', map: fourFrontiers },
  { id: 'fortune-belt', map: fortuneBelt },
  { id: 'landmark-stakes', map: landmarkStakes },
];

export const featuredCommunityMaps: readonly CatalogMap[] = [
  { id: 'india', map: india as BoardMap },
  { id: 'asia', map: asia as BoardMap },
  { id: 'uttar-pradesh', map: uttarPradesh as BoardMap },
  { id: 'gorakhpur', map: gorakhpur as BoardMap },
  { id: 'faridabad', map: faridabad as BoardMap },
];
