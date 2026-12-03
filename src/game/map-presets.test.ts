import { expect, it } from 'vitest';
import { parseMap } from './map-schema';
import { mapPresets } from './map-presets';
import { validateMap } from './validate-map';

it.each(mapPresets)('$map.name imports and passes the game rules', ({ map }) => {
  const imported = parseMap(JSON.parse(JSON.stringify(map)));
  expect(imported).toEqual(map);
  expect(validateMap(imported!)).toEqual([]);
});
